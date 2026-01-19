# Design Document: Public Gallery

## Overview

The Public Gallery feature provides a discovery mechanism for community-shared 3D models. It consists of a backend API that serves gallery data with thumbnails, a frontend gallery page with a responsive grid layout, and a remix flow that integrates with the existing Studio page.

The design leverages the existing `ApprovedExample` table and extends it with thumbnail storage. The gallery API is public (no authentication required) to maximize discoverability, while the remix flow integrates seamlessly with the authenticated Studio experience.

## Architecture

```mermaid
graph TB
    subgraph Frontend
        GP[GalleryPage]
        MC[ModelCard]
        MDM[ModelDetailModal]
        MV[ModelViewer]
        SP[StudioPage]
    end
    
    subgraph Backend
        GA[Gallery API]
        EA[Examples API]
        RA[Render API]
        B123[Build123D Service]
    end
    
    subgraph Database
        AE[(ApprovedExample)]
        M[(Model)]
    end
    
    GP --> MC
    MC --> MDM
    MDM --> MV
    MDM -->|Remix| SP
    
    GP -->|GET /api/gallery| GA
    GA --> AE
    
    EA -->|On Approve| RA
    RA --> B123
    B123 -->|PNG| EA
    EA --> AE
    
    MDM -->|Render on demand| RA
```

## Components and Interfaces

### Backend Components

#### Gallery Router (`api/src/routes/gallery.ts`)

```typescript
// GET /api/gallery - Public endpoint, no authentication required
interface GalleryItem {
  id: number;
  description: string;
  tags: string[];
  code: string;
  thumbnail: string | null;  // base64 PNG or null
  authorEmail: string;
  createdAt: string;  // ISO date string
}

interface GalleryResponse {
  items: GalleryItem[];
}
```

#### Enhanced Examples Router (`api/src/routes/examples.ts`)

```typescript
// Modified POST /api/examples/approve
// After approval, triggers thumbnail generation
interface ApproveRequest {
  modelId: string;
  description: string;
  tags: string[];
}

// Thumbnail generation is async and non-blocking
// Failure to generate thumbnail does not fail the approval
```

#### Thumbnail Service (`api/src/services/thumbnail.ts`)

```typescript
interface ThumbnailResult {
  success: boolean;
  data: string | null;  // base64 PNG
  error?: string;
}

// Generates PNG thumbnail using build123d service
// Returns base64-encoded PNG data
async function generateThumbnail(code: string): Promise<ThumbnailResult>;
```

### Frontend Components

#### GalleryPage (`web/src/pages/GalleryPage.tsx`)

- Fetches gallery items on mount
- Renders responsive grid of ModelCards
- Handles loading and empty states
- Public page (no authentication required)

#### ModelCard (`web/src/components/ModelCard.tsx`)

```typescript
interface ModelCardProps {
  item: GalleryItem;
  onClick: () => void;
}
```

- Displays thumbnail (or placeholder)
- Shows truncated description (max 100 chars)
- Displays tags as badges
- Shows author and date

#### ModelDetailModal (`web/src/components/ModelDetailModal.tsx`)

```typescript
interface ModelDetailModalProps {
  item: GalleryItem;
  isOpen: boolean;
  onClose: () => void;
  onRemix: () => void;
}
```

- Uses `createPortal` for proper modal rendering
- Renders 3D preview on demand using ModelViewer
- Shows full description, all tags, and code
- Remix button triggers navigation to studio

### API Client Extensions

```typescript
// web/src/api/client.ts additions
interface GalleryItem {
  id: number;
  description: string;
  tags: string[];
  code: string;
  thumbnail: string | null;
  authorEmail: string;
  createdAt: string;
}

// Public method (no auth required)
async getGallery(): Promise<{ items: GalleryItem[] }>;
```

## Data Models

### Database Schema Changes

The `ApprovedExample` table needs a new column for thumbnail storage:

```prisma
model ApprovedExample {
  id            Int                          @id @default(autoincrement())
  contributedBy String
  contributor   User                         @relation(fields: [contributedBy], references: [id])
  modelId       String                       @unique
  model         Model                        @relation(fields: [modelId], references: [id])
  description   String
  code          String
  tags          String[]
  thumbnail     String?                      // NEW: base64 PNG thumbnail
  embedding     Unsupported("vector(1536)")?
  createdAt     DateTime                     @default(now())

  @@index([embedding])
}
```

### Gallery Item Data Flow

```mermaid
sequenceDiagram
    participant User
    participant ExamplesAPI
    participant ThumbnailService
    participant Build123D
    participant Database
    
    User->>ExamplesAPI: POST /api/examples/approve
    ExamplesAPI->>Database: Insert ApprovedExample
    ExamplesAPI->>ThumbnailService: generateThumbnail(code)
    ThumbnailService->>Build123D: POST /render (PNG)
    Build123D-->>ThumbnailService: PNG data
    ThumbnailService-->>ExamplesAPI: base64 PNG
    ExamplesAPI->>Database: UPDATE thumbnail
    ExamplesAPI-->>User: { success: true }
```

### Remix Data Flow

```mermaid
sequenceDiagram
    participant User
    participant GalleryPage
    participant Modal
    participant Router
    participant StudioPage
    
    User->>GalleryPage: Click model card
    GalleryPage->>Modal: Open with item data
    User->>Modal: Click "Remix"
    Modal->>Router: Navigate to /?remix={code}
    Router->>StudioPage: Load with remix params
    StudioPage->>StudioPage: Pre-fill code, render model
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Gallery Ordering and Limit

*For any* set of approved examples in the database, the gallery API SHALL return at most 5 items, and those items SHALL be the 5 most recently created examples ordered by creation date descending.

**Validates: Requirements 1.1**

### Property 2: API Response Completeness

*For any* gallery item returned by the API, the response SHALL contain all required fields: id, description, tags, code, thumbnail (or null), authorEmail, and createdAt.

**Validates: Requirements 1.2**

### Property 3: Model Card Display Completeness

*For any* gallery item rendered as a ModelCard, the rendered output SHALL display the thumbnail (or placeholder), description, tags, author, and creation date.

**Validates: Requirements 3.2**

### Property 4: Modal Display Completeness

*For any* gallery item displayed in the ModelDetailModal, the modal SHALL show the full description, all tags, the complete code, and author information.

**Validates: Requirements 4.2**

### Property 5: Remix Code Integrity

*For any* gallery item, when the user clicks "Remix", the studio page SHALL be pre-filled with the exact same code as the original gallery item.

**Validates: Requirements 5.2**

## Error Handling

### API Errors

| Error Condition | Response | HTTP Status |
|-----------------|----------|-------------|
| Database connection failure | `{ message: "Failed to fetch gallery" }` | 500 |
| Invalid query parameters | `{ message: "Invalid parameters" }` | 400 |

### Thumbnail Generation Errors

| Error Condition | Behavior |
|-----------------|----------|
| Build123D service unavailable | Log error, store null thumbnail, complete approval |
| Invalid code (render fails) | Log error, store null thumbnail, complete approval |
| Timeout during render | Log error, store null thumbnail, complete approval |

### Frontend Error States

| Error Condition | UI Behavior |
|-----------------|-------------|
| Gallery API fails | Show error message with retry button |
| 3D render fails in modal | Show error message in preview area |
| Remix navigation fails | Show toast notification with error |

## Testing Strategy

### Unit Tests

Unit tests focus on specific examples and edge cases:

1. **Gallery API Tests**
   - Empty database returns empty array
   - Returns exactly 5 items when more exist
   - Unauthenticated requests succeed
   - Response includes all required fields

2. **Thumbnail Service Tests**
   - Successful thumbnail generation returns base64 PNG
   - Failed render returns null with error logged
   - Timeout handling works correctly

3. **Component Tests**
   - ModelCard renders placeholder when thumbnail is null
   - ModelDetailModal opens/closes correctly
   - Remix button triggers navigation with correct params

### Property-Based Tests

Property tests verify universal properties across generated inputs. Following workspace guidelines, property tests should use `numRuns: 3-5` for database operations.

**Configuration:**
- Use `fast-check` library for property-based testing
- Minimum 3 iterations per property test (database operations)
- Each test tagged with: **Feature: public-gallery, Property {number}: {property_text}**

**Property Test Implementation:**

1. **Property 1: Gallery Ordering and Limit**
   - Generate random approved examples with varying dates
   - Verify API returns at most 5, ordered by date descending
   - Tag: `Feature: public-gallery, Property 1: Gallery Ordering and Limit`

2. **Property 2: API Response Completeness**
   - Generate random approved examples
   - Verify each returned item has all required fields
   - Tag: `Feature: public-gallery, Property 2: API Response Completeness`

3. **Property 3: Model Card Display Completeness**
   - Generate random gallery items
   - Render ModelCard and verify all fields present
   - Tag: `Feature: public-gallery, Property 3: Model Card Display Completeness`

4. **Property 4: Modal Display Completeness**
   - Generate random gallery items
   - Render ModelDetailModal and verify all fields present
   - Tag: `Feature: public-gallery, Property 4: Modal Display Completeness`

5. **Property 5: Remix Code Integrity**
   - Generate random gallery items with various code strings
   - Trigger remix and verify code matches exactly
   - Tag: `Feature: public-gallery, Property 5: Remix Code Integrity`

### Integration Tests

- End-to-end flow: Approve model → Thumbnail generated → Appears in gallery
- Remix flow: Gallery → Modal → Remix → Studio with correct code
- Navigation: Header link → Gallery page loads correctly
