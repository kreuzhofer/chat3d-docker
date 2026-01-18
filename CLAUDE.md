# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Chat3D Docker is a Docker-based web application for AI-assisted parametric 3D modeling using build123d. The workflow is: Describe → Generate → Tweak → Export. Users describe a 3D model, AI generates parametric code, users adjust parameters via sliders, and export the result.

## Architecture

Four Docker services orchestrated via Docker Compose:

```
┌──────────┬──────────┬───────────┬──────────┐
│   web    │   api    │ postgres  │build123d │
│ (React)  │(Express) │  (DB)     │(FastAPI) │
│Port 3000 │Port 3001 │ Port 5432 │Port 30222│
└──────────┴────┬─────┴───────────┴──────────┘
                │
           ┌────▼─────┐
           │ OpenAI   │
           └──────────┘
```

- **web**: React 18 + Vite + Tailwind + Three.js frontend
- **api**: Express + TypeScript + Prisma REST API with JWT auth
- **postgres**: PostgreSQL 16 for users and saved models
- **build123d**: FastAPI + build123d Python service for CAD rendering (copied from github.com/kreuzhofer/chat3d-build123d-docker)

## Build & Run Commands

```bash
# Environment setup
cp .env.example .env
# Edit .env with OpenAI API key and secrets

# Production
docker-compose build
docker-compose up

# Development (with hot reload)
docker-compose -f docker-compose.dev.yml build
docker-compose -f docker-compose.dev.yml up
```

## Testing Changes

After making changes to any container (api, web, build123d), always rebuild and test locally:

```bash
# Rebuild and restart a specific service
docker-compose up -d --build api
docker-compose up -d --build web
docker-compose up -d --build build123d

# Or for development
docker-compose -f docker-compose.dev.yml up -d --build <service>
```

This verifies the container builds and runs correctly on local Docker.

## Key Technical Patterns

### Parameter Extraction
AI generates code with a PARAMETERS section that the frontend parses for slider UI:
```python
# PARAMETERS
width = 50  # mm, min=10, max=200, step=5
height = 30  # mm, min=10, max=150, step=5
```

### Authentication Flow
- POST `/api/auth/login` returns JWT (7-day expiry)
- Protected routes require `Authorization: Bearer <token>` header
- Refresh tokens via POST `/api/auth/refresh`

### API Response Format
- Success: `{ data/code, ... }`
- Error: `{ message: "..." }`
- Build123d: `{ success: boolean, files: [], message: string }`

## Environment Variables

Required in `.env`:
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - Min 32 chars for token signing
- `OPENAI_API_KEY` - For model generation
- `BUILD123D_URL` - Build123d service URL
- `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` - First admin account

## Security Constraints

- Admins cannot demote or delete themselves
- All API inputs validated with Zod schemas
- Build123d runs in isolated container for code execution safety
- Passwords: bcrypt with 12 salt rounds, minimum 8 characters

## Database

Prisma ORM with two models:
- **User**: id, email, passwordHash, role (ADMIN/USER)
- **Model**: id, name, prompt, code, parameters (JSON), userId

Run migrations: `npx prisma migrate dev` (inside api container)

## Build123d Service

Located in `services/build123d/`. FastAPI service that executes build123d Python code and returns STEP files.

**Endpoints:**
- `GET /render/` - Test endpoint generating a 10x10x10 box
- `POST /render/` - Execute code and return base64-encoded STEP file
  - Request: `{ "code": "...", "filename": "output.step" }`
  - Response: `{ "success": bool, "files": [{ "filename": "...", "content": "<base64>" }], "message": "..." }`

**Run standalone:**
```bash
cd services/build123d
docker build -t build123d .
docker run -p 30222:80 build123d
```

## Implementation Reference

Full specifications in `Chat3D_Docker_Implementation_Plan.md` including all API endpoints, UI layouts, and implementation phases.
