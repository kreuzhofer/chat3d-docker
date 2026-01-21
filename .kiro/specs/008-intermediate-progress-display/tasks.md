# Implementation Plan: Intermediate Progress Display

## Overview

This implementation plan breaks down the intermediate progress display feature into discrete coding tasks. The feature extends the existing streaming API and chat UI to show real-time intermediate results during model generation, plus adds an internal image search tool for the agent.

## Tasks

- [x] 1. Extend streaming event types
  - [x] 1.1 Add IntermediateModelEvent, PreviewImageEvent, and ProgressEvent types to `api/src/streaming/types.ts`
    - Define interfaces with all required fields per design
    - Update StreamEvent union type
    - _Requirements: 3.3, 3.4_
  
  - [x] 1.2 Write property test for event structure validation
    - **Property 8: Intermediate Model Event Structure**
    - **Validates: Requirements 3.3**

- [x] 2. Implement event filtering
  - [x] 2.1 Create EventFilter class in `api/src/streaming/eventFilter.ts`
    - Implement filter() method to hide internal tool calls
    - Implement shouldShowIntermediateModel() to check validation.success
    - Configure default hidden tools list including 'imageSearch'
    - _Requirements: 4.5, 6.1, 6.2, 6.4, 6.5_
  
  - [x] 2.2 Write property test for internal operations filtering
    - **Property 4: Internal Operations Filtering**
    - **Validates: Requirements 4.5, 6.4, 6.5**
  
  - [x] 2.3 Write property test for intermediate model filtering
    - **Property 1: Intermediate Model Filtering**
    - **Validates: Requirements 1.6, 6.1, 6.2**

- [x] 3. Implement image search tool
  - [x] 3.1 Create ImageSearchService in `api/src/services/imageSearch.ts`
    - Implement search() method calling external API
    - Handle API errors gracefully
    - Implement result limiting
    - _Requirements: 4.2, 4.6, 4.7_
  
  - [x] 3.2 Create imageSearch agent tool in `api/src/agent/tools/imageSearch.ts`
    - Define tool schema with query and maxResults inputs
    - Implement handler calling ImageSearchService
    - Return results with url, title, source
    - _Requirements: 4.1, 4.3_
  
  - [x] 3.3 Write property test for image search result schema
    - **Property 10: Image Search Result Schema**
    - **Validates: Requirements 4.3**
  
  - [x] 3.4 Write property test for image search result limiting
    - **Property 11: Image Search Result Limiting**
    - **Validates: Requirements 4.7**

- [x] 4. Checkpoint - Backend streaming and tools
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Extend streaming event emitter
  - [x] 5.1 Add emitIntermediateModel(), emitPreviewImage(), emitProgress() methods to StreamingEventEmitter
    - Emit events through EventFilter before SSEWriter
    - Maintain event ordering
    - _Requirements: 1.1, 2.1, 3.5, 5.2_
  
  - [x] 5.2 Write property test for event ordering preservation
    - **Property 9: Event Ordering Preservation**
    - **Validates: Requirements 3.5**

- [x] 6. Integrate event filter into streaming endpoint
  - [x] 6.1 Update `/api/generate/stream` endpoint to use EventFilter
    - Instantiate EventFilter with default config
    - Filter events before writing to SSE
    - _Requirements: 6.4, 6.5_
  
  - [x] 6.2 Update agent execution to emit intermediate model events
    - Emit intermediate_model when iteration passes validation and renders
    - Emit progress events at phase transitions
    - _Requirements: 1.1, 1.6, 5.1_

- [x] 7. Implement ProgressIndicator component
  - [x] 7.1 Create ProgressIndicator component in `frontend/src/components/ProgressIndicator.tsx`
    - Display current iteration / max iterations
    - Show phase indicator (validating/rendering/evaluating)
    - Display visual score when available
    - Support visible prop for show/hide
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  
  - [x] 7.2 Write property test for progress indicator state display
    - **Property 3: Progress Indicator State Display**
    - **Validates: Requirements 1.3, 5.1, 5.2, 5.3, 5.4**

- [x] 8. Extend PreviewPane component
  - [x] 8.1 Update PreviewPane in `frontend/src/components/PreviewPane.tsx`
    - Accept intermediateModel prop with images, iteration, visualScore
    - Integrate ProgressIndicator overlay
    - Update display when new intermediate model received
    - Retain previous model on failed iterations
    - _Requirements: 1.1, 1.2, 1.4, 1.5_
  
  - [x] 8.2 Write property test for preview pane showing latest model
    - **Property 2: Preview Pane Shows Latest Model**
    - **Validates: Requirements 1.1, 1.2**

- [x] 9. Checkpoint - Frontend preview pane
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Add preview image chat message type
  - [x] 10.1 Add PreviewImageMessage type to `frontend/src/types/chat.ts`
    - Define interface with content, context, iteration, timestamp
    - Update ChatMessage union type
    - _Requirements: 2.1_
  
  - [x] 10.2 Update ChatMessage component to render agent-preview-image type
    - Display image inline with reasonable size
    - Add click-to-expand functionality
    - Show timestamp
    - Show iteration context when present
    - _Requirements: 2.2, 2.4, 2.5_
  
  - [x] 10.3 Write property test for preview image metadata display
    - **Property 7: Preview Image Metadata Display**
    - **Validates: Requirements 2.4, 2.5**

- [x] 11. Extend useGenerationStream hook
  - [x] 11.1 Update useGenerationStream to handle new event types
    - Parse intermediate_model events and update intermediateModel state
    - Parse preview_image events and add to messages
    - Parse progress events and update progress state
    - _Requirements: 1.1, 2.1, 5.1_
  
  - [x] 11.2 Write property test for preview images appearing in chat
    - **Property 5: Preview Images Appear in Chat**
    - **Validates: Requirements 2.1**
  
  - [x] 11.3 Write property test for preview image chronological order
    - **Property 6: Preview Images Chronological Order**
    - **Validates: Requirements 2.3**

- [x] 12. Integrate into StudioPage
  - [x] 12.1 Update StudioPage to pass intermediate model data to PreviewPane
    - Connect useGenerationStream intermediateModel to PreviewPane
    - Connect progress state to PreviewPane
    - _Requirements: 1.1, 1.4, 5.1_

- [x] 13. Final checkpoint - Full integration
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks including property tests are required for comprehensive coverage
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties
- Unit tests validate specific examples and edge cases
- Backend tasks (1-6) can be developed independently from frontend tasks (7-12)
