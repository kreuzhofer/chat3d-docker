# Implementation Plan: Image Upload

## Overview

This plan implements image upload functionality for Chat3D, allowing users to upload reference images through the chat interface. The implementation follows the existing patterns from the streaming API and chat-based UI milestones.

## Tasks

- [ ] 1. Create image storage service
  - [ ] 1.1 Create `api/src/types/upload.ts` with type definitions
    - Define StoredImage, ImageUploadResponse, SupportedMimeType
    - Define constants: SUPPORTED_MIME_TYPES, MAX_FILE_SIZE, IMAGE_TTL_MS
    - _Requirements: 2.1, 2.2, 2.3_

  - [ ] 1.2 Create `api/src/services/imageStorage.ts`
    - Implement ImageStorageService class with Map-based storage
    - Implement store(), get(), delete(), exists(), getUrl() methods
    - Implement TTL cleanup with setInterval
    - Generate UUIDs for image IDs
    - _Requirements: 2.1, 2.4, 5.1, 5.2_

  - [ ] 1.3 Write property test for image round-trip
    - **Property 4: Image Upload-Store-Retrieve Round-Trip**
    - **Validates: Requirements 2.1, 2.4, 5.1**

  - [ ] 1.4 Write unit tests for ImageStorageService
    - Test store returns valid ID
    - Test get retrieves stored image
    - Test get returns undefined for non-existent ID
    - Test TTL expiration
    - _Requirements: 2.1, 5.1, 5.2_

- [ ] 2. Create upload API routes
  - [ ] 2.1 Install multer dependency
    - Run `npm install multer @types/multer`
    - _Requirements: 2.1_

  - [ ] 2.2 Create `api/src/routes/upload.ts`
    - Configure multer with memory storage and file filter
    - Implement POST /api/upload/image endpoint
    - Implement GET /api/upload/image/:id endpoint
    - Add authentication middleware
    - Set appropriate response headers for image retrieval
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 5.1, 5.2, 5.3_

  - [ ] 2.3 Register upload routes in `api/src/index.ts`
    - Import and mount upload routes at /api/upload
    - _Requirements: 2.1_

  - [ ] 2.4 Write property test for invalid MIME type rejection
    - **Property 5: Invalid MIME Type Rejection (Backend)**
    - **Validates: Requirements 2.3**

  - [ ] 2.5 Write property test for 404 on invalid IDs
    - **Property 6: 404 for Invalid Image IDs**
    - **Validates: Requirements 5.2**

  - [ ] 2.6 Write unit tests for upload routes
    - Test 401 without auth
    - Test 400 for no file
    - Test 400 for invalid type
    - Test 413 for oversized file
    - Test 200 for valid upload
    - Test GET returns image with correct content type
    - Test GET returns 404 for invalid ID
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 5.1, 5.2, 5.3_

- [ ] 3. Checkpoint - Backend complete
  - Ensure all backend tests pass, ask the user if questions arise.

- [ ] 4. Create frontend upload types and hook
  - [ ] 4.1 Create `web/src/types/upload.ts`
    - Define AttachedImage, UploadResponse, FileValidationResult
    - Define validation constants
    - _Requirements: 1.2, 1.5_

  - [ ] 4.2 Create `web/src/hooks/useImageUpload.ts`
    - Implement file validation (type and size)
    - Implement attachFile(), removeImage(), uploadImage()
    - Implement drag event handlers
    - Manage preview URL with URL.createObjectURL
    - Clean up preview URL on unmount
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7_

  - [ ] 4.3 Write property test for file validation
    - **Property 1: Valid File Type Acceptance**
    - **Property 2: Invalid File Type Rejection (Frontend)**
    - **Validates: Requirements 1.2, 1.4, 1.5**

  - [ ] 4.4 Write unit tests for useImageUpload hook
    - Test initial state
    - Test valid file acceptance
    - Test invalid file rejection
    - Test preview URL creation
    - Test drag state management
    - _Requirements: 1.1, 1.2, 1.5, 1.7_

- [ ] 5. Extend API client
  - [ ] 5.1 Add uploadImage method to `web/src/api/client.ts`
    - Implement FormData upload with authentication
    - Return UploadResponse on success
    - _Requirements: 3.1_

- [ ] 6. Create ChatInput component with image upload
  - [ ] 6.1 Create `web/src/components/ChatInput.tsx`
    - Add drop zone overlay with visual indicator
    - Add attach button with hidden file input
    - Add preview area with thumbnail and remove button
    - Integrate useImageUpload hook
    - Handle upload before generation
    - Pass referenceUrl to onStartGeneration
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 3.1, 3.2_

  - [ ] 6.2 Write property test for drop zone indicator
    - **Property 3: Drop Zone Indicator on Drag**
    - **Validates: Requirements 1.1**

  - [ ] 6.3 Write unit tests for ChatInput
    - Test attach button renders
    - Test drop zone shows on drag
    - Test preview displays when image attached
    - Test remove button clears preview
    - Test upload called before generation
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7, 3.1, 3.2_

- [ ] 7. Extend ChatMessage for images
  - [ ] 7.1 Update `web/src/types/chat.ts`
    - Add imageUrl field to UserMessage type
    - _Requirements: 3.3_

  - [ ] 7.2 Update `web/src/components/ChatMessage.tsx`
    - Render image for user messages with imageUrl
    - Style image display within message bubble
    - _Requirements: 3.3_

  - [ ] 7.3 Write property test for message with image rendering
    - **Property 7: User Message with Image Renders Correctly**
    - **Validates: Requirements 3.3**

  - [ ] 7.4 Write unit tests for ChatMessage with image
    - Test user message with image renders img element
    - Test image src matches imageUrl
    - _Requirements: 3.3_

- [ ] 8. Integrate ChatInput into ChatPanel
  - [ ] 8.1 Update `web/src/components/ChatPanel.tsx`
    - Replace inline input with ChatInput component
    - Pass required props (status, callbacks)
    - _Requirements: 3.1, 3.2_

  - [ ] 8.2 Update useGenerationStream to handle image messages
    - Store imageUrl in user messages
    - _Requirements: 3.3_

- [ ] 9. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks including tests are required for comprehensive coverage
- Backend uses in-memory storage with 30-minute TTL (no database changes needed)
- Frontend validation mirrors backend validation for better UX
- The existing referenceUrl flow in the agent is reused - no agent changes needed
- Property tests use fast-check with `{ numRuns: 3-5 }` per workspace guidelines
