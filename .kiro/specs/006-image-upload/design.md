# Design Document: Image Upload

## Overview

This design describes the implementation of image upload functionality for Chat3D. The feature allows users to upload reference images directly through the chat interface instead of providing URLs, enabling a more intuitive way to share visual references that guide 3D model generation.

The implementation consists of:
- An enhanced `ChatInput` component with drag-and-drop and file picker support
- An image upload endpoint (`POST /api/upload/image`) for receiving and storing images
- An image retrieval endpoint (`GET /api/upload/image/:id`) for serving stored images
- Integration with the existing generation flow to pass reference images to the agent
- Display of uploaded images in chat messages

This builds on Milestone 5 (Chat-Based UI) which provides the chat interface, and Milestone 2 (Visual Evaluation Service) which already supports reference image comparison.

## Architecture

```mermaid
flowchart TB
    subgraph Frontend["Frontend"]
        ChatInput[ChatInput Component]
        ImagePreview[Image Preview]
        ChatMessage[ChatMessage Component]
    end
    
    subgraph UploadFlow["Upload Flow"]
        DragDrop[Drag & Drop Handler]
        FilePicker[File Picker]
        Validator[File Validator]
    end
    
    subgraph API["Express API"]
        UploadEndpoint["POST /api/upload/image"]
        RetrieveEndpoint["GET /api/upload/image/:id"]
        StreamEndpoint["POST /api/generate/stream"]
    end
    
    subgraph Storage["Image Storage"]
        MemoryStore[In-Memory Store]
        TTLCleanup[TTL Cleanup]
    end
    
    subgraph Agent["Agent Layer"]
        AgentExec[Agent Execution]
        VisualEval[Visual Evaluation]
    end
    
    ChatInput --> DragDrop
    ChatInput --> FilePicker
    DragDrop --> Validator
    FilePicker --> Validator
    Validator --> ImagePreview
    
    ImagePreview -->|upload| UploadEndpoint
    UploadEndpoint --> MemoryStore
    MemoryStore --> TTLCleanup
    
    ChatInput -->|generation with referenceUrl| StreamEndpoint
    StreamEndpoint --> AgentExec
    AgentExec --> VisualEval
    VisualEval -->|fetch reference| RetrieveEndpoint
    RetrieveEndpoint --> MemoryStore
    
    ChatMessage -->|display| RetrieveEndpoint
```

### Upload and Generation Flow

```mermaid
sequenceDiagram
    participant User
    participant ChatInput
    participant UploadAPI as /api/upload/image
    participant Storage as Image Storage
    participant StreamAPI as /api/generate/stream
    participant Agent
    participant VisualEval as Visual Evaluation
    
    User->>ChatInput: Drop/select image file
    ChatInput->>ChatInput: Validate file type & size
    ChatInput->>ChatInput: Show preview thumbnail
    
    User->>ChatInput: Enter prompt & click Generate
    ChatInput->>UploadAPI: POST multipart/form-data
    UploadAPI->>UploadAPI: Validate file
    UploadAPI->>Storage: Store image with TTL
    Storage-->>UploadAPI: imageId
    UploadAPI-->>ChatInput: { id, url }
    
    ChatInput->>StreamAPI: POST { prompt, referenceUrl }
    StreamAPI->>Agent: Generate with reference
    
    loop Evaluation iterations
        Agent->>VisualEval: Evaluate with reference
        VisualEval->>Storage: GET /api/upload/image/:id
        Storage-->>VisualEval: Image data
        VisualEval-->>Agent: Similarity score
    end
    
    Agent-->>StreamAPI: Complete
    StreamAPI-->>ChatInput: SSE complete event
```

### Component Integration

```mermaid
flowchart TB
    subgraph ChatPanel["ChatPanel Component"]
        MessageList[Message List]
        ChatInput[ChatInput]
    end
    
    subgraph ChatInput["ChatInput Component"]
        DropZone[Drop Zone Overlay]
        InputField[Text Input]
        AttachButton[Attach Button]
        PreviewArea[Preview Area]
        SendButton[Send/Generate Button]
    end
    
    subgraph PreviewArea["Preview Area"]
        Thumbnail[Image Thumbnail]
        RemoveButton[Remove Button]
        FileName[File Name]
    end
    
    ChatPanel --> ChatInput
    ChatInput --> DropZone
    ChatInput --> InputField
    ChatInput --> AttachButton
    ChatInput --> PreviewArea
    ChatInput --> SendButton
    
    AttachButton -->|click| FilePicker[Hidden File Input]
    DropZone -->|drop| FileHandler[File Handler]
    FilePicker -->|change| FileHandler
    FileHandler --> PreviewArea
```

## Components and Interfaces

### 1. Image Upload Types (`api/src/types/upload.ts`)

```typescript
// Upload request validation
interface ImageUploadRequest {
  file: Express.Multer.File;
}

// Upload response
interface ImageUploadResponse {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

// Stored image metadata
interface StoredImage {
  id: string;
  data: Buffer;
  mimeType: string;
  filename: string;
  size: number;
  createdAt: Date;
  expiresAt: Date;
}

// Supported MIME types
const SUPPORTED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp'
] as const;

type SupportedMimeType = typeof SUPPORTED_MIME_TYPES[number];

// Size limits
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const IMAGE_TTL_MS = 30 * 60 * 1000; // 30 minutes
```

### 2. Image Storage Service (`api/src/services/imageStorage.ts`)

In-memory storage for uploaded images with TTL cleanup.

```typescript
class ImageStorageService {
  private images: Map<string, StoredImage>;
  private cleanupInterval: NodeJS.Timeout;
  
  constructor(ttlMs?: number);
  
  // Store an image and return its ID
  store(file: Express.Multer.File): StoredImage;
  
  // Retrieve an image by ID
  get(id: string): StoredImage | undefined;
  
  // Delete an image
  delete(id: string): boolean;
  
  // Check if image exists
  exists(id: string): boolean;
  
  // Get image URL for a stored image
  getUrl(id: string): string;
  
  // Cleanup expired images
  private cleanup(): void;
  
  // Stop cleanup interval
  destroy(): void;
}
```

### 3. Upload Routes (`api/src/routes/upload.ts`)

```typescript
import { Router } from 'express';
import multer from 'multer';

const router = Router();

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE
  },
  fileFilter: (req, file, cb) => {
    if (SUPPORTED_MIME_TYPES.includes(file.mimetype as SupportedMimeType)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'));
    }
  }
});

// POST /api/upload/image - Upload a reference image
router.post('/image', authenticate, upload.single('image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file provided' });
  }
  
  const stored = imageStorage.store(req.file);
  
  res.json({
    id: stored.id,
    url: imageStorage.getUrl(stored.id),
    filename: stored.filename,
    mimeType: stored.mimeType,
    size: stored.size
  });
});

// GET /api/upload/image/:id - Retrieve an uploaded image
router.get('/image/:id', async (req, res) => {
  const image = imageStorage.get(req.params.id);
  
  if (!image) {
    return res.status(404).json({ error: 'Image not found' });
  }
  
  res.set({
    'Content-Type': image.mimeType,
    'Content-Length': image.size,
    'Cache-Control': 'private, max-age=1800' // 30 min cache
  });
  
  res.send(image.data);
});

export default router;
```

### 4. Frontend Types (`web/src/types/upload.ts`)

```typescript
// Attached image state
interface AttachedImage {
  file: File;
  preview: string;  // Object URL for preview
  uploading: boolean;
  uploadedId?: string;
  uploadedUrl?: string;
  error?: string;
}

// Upload response from API
interface UploadResponse {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

// File validation result
interface FileValidationResult {
  valid: boolean;
  error?: string;
}
```

### 5. Image Upload Hook (`web/src/hooks/useImageUpload.ts`)

```typescript
interface UseImageUploadReturn {
  attachedImage: AttachedImage | null;
  isDragging: boolean;
  
  // Attach a file (from drop or picker)
  attachFile: (file: File) => FileValidationResult;
  
  // Remove attached image
  removeImage: () => void;
  
  // Upload the attached image
  uploadImage: () => Promise<UploadResponse>;
  
  // Drag event handlers
  handleDragEnter: (e: DragEvent) => void;
  handleDragLeave: (e: DragEvent) => void;
  handleDragOver: (e: DragEvent) => void;
  handleDrop: (e: DragEvent) => void;
}

function useImageUpload(): UseImageUploadReturn;
```

### 6. Enhanced ChatInput Component (`web/src/components/ChatInput.tsx`)

```typescript
interface ChatInputProps {
  onSendMessage: (content: string) => void;
  onStartGeneration: (prompt: string, referenceUrl?: string) => void;
  status: StreamStatus;
  disabled?: boolean;
}

function ChatInput({
  onSendMessage,
  onStartGeneration,
  status,
  disabled
}: ChatInputProps): JSX.Element;
```

**Features:**
- Drop zone overlay when dragging files
- Attach button to open file picker
- Preview thumbnail with remove button
- Upload progress indicator
- Error display for invalid files

### 7. API Client Extensions (`web/src/api/client.ts`)

```typescript
class ApiClient {
  // ... existing methods
  
  // Upload a reference image
  async uploadImage(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append('image', file);
    
    const response = await fetch(`${this.baseUrl}/api/upload/image`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.token}`
      },
      body: formData
    });
    
    if (!response.ok) {
      throw new Error('Upload failed');
    }
    
    return response.json();
  }
}
```

### 8. Chat Message with Image (`web/src/components/ChatMessage.tsx`)

Extended to display user messages with attached images.

```typescript
// Extended UserMessage type
interface UserMessage extends BaseMessage {
  type: 'user';
  content: string;
  imageUrl?: string;  // Reference image URL
  status?: 'sending' | 'sent' | 'error';
}
```

## Data Models

### Stored Image Schema

```typescript
interface StoredImage {
  id: string;           // UUID v4
  data: Buffer;         // Raw image data
  mimeType: string;     // 'image/png' | 'image/jpeg' | 'image/webp'
  filename: string;     // Original filename
  size: number;         // File size in bytes
  createdAt: Date;      // Upload timestamp
  expiresAt: Date;      // TTL expiration
}
```

### Upload Request/Response

```typescript
// Request: multipart/form-data with 'image' field

// Response (success)
interface UploadResponse {
  id: string;           // Image ID for retrieval
  url: string;          // Full URL to retrieve image
  filename: string;     // Original filename
  mimeType: string;     // Detected MIME type
  size: number;         // File size in bytes
}

// Response (error)
interface UploadErrorResponse {
  error: string;        // Error description
}
```

### Frontend State

```typescript
// ChatInput state
interface ChatInputState {
  prompt: string;
  attachedImage: AttachedImage | null;
  isDragging: boolean;
}

// AttachedImage lifecycle
// 1. User drops/selects file → { file, preview, uploading: false }
// 2. User clicks Generate → { ..., uploading: true }
// 3. Upload completes → { ..., uploading: false, uploadedId, uploadedUrl }
// 4. Generation starts with referenceUrl
// 5. User removes or new chat → null
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*



Based on the prework analysis, the following properties can be verified through testing:

### Property 1: Valid File Type Acceptance

*For any* file with a valid MIME type (image/png, image/jpeg, image/webp), when attached via drag-drop or file picker, the ChatInput SHALL accept the file and display a preview thumbnail.

**Validates: Requirements 1.2, 1.4**

### Property 2: Invalid File Type Rejection (Frontend)

*For any* file with an invalid MIME type (not PNG, JPG, or WebP), when a user attempts to attach it, the ChatInput SHALL reject the file and display an error message.

**Validates: Requirements 1.5**

### Property 3: Drop Zone Indicator on Drag

*For any* drag event over the ChatInput component, the component SHALL display a visual drop zone indicator while dragging is active.

**Validates: Requirements 1.1**

### Property 4: Image Upload-Store-Retrieve Round-Trip

*For any* valid image file uploaded to the Upload_Endpoint, storing the image and then retrieving it by the returned ID SHALL return the same image data with correct content type.

**Validates: Requirements 2.1, 2.4, 5.1**

### Property 5: Invalid MIME Type Rejection (Backend)

*For any* file with an unsupported MIME type sent to the Upload_Endpoint, the service SHALL reject the upload with a 400 error response.

**Validates: Requirements 2.3**

### Property 6: 404 for Invalid Image IDs

*For any* image ID that does not exist in storage or has expired, the retrieval endpoint SHALL return a 404 error response.

**Validates: Requirements 5.2**

### Property 7: User Message with Image Renders Correctly

*For any* user message that includes an imageUrl, the ChatMessage component SHALL render the message content along with a visible image element displaying the referenced image.

**Validates: Requirements 3.3**

## Error Handling

### Error Categories

| Error Type | Handling | User Feedback |
|------------|----------|---------------|
| Invalid file type (frontend) | Reject before upload | Display error message below input |
| File too large (frontend) | Reject before upload | Display "File exceeds 10MB limit" |
| Invalid file type (backend) | Return 400 | Display upload error |
| File too large (backend) | Return 413 | Display upload error |
| Upload network failure | Catch error | Display "Upload failed, please try again" |
| Image not found (404) | Return 404 | Display placeholder or error |
| Storage failure | Return 500 | Display "Server error, please try again" |

### Error Flow

```mermaid
flowchart TD
    Start[User attaches file] --> ValidateType{Valid type?}
    ValidateType -->|No| ShowTypeError[Show "Invalid file type" error]
    ValidateType -->|Yes| ValidateSize{Under 10MB?}
    ValidateSize -->|No| ShowSizeError[Show "File too large" error]
    ValidateSize -->|Yes| ShowPreview[Show preview thumbnail]
    
    ShowPreview --> UserGenerates[User clicks Generate]
    UserGenerates --> Upload[Upload to /api/upload/image]
    
    Upload --> UploadResult{Upload OK?}
    UploadResult -->|No| ShowUploadError[Show upload error]
    UploadResult -->|Yes| StartGeneration[Start generation with referenceUrl]
    
    ShowTypeError --> AllowRetry[Allow new file selection]
    ShowSizeError --> AllowRetry
    ShowUploadError --> AllowRetry
```

### Validation Rules

```typescript
// Frontend validation (before upload)
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

function validateFile(file: File): FileValidationResult {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return { valid: false, error: 'Please upload a PNG, JPG, or WebP image' };
  }
  if (file.size > MAX_SIZE_BYTES) {
    return { valid: false, error: 'File size must be under 10MB' };
  }
  return { valid: true };
}

// Backend validation (multer config)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE_BYTES },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'));
    }
  }
});
```

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify file validation, round-trip storage, and rendering invariants

### Property-Based Testing Configuration

- **Library**: fast-check (compatible with Jest for backend, Vitest for frontend)
- **Iterations**: 3-5 per property test (per workspace guidelines)
- **Tag format**: `Feature: image-upload, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **ImageStorageService Tests** (`api/src/services/__tests__/imageStorage.test.ts`)
   - Stores image and returns valid ID
   - Retrieves stored image by ID
   - Returns undefined for non-existent ID
   - Deletes image by ID
   - Expires images after TTL
   - Generates correct URL for stored image

2. **Upload Route Tests** (`api/src/routes/__tests__/upload.test.ts`)
   - Returns 401 without authentication
   - Returns 400 when no file provided
   - Returns 400 for unsupported file type
   - Returns 413 for file exceeding size limit
   - Returns 200 with image ID for valid upload
   - GET returns image data with correct content type
   - GET returns 404 for invalid ID
   - GET sets appropriate cache headers

3. **useImageUpload Hook Tests** (`web/src/hooks/__tests__/useImageUpload.test.ts`)
   - Returns null attachedImage initially
   - Accepts valid PNG file
   - Accepts valid JPG file
   - Accepts valid WebP file
   - Rejects invalid file type
   - Rejects file over 10MB
   - Creates preview URL for attached file
   - Clears preview on removeImage
   - Sets isDragging on drag enter
   - Clears isDragging on drag leave
   - Handles drop event with valid file

4. **ChatInput Component Tests** (`web/src/components/__tests__/ChatInput.test.tsx`)
   - Renders attach button
   - Shows drop zone on drag over
   - Hides drop zone on drag leave
   - Shows preview when image attached
   - Shows remove button with preview
   - Clears preview on remove click
   - Uploads image before generation
   - Passes referenceUrl to onStartGeneration
   - Shows error for invalid file

5. **ChatMessage Image Tests** (`web/src/components/__tests__/ChatMessage.test.tsx`)
   - Renders user message with image
   - Displays image from imageUrl
   - Shows message content alongside image

#### Property Tests

1. **File Validation Property** (`web/src/hooks/__tests__/useImageUpload.property.test.ts`)
   - Generate random valid MIME types → accepted
   - Generate random invalid MIME types → rejected
   - `{ numRuns: 5 }`

2. **Image Round-Trip Property** (`api/src/services/__tests__/imageStorage.property.test.ts`)
   - Generate random image buffers with valid MIME types
   - Store and retrieve → data matches
   - `{ numRuns: 3 }`

3. **404 for Invalid IDs Property** (`api/src/routes/__tests__/upload.property.test.ts`)
   - Generate random UUIDs not in storage
   - GET returns 404
   - `{ numRuns: 3 }`

### Test Data Generators

```typescript
import * as fc from 'fast-check';

// Generate valid MIME types
const validMimeTypeArbitrary = fc.constantFrom(
  'image/png',
  'image/jpeg',
  'image/webp'
);

// Generate invalid MIME types
const invalidMimeTypeArbitrary = fc.constantFrom(
  'image/gif',
  'image/bmp',
  'image/svg+xml',
  'application/pdf',
  'text/plain',
  'video/mp4'
);

// Generate random image buffer (small for testing)
const imageBufferArbitrary = fc.uint8Array({ 
  minLength: 100, 
  maxLength: 1000 
}).map(arr => Buffer.from(arr));

// Generate mock File object
const mockFileArbitrary = (mimeType: string) => fc.record({
  name: fc.string({ minLength: 1, maxLength: 50 }).map(s => `${s}.png`),
  type: fc.constant(mimeType),
  size: fc.integer({ min: 100, max: 5 * 1024 * 1024 }) // Up to 5MB
});
```

### Mocking Strategy

- Mock multer for upload route tests
- Mock fetch for API client tests
- Mock URL.createObjectURL for preview tests
- Use real ImageStorageService (pure in-memory, no I/O)
- Mock authentication middleware for route tests
