# Design Document: Image Rendering Endpoint

## Overview

This design describes the implementation of a PNG image rendering system for the Chat3D application. The system enables server-side rendering of 3D models from STL data into PNG images from multiple viewing angles (front, top, isometric). This capability is essential for enabling vision models to evaluate the quality of AI-generated 3D models.

The solution uses headless Three.js rendering via Puppeteer, which reuses the existing STL rendering pipeline and maintains visual consistency with the frontend ModelViewer component.

## Architecture

```mermaid
flowchart LR
    Client[Client] --> ExpressAPI[Express API<br>/api/render/image]
    ExpressAPI --> Build123d[Build123d Service<br>/render/]
    Build123d --> STL[STL Data]
    STL --> ExpressAPI
    ExpressAPI --> ImageRenderer[Image Renderer<br>Puppeteer + Three.js]
    ImageRenderer --> PNG[PNG Images]
    PNG --> ExpressAPI
    ExpressAPI --> Client
```

### Request Flow

1. Client sends `POST /api/render/image` with build123d code
2. Express API calls Build123d Service to generate STL
3. Express API passes STL data to Image Renderer
4. Image Renderer uses Puppeteer to run headless Three.js
5. Three.js renders STL from three angles, captures screenshots
6. Base64-encoded PNGs returned to client

## Components and Interfaces

### 1. Express API Route (`api/src/routes/renderImage.ts`)

New route handler for image rendering requests.

```typescript
// POST /api/render/image
interface RenderImageRequest {
  code: string;           // build123d Python code
  filename?: string;      // optional, defaults to 'output'
  width?: number;         // image width, defaults to 512
  height?: number;        // image height, defaults to 512
}

interface RenderImageResponse {
  success: boolean;
  images?: ImageData[];
  message?: string;
}

interface ImageData {
  angle: 'front' | 'top' | 'isometric';
  content: string;        // base64-encoded PNG
}
```

### 2. Image Renderer Service (`api/src/services/imageRenderer.ts`)

Core service that manages Puppeteer and Three.js rendering.

```typescript
interface ImageRendererOptions {
  width: number;
  height: number;
  angles: ViewingAngle[];
}

type ViewingAngle = 'front' | 'top' | 'isometric';

interface RenderedImage {
  angle: ViewingAngle;
  content: string;  // base64 PNG
}

// Main function
async function renderStlToImages(
  stlData: string,  // base64-encoded STL
  options: ImageRendererOptions
): Promise<RenderedImage[]>
```

### 3. Three.js Rendering Template (`api/src/templates/stlRenderer.html`)

HTML template loaded by Puppeteer containing Three.js rendering logic.

```typescript
// Camera positions for each angle (calculated from bounding box)
interface CameraConfig {
  front: { position: [0, 0, distance], lookAt: [0, 0, 0] };
  top: { position: [0, distance, 0], lookAt: [0, 0, 0] };
  isometric: { position: [distance, distance, distance], lookAt: [0, 0, 0] };
}
```

### 4. Build123d Service Integration

Extends existing `api/src/services/build123d.ts` to support image rendering workflow.

```typescript
// Existing function - no changes needed
async function renderCode(code: string, filename: string): Promise<RenderResult>

// New orchestration function
async function renderCodeToImages(
  code: string,
  options?: { width?: number; height?: number }
): Promise<RenderImageResponse>
```

## Data Models

### Request/Response Types

```typescript
// Input validation schema (Zod)
const renderImageSchema = z.object({
  code: z.string().min(1, 'Code is required'),
  filename: z.string().default('output'),
  width: z.number().int().min(64).max(2048).default(512),
  height: z.number().int().min(64).max(2048).default(512)
});

// API Response
interface RenderImageResponse {
  success: boolean;
  images?: Array<{
    angle: 'front' | 'top' | 'isometric';
    content: string;  // base64 PNG
  }>;
  message?: string;  // error message if success=false
}
```

### Internal Types

```typescript
// Puppeteer page context
interface RenderContext {
  page: Page;
  browser: Browser;
}

// Rendering result from Three.js
interface ThreeJsRenderResult {
  angle: string;
  dataUrl: string;  // data:image/png;base64,...
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the acceptance criteria analysis, the following properties can be verified through property-based testing:

### Property 1: Successful Render Response Structure

*For any* valid STL data passed to the Image_Renderer, the response SHALL contain exactly three images with angles 'front', 'top', and 'isometric', where each image content is a valid base64-encoded PNG.

**Validates: Requirements 1.1, 1.3, 2.4**

### Property 2: Resolution Configuration

*For any* valid resolution configuration (width and height between 64 and 2048 pixels), the rendered PNG images SHALL have dimensions matching the requested width and height.

**Validates: Requirements 1.2**

### Property 3: Error Response Structure

*For any* invalid input (empty STL, malformed data, invalid code), the API SHALL return a response with `success: false` and a non-empty `message` string describing the error.

**Validates: Requirements 1.4, 2.5**

### Property 4: HTTP Status Code Mapping

*For any* request that results in a client error (invalid input, bad code), the API SHALL return HTTP 400. *For any* request that results in a server error (Puppeteer crash, timeout), the API SHALL return HTTP 500.

**Validates: Requirements 4.4**

## Error Handling

### Error Categories

| Error Type | HTTP Status | Response |
|------------|-------------|----------|
| Invalid/empty code | 400 | `{ success: false, message: "Code is required" }` |
| Build123d syntax error | 400 | `{ success: false, message: "Syntax error: ..." }` |
| Build123d execution error | 400 | `{ success: false, message: "Execution error: ..." }` |
| Invalid STL data | 400 | `{ success: false, message: "Invalid model data" }` |
| Puppeteer launch failure | 500 | `{ success: false, message: "Renderer unavailable" }` |
| Render timeout | 500 | `{ success: false, message: "Render timeout exceeded" }` |

### Timeout Configuration

```typescript
const RENDER_TIMEOUT_MS = 30000;  // 30 seconds max per render
const PUPPETEER_LAUNCH_TIMEOUT_MS = 10000;  // 10 seconds to launch browser
```

### Error Propagation

```mermaid
flowchart TD
    Request[Request] --> Validate{Valid Input?}
    Validate -->|No| E400[HTTP 400]
    Validate -->|Yes| Build123d[Call Build123d]
    Build123d -->|Error| E400
    Build123d -->|Success| Render[Render Images]
    Render -->|Timeout| E500[HTTP 500]
    Render -->|Crash| E500
    Render -->|Success| Success[HTTP 200]
```

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests for comprehensive coverage:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify universal properties across randomized inputs

### Property-Based Testing Configuration

- **Library**: fast-check (already compatible with Vitest)
- **Minimum iterations**: 100 per property test (due to randomization benefits)
- **Tag format**: `Feature: image-rendering-endpoint, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **API Route Tests** (`api/src/routes/__tests__/renderImage.test.ts`)
   - Endpoint exists and accepts POST requests
   - Input validation (missing code, invalid dimensions)
   - Successful render returns correct structure
   - Error responses have correct format

2. **Image Renderer Tests** (`api/src/services/__tests__/imageRenderer.test.ts`)
   - Renders valid STL to PNG
   - Handles invalid STL gracefully
   - Respects timeout configuration
   - Produces correct image dimensions

3. **Integration Tests**
   - Full pipeline: code → STL → PNG
   - Build123d service integration
   - Error propagation through pipeline

#### Property Tests

1. **Response Structure Property** (`api/src/services/__tests__/imageRenderer.property.test.ts`)
   - Generate random valid STL data
   - Verify response always has 3 images with correct angles
   - Verify each image is valid base64 PNG

2. **Resolution Property**
   - Generate random valid dimensions (64-2048)
   - Verify output images match requested dimensions

3. **Error Response Property**
   - Generate various invalid inputs
   - Verify all return success=false with message

4. **HTTP Status Property**
   - Generate client errors and server errors
   - Verify correct HTTP status codes

### Test Data

```typescript
// Sample valid STL for testing (simple cube)
const VALID_STL_BASE64 = '...';  // Pre-generated valid STL

// Invalid inputs for error testing
const INVALID_INPUTS = [
  '',                    // empty
  'not-base64!@#',      // invalid base64
  btoa('not stl data'), // valid base64, invalid STL
];
```

### Mocking Strategy

- Mock Puppeteer for unit tests (avoid browser overhead)
- Mock Build123d service for API route tests
- Use real Puppeteer for integration tests (with timeout)
