# Implementation Plan: Public Gallery

## Overview

This implementation plan covers the Public Gallery feature for Chat3D. The work is organized into database schema updates, backend API development, thumbnail generation, and frontend components with remix flow integration.

## Tasks

- [ ] 1. Database schema update
  - [ ] 1.1 Add thumbnail column to ApprovedExample table
    - Create Prisma migration adding `thumbnail String?` column to ApprovedExample
    - Run migration to update database
    - _Requirements: 2.2_

- [ ] 2. Implement thumbnail generation service
  - [ ] 2.1 Create thumbnail service
    - Create `api/src/services/thumbnail.ts`
    - Implement `generateThumbnail(code: string)` function that calls Build123D to render PNG
    - Return base64-encoded PNG data or null on failure
    - _Requirements: 2.1, 2.4_
  - [ ] 2.2 Write unit tests for thumbnail service
    - Test successful thumbnail generation
    - Test error handling when Build123D fails
    - _Requirements: 2.1, 2.3_

- [ ] 3. Enhance examples approval with thumbnail generation
  - [ ] 3.1 Modify examples router to generate thumbnails on approval
    - Update `POST /api/examples/approve` to call thumbnail service after approval
    - Store thumbnail in database (null if generation fails)
    - Ensure approval succeeds even if thumbnail fails
    - _Requirements: 2.1, 2.2, 2.3_
  - [ ] 3.2 Write unit tests for enhanced approval endpoint
    - Test approval with successful thumbnail generation
    - Test approval continues when thumbnail generation fails
    - _Requirements: 2.1, 2.3_

- [ ] 4. Implement gallery API endpoint
  - [ ] 4.1 Create gallery router
    - Create `api/src/routes/gallery.ts`
    - Implement `GET /api/gallery` endpoint (no authentication required)
    - Return top 5 most recent approved examples with all required fields
    - Register route in main app
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [ ] 4.2 Write property test for gallery ordering and limit
    - **Property 1: Gallery Ordering and Limit**
    - **Validates: Requirements 1.1**
  - [ ] 4.3 Write property test for API response completeness
    - **Property 2: API Response Completeness**
    - **Validates: Requirements 1.2**

- [ ] 5. Checkpoint - Backend complete
  - Ensure all backend tests pass, ask the user if questions arise.

- [ ] 6. Add gallery API client method
  - [ ] 6.1 Extend API client with gallery method
    - Add `GalleryItem` type to `web/src/api/types.ts`
    - Add `getGallery()` method to `web/src/api/client.ts` (no auth required)
    - _Requirements: 1.1, 1.2_

- [ ] 7. Create ModelCard component
  - [ ] 7.1 Implement ModelCard component
    - Create `web/src/components/ModelCard.tsx`
    - Display thumbnail (or placeholder), truncated description, tags, author, date
    - Handle click to open detail modal
    - _Requirements: 3.2, 3.3_
  - [ ] 7.2 Write property test for model card display completeness
    - **Property 3: Model Card Display Completeness**
    - **Validates: Requirements 3.2**

- [ ] 8. Create ModelDetailModal component
  - [ ] 8.1 Implement ModelDetailModal component
    - Create `web/src/components/ModelDetailModal.tsx`
    - Use `createPortal` for proper modal rendering
    - Display full description, all tags, code, author info
    - Include 3D preview using ModelViewer
    - Add Remix button
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - [ ] 8.2 Write property test for modal display completeness
    - **Property 4: Modal Display Completeness**
    - **Validates: Requirements 4.2**

- [ ] 9. Create GalleryPage
  - [ ] 9.1 Implement GalleryPage component
    - Create `web/src/pages/GalleryPage.tsx`
    - Fetch gallery items on mount
    - Display responsive grid of ModelCards
    - Handle loading, empty, and error states
    - _Requirements: 3.1, 3.4, 3.5_
  - [ ] 9.2 Add gallery route to App.tsx
    - Add `/gallery` route (public, no auth required)
    - _Requirements: 3.1_

- [ ] 10. Implement remix flow
  - [ ] 10.1 Add remix functionality to StudioPage
    - Parse `remix` query parameter on mount
    - Pre-fill code from query parameter
    - Trigger automatic render when remix code is loaded
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - [ ] 10.2 Write property test for remix code integrity
    - **Property 5: Remix Code Integrity**
    - **Validates: Requirements 5.2**

- [ ] 11. Add gallery navigation link
  - [ ] 11.1 Update header navigation
    - Add "Gallery" link to StudioPage header
    - Ensure link is visible for all users
    - _Requirements: 6.1, 6.2, 6.3_
  - [ ] 11.2 Add gallery link to LoginPage for unauthenticated users
    - Add link to browse gallery before logging in
    - _Requirements: 6.3_

- [ ] 12. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks are required for comprehensive implementation
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties
- The gallery API is public (no auth) to maximize discoverability
- Thumbnail generation is non-blocking - approval succeeds even if thumbnail fails
