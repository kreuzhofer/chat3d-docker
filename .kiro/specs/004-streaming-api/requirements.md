# Requirements Document

## Introduction

This document defines the requirements for implementing a streaming API for Chat3D. The streaming API enables real-time communication of agent progress to the frontend, allowing users to see what's happening during model generation and to inject messages mid-generation to steer the AI.

This feature is essential for user experience—without streaming, users would wait blindly during the multi-iteration generation process. With streaming, they can see each step, view intermediate renders, and provide guidance when needed.

## Glossary

- **SSE**: Server-Sent Events, a standard for server-to-client streaming over HTTP
- **Stream_Event**: A typed event sent from server to client during generation
- **Generation_Session**: A server-side state object tracking an active generation, identified by Session_ID
- **Session_ID**: A unique identifier correlating streaming events with a specific generation
- **Session_Store**: An in-memory store managing active Generation_Sessions with TTL-based cleanup
- **User_Message**: A message injected by the user during active generation to steer the agent
- **Event_Emitter**: A component that captures agent activity and emits corresponding Stream_Events

## Requirements

### Requirement 1: Streaming Generate Endpoint

**User Story:** As a frontend client, I want to receive real-time updates during model generation, so that I can show users what's happening.

#### Acceptance Criteria

1. THE System SHALL expose a `POST /api/generate/stream` endpoint that returns an SSE stream
2. WHEN a client connects to the streaming endpoint, THE System SHALL create a Generation_Session and return the Session_ID in the first event
3. THE System SHALL authenticate requests using the same authentication middleware as existing endpoints
4. WHEN the generation completes, THE System SHALL send a `complete` event and close the SSE connection
5. IF an error occurs during generation, THEN THE System SHALL send an `error` event and close the connection
6. THE System SHALL set appropriate SSE headers (`Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`)

### Requirement 2: Stream Event Schema

**User Story:** As a frontend developer, I want well-defined event types, so that I can handle each type of update appropriately.

#### Acceptance Criteria

1. THE System SHALL emit `thinking` events containing a message string when the agent is reasoning
2. THE System SHALL emit `tool_call` events containing the tool name and input object when the agent calls a tool
3. THE System SHALL emit `iteration` events containing iteration number, code, validation result, and optional visual evaluation when an iteration completes
4. THE System SHALL emit `image` events containing the angle identifier and base64 image content when renders are available
5. THE System SHALL emit `complete` events containing the final code and extracted parameters when generation succeeds
6. THE System SHALL emit `error` events containing an error message when generation fails
7. WHEN emitting events, THE System SHALL format them as valid SSE with `event:` and `data:` fields

### Requirement 3: Agent Event Emission

**User Story:** As a developer, I want the agent execution to emit events at each step, so that they can be streamed to clients.

#### Acceptance Criteria

1. THE Event_Emitter SHALL capture agent reasoning/thinking steps and emit `thinking` events
2. THE Event_Emitter SHALL capture tool invocations and emit `tool_call` events with tool name and input
3. THE Event_Emitter SHALL capture iteration completions from the Iteration_Tracker and emit `iteration` events
4. THE Event_Emitter SHALL capture rendered images and emit `image` events with base64 content
5. THE Event_Emitter SHALL be injectable into the agent execution context without modifying core agent logic
6. WHEN multiple events occur rapidly, THE Event_Emitter SHALL emit them in the order they occurred

### Requirement 4: User Message Injection

**User Story:** As a user, I want to send messages during generation, so that I can steer the AI if it's going in the wrong direction.

#### Acceptance Criteria

1. THE System SHALL expose a `POST /api/generate/message` endpoint for injecting messages
2. WHEN a message is posted, THE System SHALL validate that the Session_ID corresponds to an active generation
3. WHEN a valid message is received, THE System SHALL queue it for the agent to receive as additional context
4. THE Agent SHALL receive injected messages before its next reasoning step
5. IF the Session_ID is invalid or expired, THEN THE System SHALL return a 404 error
6. IF the generation has already completed, THEN THE System SHALL return a 409 conflict error

### Requirement 5: Session Management

**User Story:** As a system operator, I want generation sessions to be managed properly, so that server resources are not leaked.

#### Acceptance Criteria

1. THE Session_Store SHALL create a new Generation_Session when streaming begins
2. THE Session_Store SHALL store the session state including: Session_ID, start time, current iteration, message queue, and event emitter reference
3. THE Session_Store SHALL remove sessions when generation completes (success or error)
4. THE Session_Store SHALL automatically expire abandoned sessions after a configurable TTL (default 10 minutes)
5. WHEN a client disconnects mid-generation, THE System SHALL continue generation but mark the session for cleanup
6. THE Session_Store SHALL use an in-memory Map with periodic cleanup (no external dependencies like Redis)

### Requirement 6: Connection Handling

**User Story:** As a frontend developer, I want the streaming connection to handle edge cases gracefully, so that the UI doesn't break.

#### Acceptance Criteria

1. WHEN the client disconnects, THE System SHALL detect the disconnection and stop emitting events to that client
2. THE System SHALL send periodic heartbeat comments (`:heartbeat`) to keep the connection alive
3. IF the generation takes longer than 5 minutes, THEN THE System SHALL send a timeout error and close the connection
4. WHEN reconnection is attempted with a Session_ID, THE System SHALL return the current state and resume streaming
5. THE System SHALL handle backpressure by buffering events if the client is slow to consume

