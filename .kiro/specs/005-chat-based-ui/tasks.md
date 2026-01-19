# Implementation Plan: Chat-Based UI

## Overview

This plan implements a chat-based UI for Chat3D that replaces the simple prompt textbox with a conversational interface showing real-time agent progress. The implementation builds on the Streaming API (Milestone 4) and follows a component-first approach, building from atomic components up to the integrated page.

## Tasks

- [ ] 1. Set up chat types and utilities
  - [ ] 1.1 Create chat message types (`web/src/types/chat.ts`)
    - Define ChatMessage union type with all message variants
    - Define StreamStatus type
    - Define serialization types for localStorage
    - _Requirements: 1.1-1.7, 3.2_
  
  - [ ] 1.2 Create event parser utility (`web/src/utils/eventParser.ts`)
    - Implement parseStreamEvent function to convert SSE events to ChatMessages
    - Implement createUserMessage helper
    - Implement generateMessageId helper
    - _Requirements: 3.2_
  
  - [ ] 1.3 Write property test for event parsing
    - **Property 3: Event Parsing Produces Correctly Typed Messages**
    - **Validates: Requirements 3.2**

- [ ] 2. Implement ChatMessage component
  - [ ] 2.1 Create ChatMessage component (`web/src/components/ChatMessage.tsx`)
    - Implement rendering for user messages (right-aligned)
    - Implement rendering for agent-thinking messages (left-aligned)
    - Implement rendering for agent-tool messages
    - Implement rendering for agent-iteration messages with progress display
    - Implement rendering for agent-image messages with inline image
    - Implement rendering for agent-complete messages
    - Implement rendering for agent-error messages
    - Add timestamp display for all message types
    - _Requirements: 1.1-1.7_
  
  - [ ] 2.2 Create CodeBlock component (`web/src/components/CodeBlock.tsx`)
    - Implement syntax highlighting using prism-react-renderer
    - Add copy button with feedback
    - Support collapsible for long code blocks
    - _Requirements: 1.4_
  
  - [ ] 2.3 Write property test for ChatMessage rendering
    - **Property 1: ChatMessage Renders Correct Elements for Message Type**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**

- [ ] 3. Checkpoint - Verify message components
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Implement ChatPanel component
  - [ ] 4.1 Create ChatPanel component (`web/src/components/ChatPanel.tsx`)
    - Implement scrollable message list container
    - Implement auto-scroll on new messages
    - Implement input field at bottom
    - Implement action button (Generate/Send based on status)
    - Implement New Chat button in header
    - Add reference URL input (collapsible)
    - _Requirements: 2.1-2.7, 5.1, 5.5_
  
  - [ ] 4.2 Write property test for ChatPanel UI state
    - **Property 2: ChatPanel UI State Reflects Connection Status**
    - **Validates: Requirements 2.6, 2.7, 5.1**
  
  - [ ] 4.3 Write property test for auto-scroll
    - **Property 4: Auto-Scroll on New Messages**
    - **Validates: Requirements 2.2**

- [ ] 5. Implement useGenerationStream hook
  - [ ] 5.1 Extend API client for streaming (`web/src/api/client.ts`)
    - Add createGenerationStream method returning EventSource
    - Add sendSteeringMessage method for message injection
    - Add stream event types to types.ts
    - _Requirements: 3.1, 3.6, 3.7, 5.2_
  
  - [ ] 5.2 Create useGenerationStream hook (`web/src/hooks/useGenerationStream.ts`)
    - Implement SSE connection management
    - Implement event parsing and message state
    - Implement status tracking (idle, connecting, streaming, complete, error)
    - Implement startGeneration function
    - Implement sendMessage function for steering
    - Implement clearMessages function
    - Implement reconnection logic on connection drop
    - Add callbacks for model and parameter updates
    - _Requirements: 3.1-3.8_
  
  - [ ] 5.3 Write unit tests for useGenerationStream hook
    - Test connection lifecycle
    - Test event parsing
    - Test error handling
    - Test reconnection
    - _Requirements: 3.1-3.8_

- [ ] 6. Implement chat persistence
  - [ ] 6.1 Create chat persistence utilities (`web/src/utils/chatPersistence.ts`)
    - Implement saveChatHistory to localStorage
    - Implement loadChatHistory from localStorage
    - Implement clearChatHistory
    - Handle serialization of Date objects
    - Handle localStorage errors gracefully
    - _Requirements: 6.1-6.5_
  
  - [ ] 6.2 Write property test for localStorage round-trip
    - **Property 5: localStorage Round-Trip Preserves Messages**
    - **Validates: Requirements 6.4**

- [ ] 7. Checkpoint - Verify hook and persistence
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Refactor StudioPage
  - [ ] 8.1 Refactor StudioPage to use ChatPanel (`web/src/pages/StudioPage.tsx`)
    - Replace prompt input box with ChatPanel component
    - Integrate useGenerationStream hook
    - Connect model updates to ModelViewer
    - Connect parameter updates to ParameterPanel
    - Maintain existing 3D viewer and parameter panel
    - Implement responsive layout for chat and viewer
    - Wire up steering message functionality
    - Wire up New Chat functionality
    - _Requirements: 4.1-4.6, 5.2-5.4, 6.2, 6.3_
  
  - [ ] 8.2 Write integration tests for StudioPage
    - Test ChatPanel integration
    - Test model updates on image events
    - Test parameter updates on complete events
    - _Requirements: 4.1-4.5_

- [ ] 9. Final checkpoint - Full integration
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks including tests are required for comprehensive coverage
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties
- Unit tests validate specific examples and edge cases
- This implementation depends on Milestone 4 (Streaming API) being complete
- Use Vitest for frontend tests with fast-check for property tests
