# Implementation Plan: Streaming API

## Overview

This plan implements real-time streaming of agent generation progress using Server-Sent Events (SSE). The implementation builds on the existing generate endpoint and integrates with the iterative generation loop from Milestone 3.

## Tasks

- [ ] 1. Create streaming infrastructure
  - [ ] 1.1 Create stream event types (`api/src/streaming/types.ts`)
    - Define StreamEvent union type with all event variants
    - Define SessionStatus type
    - Define GenerationSession interface
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [ ] 1.2 Implement SSEWriter class (`api/src/streaming/sseWriter.ts`)
    - Initialize SSE headers on response
    - Write typed events in SSE format
    - Send heartbeat comments
    - Detect closed connections
    - _Requirements: 1.6, 2.7_

  - [ ] 1.3 Write property test for SSE format
    - **Property 3: SSE Wire Format**
    - **Validates: Requirements 2.7**

- [ ] 2. Implement session management
  - [ ] 2.1 Implement SessionStore class (`api/src/streaming/sessionStore.ts`)
    - Create sessions with UUID and required fields
    - Get/update/remove sessions
    - Queue and consume messages
    - Periodic TTL-based cleanup
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ] 2.2 Write property test for session lifecycle
    - **Property 8: Session Lifecycle Management**
    - **Validates: Requirements 5.1, 5.2, 5.3**

  - [ ] 2.3 Write property test for session TTL expiration
    - **Property 9: Session TTL Expiration**
    - **Validates: Requirements 5.4**

- [ ] 3. Implement event emitter
  - [ ] 3.1 Implement StreamingEventEmitter class (`api/src/streaming/eventEmitter.ts`)
    - Emit typed events (thinking, tool_call, iteration, image, complete, error)
    - Get pending user messages
    - Check client connection status
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6_

  - [ ] 3.2 Write property test for event structure
    - **Property 2: Event Structure Validation**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

- [ ] 4. Checkpoint - Ensure streaming infrastructure tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Create streaming endpoints
  - [ ] 5.1 Add streaming generate endpoint (`api/src/routes/generate.ts`)
    - POST /api/generate/stream with SSE response
    - Create session and emit session event
    - Start heartbeat interval
    - Handle client disconnect
    - Wire to agent execution with emitter
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [ ] 5.2 Add message injection endpoint (`api/src/routes/generate.ts`)
    - POST /api/generate/message
    - Validate session ID exists and is active
    - Queue message for agent
    - Return appropriate status codes (404, 409, 200)
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6_

  - [ ] 5.3 Write unit tests for streaming endpoint
    - Test authentication, input validation, SSE headers
    - Test session event as first event
    - Test complete/error events
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [ ] 5.4 Write property test for message injection validation
    - **Property 7: Message Injection Session Validation**
    - **Validates: Requirements 4.2, 4.3, 4.5, 4.6**

- [ ] 6. Integrate with agent execution
  - [ ] 6.1 Create agent wrapper for event emission (`api/src/agent/streamingWrapper.ts`)
    - Wrap agent to capture reasoning steps
    - Intercept tool calls and emit events
    - Inject user messages before reasoning
    - _Requirements: 3.1, 3.2, 4.4_

  - [ ] 6.2 Add generateWithAgentStreaming function (`api/src/agent/index.ts`)
    - Accept StreamingEventEmitter parameter
    - Emit iteration events from IterationTracker
    - Emit image events when renders complete
    - _Requirements: 3.3, 3.4_

  - [ ] 6.3 Write integration tests for streaming generation
    - Test events emitted in correct order
    - Test message injection reaches agent
    - _Requirements: 3.6, 4.4_

- [ ] 7. Add connection handling
  - [ ] 7.1 Implement heartbeat and timeout logic
    - Send heartbeat every 30 seconds
    - Timeout generation after 5 minutes
    - _Requirements: 6.2, 6.3_

  - [ ] 7.2 Implement disconnect detection
    - Detect client disconnect via request close event
    - Mark session as abandoned
    - Stop emitting events to disconnected client
    - _Requirements: 6.1, 5.5_

  - [ ] 7.3 Implement reconnection support
    - GET /api/generate/session/:id for state retrieval
    - Return current iteration and status
    - _Requirements: 6.4_

  - [ ] 7.4 Write unit tests for connection handling
    - Test heartbeat emission
    - Test timeout behavior
    - Test disconnect detection
    - Test reconnection state retrieval
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [ ] 8. Create barrel export
  - [ ] 8.1 Create streaming module index (`api/src/streaming/index.ts`)
    - Export all streaming types and classes
    - _Requirements: N/A (code organization)_

- [ ] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks are required for comprehensive coverage
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests use fast-check with `{ numRuns: 3-5 }` per workspace guidelines
- This implementation depends on Milestone 3 (Iterative Generation Loop) for iteration events
