# Chat3D Docker - Implementation Plan

## Project Overview

A Docker-based web application for AI-assisted parametric 3D modeling using build123d. Users describe what they want, AI generates parametric code, and users can tweak parameters via sliders to refine their models.

### Core Concept: "Parametric Model Studio"


[Describe] → [Generate] → [Tweak] → [Export]
↑______________|
(refine if needed)

**Key Differentiator**: Unlike chat-based interfaces, this app focuses on parameter tweaking after initial generation. The AI exposes parameters that users can adjust with sliders for immediate visual feedback.

---

## Architecture


┌─────────────────────────────────────────────────────────────┐
│ Docker Compose │
├─────────────┬─────────────┬─────────────┬───────────────────┤
│ Web │ API │ PostgreSQL │ Build123d │
│ (React) │ (Express) │ │ (Python) │
│ Port 3000 │ Port 3001 │ Port 5432 │ Port 30222 │
└─────────────┴──────┬──────┴─────────────┴───────────────────┘
│
┌──────▼──────┐
│ OpenAI │
│ (GPT-4) │
└─────────────┘

### Services

| Service | Technology | Purpose |
|---------|------------|---------|
| **web** | React + Vite + Tailwind + Three.js | Frontend SPA |
| **api** | Express + TypeScript + Prisma | REST API with JWT auth |
| **postgres** | PostgreSQL 16 | User data, saved models |
| **build123d** | Python FastAPI | Renders build123d code to 3D files |

---

## Tech Stack

### API Layer
- **Framework**: Express.js with TypeScript
- **ORM**: Prisma (PostgreSQL)
- **Authentication**: Passport.js + passport-jwt + jsonwebtoken
- **Password Hashing**: bcrypt (12 rounds)
- **Validation**: Zod
- **LLM**: OpenAI API (GPT-4o)

### Web Layer
- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS
- **3D Viewer**: Three.js with ThreeMFLoader
- **Routing**: React Router
- **HTTP Client**: Fetch API with custom wrapper

### Build123d Service
- **Framework**: FastAPI (Python)
- **CAD Library**: build123d + cadquery-ocp
- **Output Format**: STEP files (base64 encoded in JSON response)

---

## Database Schema

```prisma
enum Role {
  ADMIN
  USER
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String
  role         Role     @default(USER)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  models       Model[]
}

model Model {
  id         String   @id @default(uuid())
  name       String?
  prompt     String
  code       String
  parameters Json?    // Extracted parameters
  userId     String
  user       User     @relation(...)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
}

API Endpoints
Authentication
Method	Endpoint	Auth	Description
POST	/api/auth/login	Public	Login with email/password, returns JWT
POST	/api/auth/refresh	Token	Refresh access token
GET	/api/auth/me	Token	Get current user info
Admin (ADMIN role required)
Method	Endpoint	Description
GET	/api/admin/users	List all users with model counts
POST	/api/admin/users	Create new user
PUT	/api/admin/users/:id	Update user (email, password, role)
DELETE	/api/admin/users/:id	Delete user and their data
Model Generation
Method	Endpoint	Description
POST	/api/generate	Generate model from prompt → returns code + parameters
POST	/api/render	Render code → returns 3D file (base64)
POST	/api/refine	Modify existing code with new prompt
User Management
Roles
ADMIN: Full access, can manage all users
USER: Can use the app, manage own models
Initial Admin Setup
On first run with empty database, create admin from environment variables:
INITIAL_ADMIN_EMAIL=admin@localhost
INITIAL_ADMIN_PASSWORD=changeme

Admin Dashboard Features
View all users in a table
Create new users with email/password/role
Edit existing users (change email, reset password, change role)
Delete users (with confirmation, prevents self-deletion)
See model count per user
Security Rules
Admins cannot demote themselves
Admins cannot delete themselves
Passwords require minimum 8 characters
JWT tokens expire after 7 days
Refresh tokens for seamless re-authentication
AI Integration
Parameter Format
AI generates code with extractable parameters at the top:
# PARAMETERS
width = 50  # mm, min=10, max=200, step=5
height = 30  # mm, min=10, max=150, step=5
corner_radius = 5  # mm, min=0, max=20, step=1

# MODEL
from build123d import *

with BuildPart() as part:
    Box(width, height, width)
    fillet(part.edges(), corner_radius)

export_step(part.part, "output.step")

System Prompts
Generation Prompt (for new models):
Emphasize parametric design with exposed parameters
Require parameter comments with min/max/step hints
Ensure complete, runnable code
Always include export_step() call
Refinement Prompt (for modifications):
Preserve existing parameters when possible
Add new parameters for new features
Return complete modified code
Parameter Parsing
Frontend extracts parameters from code comments:
Find # PARAMETERS section
Parse lines matching: name = value # unit, min=X, max=Y, step=Z
Generate slider UI for each parameter
On slider change: update code, re-render
Build123d Integration
Service API
Endpoint: POST /render/
Request:
{
  "code": "from build123d import *\n...",
  "filename": "output.step"
}

Response (success):
{
  "success": true,
  "files": [
    {
      "name": "output.step",
      "content": "<base64-encoded-file>"
    }
  ],
  "message": "Execution successful"
}

Response (error):
{
  "success": false,
  "files": [],
  "message": "SyntaxError: invalid syntax at line 5"
}

3D Viewer Considerations
Build123d outputs STEP files
Three.js doesn't natively support STEP
Options:
Server-side conversion to glTF/3MF (recommended)
Client-side STEP parsing library
Use STL export (simpler but less detail)
Recommended: Add conversion step in API that converts STEP → glTF using cadquery/OCP, then serve glTF to frontend.
Frontend UI Layout
┌──────────────────────────────────────────────────────────────┐
│  Logo   [Home] [Admin*]                    user@email [Logout]│
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  Describe what you want to create...            [Generate]│ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
├────────────────────────────┬─────────────────────────────────┤
│                            │  PARAMETERS                      │
│                            │  ────────────                    │
│       3D VIEWPORT          │  width    [═══●════] 50 mm      │
│                            │  height   [══●═════] 30 mm      │
│      (Three.js canvas)     │  radius   [═════●══] 5 mm       │
│                            │                                  │
│                            │  ┌──────────────────────────┐   │
│                            │  │ Add feature...    [Refine]│   │
│                            │  └──────────────────────────┘   │
│                            │                                  │
│                            │  [▼ Show Code]                   │
├────────────────────────────┴─────────────────────────────────┤
│  [Export STEP] [Export STL] [Export 3MF]     [Save to Library]│
└──────────────────────────────────────────────────────────────┘

* Admin link only visible to ADMIN users

Pages
Login (/login) - Email/password form
Studio (/) - Main modeling interface (protected)
Admin (/admin) - User management (admin only)
Project Structure
chat3d-docker/
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
├── README.md
│
├── api/
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   ├── package.json
│   ├── tsconfig.json
│   ├── prisma/
│   │   └── schema.prisma
│   └── src/
│       ├── index.ts              # Express app entry
│       ├── middleware/
│       │   ├── auth.ts           # JWT verification
│       │   ├── passport.ts       # Passport configuration
│       │   └── errorHandler.ts   # Error handling
│       ├── routes/
│       │   ├── auth.ts           # Login, refresh, me
│       │   ├── admin.ts          # User CRUD
│       │   ├── generate.ts       # AI model generation
│       │   └── render.ts         # Build123d rendering
│       ├── services/
│       │   ├── database.ts       # Prisma client
│       │   ├── seed.ts           # Initial admin creation
│       │   ├── llm.ts            # OpenAI integration
│       │   └── build123d.ts      # Build123d client
│       └── prompts/
│           └── system.ts         # AI system prompts
│
├── web/
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css
│       ├── api/
│       │   ├── client.ts         # API client with JWT handling
│       │   └── types.ts          # TypeScript interfaces
│       ├── contexts/
│       │   └── AuthContext.tsx   # Auth state management
│       ├── components/
│       │   ├── ModelViewer.tsx   # Three.js 3D viewer
│       │   ├── ParameterPanel.tsx # Sliders for parameters
│       │   └── CodePanel.tsx     # Syntax-highlighted code
│       └── pages/
│           ├── LoginPage.tsx
│           ├── StudioPage.tsx
│           └── AdminPage.tsx
│
└── services/
    └── build123d/
        ├── Dockerfile
        ├── requirements.txt
        └── app/
            └── main.py           # FastAPI application

Environment Variables
# Database
DATABASE_URL=postgresql://chat3d:secret@postgres:5432/chat3d
DB_USER=chat3d
DB_PASSWORD=secret
DB_NAME=chat3d

# Authentication
JWT_SECRET=your-secret-key-min-32-chars
JWT_EXPIRY=7d
INITIAL_ADMIN_EMAIL=admin@localhost
INITIAL_ADMIN_PASSWORD=changeme

# OpenAI
OPENAI_API_KEY=sk-...

# Build123d Service
BUILD123D_URL=http://build123d:80

# Frontend (build-time)
VITE_API_URL=http://localhost:3001

Implementation Phases
Phase 1: Foundation
Set up project structure
Create docker-compose.yml with all services
Initialize API with Express + TypeScript
Set up Prisma with PostgreSQL
Initialize React app with Vite + Tailwind
Phase 2: Authentication
Implement JWT authentication (login, refresh, me)
Create Passport.js configuration
Build auth middleware
Create initial admin seeding
Build login page UI
Phase 3: Admin Dashboard
Implement admin routes (CRUD users)
Build admin page UI
Add role-based route protection
Test user management flows
Phase 4: Build123d Integration
Set up build123d service (FastAPI)
Create API client for build123d
Test code execution and file generation
Handle errors gracefully
Phase 5: AI Generation
Implement OpenAI integration
Create system prompts for generation/refinement
Build parameter parsing logic
Implement generate and refine endpoints
Phase 6: Frontend Studio
Build ModelViewer component (Three.js)
Build ParameterPanel with sliders
Build CodePanel with syntax highlighting
Wire up API calls
Implement parameter change → re-render flow
Phase 7: Polish
Add loading states
Improve error handling
Add export functionality
Test end-to-end flows
Documentation
Key Libraries
API
Package	Version	Purpose
express	^4.18	Web framework
typescript	^5.0	Type safety
prisma	^5.0	Database ORM
passport	^0.7	Authentication
passport-jwt	^4.0	JWT strategy
jsonwebtoken	^9.0	Token generation
bcrypt	^5.1	Password hashing
zod	^3.22	Validation
openai	^4.0	LLM API
cors	^2.8	CORS middleware
Web
Package	Version	Purpose
react	^18.2	UI framework
react-router-dom	^6.0	Routing
three	^0.160	3D rendering
@types/three	^0.160	Three.js types
tailwindcss	^3.4	Styling
vite	^5.0	Build tool
Build123d
Package	Version	Purpose
fastapi	^0.109	Web framework
uvicorn	^0.27	ASGI server
build123d	^0.5	CAD library
cadquery-ocp	^7.7	CAD kernel
Security Considerations
Passwords: bcrypt with 12 salt rounds
JWT: Short-lived tokens, secure secret
CORS: Restrict to frontend origin in production
Input Validation: Zod schemas on all endpoints
SQL Injection: Prisma parameterized queries
Code Execution: Build123d runs in isolated container
Rate Limiting: Consider adding for production
Future Enhancements (Not in MVP)
 Model library (save/load models)
 Multiple LLM providers (Anthropic, local Ollama)
 Real-time collaboration
 Model versioning
 Export to more formats
 User preferences/settings
 Usage analytics
 Email-based registration