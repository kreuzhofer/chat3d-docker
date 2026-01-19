# Design Document: Streaming API

## Overview

This design describes the implementation of a real-time streaming API for Chat3D. The streaming API uses Server-Sent Events (SSE) to push generation progress to the frontend, enabling users to see agent reasoning, tool calls, iteration results, and rendered images as they happen.

The implementation consists of:
- A streaming endpoint (`POST /api/generate/stream`) that returns an SSE stream
- A typed event schema for different progress updates
- An event emitter that wraps agent execution to capture and emit events
- A message injection endpoint (`POST /api/generate/message`) for user steering
- A session store managing active generation state with TTL cleanup

This builds on Milestone 3 (Iterative Generation Loop) which provides the iteration events to stream.

## Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend Client"]
        EventSource[EventSource API]
        MessagePost[Message POST]
    end
    
    subgraph API["Express API"]
        StreamEndpoint["/api/generate/stream"]
        MessageEndpoint["/api/generate/message"]
        Auth[Auth Middleware]
    end
    
    subgraph Streaming["Streaming Layer"]
        SessionStore[Session Store]
        EventEmitter[Event Emitter]
        SSEWriter[SSE Writer]
    end
    
    subgraph Agent["Agent Layer"]
        AgentExec[Agent Execution]
        IterTracker[Iteration Tracker]
        Tools[Agent Tools]
    end
    
    EventSource -->|SSE| StreamEndpoint
    MessagePost --> MessageEndpoint
    StreamEndpoint --> Auth
    MessageEndpoint --> Auth
    Auth --> SessionStore
    
    StreamEndpoint --> EventEmitter
    EventEmitter --> AgentExec
    AgentExec --> IterTracker
    AgentExec --> Tools
    
    EventEmitter -->|events| SSEWriter
    SSEWriter -->|SSE stream| EventSource
    
    MessageEndpoint --> SessionStore
    SessionStore -->|message queue| EventEmitter
```

### SSE Event Flow

```mermaid
sequenceDiagram
    participant Client
    participant StreamEndpoint as /api/generate/stream
    participant SessionStore
    participant EventEmitter
    participant Agent
    participant Tools
    
    Client->>StreamEndpoint: POST { prompt, referenceUrl? }
    StreamEndpoint->>SessionStore: createSession()
    SessionStore-->>StreamEndpoint: sessionId
    StreamEndpoint->>Client: event: session\ndata: { sessionId }
    
    StreamEndpoint->>EventEmitter: startGeneration(prompt, emitter)
    
    loop Agent Execution
        EventEmitter->>Client: event: thinking\ndata: { message }
        
        Agent->>Tools: tool call
        EventEmitter->>Client: event: tool_call\ndata: { tool, input }
        Tools-->>Agent: result
        
        alt Iteration Complete
            EventEmitter->>Client: event: iteration\ndata: { number, code, validation, visual? }
            EventEmitter->>Client: event: image\ndata: { angle, content }
        end
        
        opt User Message
            Client->>SessionStore: POST /message { sessionId, message }
            SessionStore->>EventEmitter: queueMessage(message)
            EventEmitter->>Agent: inject message
        end
    end
    
    EventEmitter->>Client: event: complete\ndata: { code, parameters }
    StreamEndpoint->>SessionStore: removeSession(sessionId)
```

### Message Injection Flow

```mermaid
sequenceDiagram
    participant Client
    participant MessageEndpoint as /api/generate/message
    participant SessionStore
    participant EventEmitter
    participant Agent
    
    Client->>MessageEndpoint: POST { sessionId, message }
    MessageEndpoint->>SessionStore: getSession(sessionId)
    
    alt Session exists and active
        SessionStore-->>MessageEndpoint: session
        MessageEndpoint->>SessionStore: queueMessage(sessionId, message)
        SessionStore->>EventEmitter: notify(message)
        MessageEndpoint-->>Client: 200 { queued: true }
        
        Note over EventEmitter,Agent: Before next reasoning step
        EventEmitter->>Agent: inject message as context
    else Session not found
        SessionStore-->>MessageEndpoint: null
        MessageEndpoint-->>Client: 404 { error: "Session not found" }
    else Session completed
        SessionStore-->>MessageEndpoint: session (completed)
        MessageEndpoint-->>Client: 409 { error: "Generation completed" }
    end
```

## Components and Interfaces

### 1. Stream Event Types (`api/src/streaming/types.ts`)

```typescript
// Base event structure
interface BaseStreamEvent {
  timestamp: number;
}

// Session started event (first event sent)
interface SessionEvent extends BaseStreamEvent {
  type: 'session';
  sessionId: string;
}

// Agent is reasoning
interface ThinkingEvent extends BaseStreamEvent {
  type: 'thinking';
  message: string;
}

// Agent called a tool
interface ToolCallEvent extends BaseStreamEvent {
  type: 'tool_call';
  tool: string;
  input: Record<string, unknown>;
}

// Iteration completed
interface IterationEvent extends BaseStreamEvent {
  type: 'iteration';
  number: number;
  code: string;
  validation: {
    success: boolean;
    error?: string;
  };
  visual?: {
    score: number;
    issues: string[];
    suggestions: string[];
    looksCorrect: boolean;
  };
}

// Rendered image available
interface ImageEvent extends BaseStreamEvent {
  type: 'image';
  angle: string;  // 'front', 'side', 'top', 'iso'
  content: string;  // base64 PNG
}

// Generation completed successfully
interface CompleteEvent extends BaseStreamEvent {
  type: 'complete';
  code: string;
  parameters: Parameter[];
  totalIterations: number;
  finalScore?: number;
}

// Generation failed
interface ErrorEvent extends BaseStreamEvent {
  type: 'error';
  message: string;
  code?: string;  // error code for client handling
}

// Union type for all events
type StreamEvent = 
  | SessionEvent
  | ThinkingEvent
  | ToolCallEvent
  | IterationEvent
  | ImageEvent
  | CompleteEvent
  | ErrorEvent;
```

### 2. SSE Writer (`api/src/streaming/sseWriter.ts`)

Handles formatting and writing SSE events to the response.

```typescript
import { Response } from 'express';
import { StreamEvent } from './types';

class SSEWriter {
  private res: Response;
  private closed: boolean = false;
  
  constructor(res: Response);
  
  // Initialize SSE headers
  initialize(): void;
  
  // Write a typed event
  write(event: StreamEvent): void;
  
  // Write a heartbeat comment
  heartbeat(): void;
  
  // Close the connection
  close(): void;
  
  // Check if connection is still open
  isOpen(): boolean;
}
```

### 3. Generation Session (`api/src/streaming/session.ts`)

Represents an active generation session.

```typescript
interface GenerationSession {
  id: string;
  createdAt: Date;
  status: 'active' | 'completed' | 'error' | 'abandoned';
  prompt: string;
  referenceUrl?: string;
  currentIteration: number;
  messageQueue: string[];
  sseWriter: SSEWriter;
  eventEmitter: StreamingEventEmitter;
  lastActivity: Date;
}

interface SessionState {
  id: string;
  status: GenerationSession['status'];
  currentIteration: number;
  pendingMessages: number;
}
```

### 4. Session Store (`api/src/streaming/sessionStore.ts`)

In-memory store for active generation sessions.

```typescript
class SessionStore {
  private sessions: Map<string, GenerationSession>;
  private cleanupInterval: NodeJS.Timeout;
  private ttlMs: number;  // default 10 minutes
  
  constructor(ttlMs?: number);
  
  // Create a new session
  create(prompt: string, referenceUrl: string | undefined, sseWriter: SSEWriter): GenerationSession;
  
  // Get session by ID
  get(sessionId: string): GenerationSession | undefined;
  
  // Queue a message for injection
  queueMessage(sessionId: string, message: string): boolean;
  
  // Get and clear pending messages
  consumeMessages(sessionId: string): string[];
  
  // Update session status
  updateStatus(sessionId: string, status: GenerationSession['status']): void;
  
  // Update last activity timestamp
  touch(sessionId: string): void;
  
  // Remove session
  remove(sessionId: string): void;
  
  // Get session state (for reconnection)
  getState(sessionId: string): SessionState | undefined;
  
  // Cleanup expired sessions
  private cleanup(): void;
  
  // Stop cleanup interval
  destroy(): void;
}
```

### 5. Streaming Event Emitter (`api/src/streaming/eventEmitter.ts`)

Wraps agent execution to capture and emit events.

```typescript
import { EventEmitter } from 'events';
import { StreamEvent } from './types';

class StreamingEventEmitter extends EventEmitter {
  private sessionId: string;
  private sseWriter: SSEWriter;
  private messageQueue: () => string[];
  
  constructor(
    sessionId: string, 
    sseWriter: SSEWriter,
    messageQueue: () => string[]
  );
  
  // Emit a thinking event
  emitThinking(message: string): void;
  
  // Emit a tool call event
  emitToolCall(tool: string, input: Record<string, unknown>): void;
  
  // Emit an iteration event
  emitIteration(data: Omit<IterationEvent, 'type' | 'timestamp'>): void;
  
  // Emit an image event
  emitImage(angle: string, content: string): void;
  
  // Emit completion
  emitComplete(code: string, parameters: Parameter[], totalIterations: number, finalScore?: number): void;
  
  // Emit error
  emitError(message: string, code?: string): void;
  
  // Get pending user messages (called by agent)
  getPendingMessages(): string[];
  
  // Check if client is still connected
  isClientConnected(): boolean;
}
```

### 6. Streaming Generate Endpoint (`api/src/routes/generate.ts`)

Extended generate router with streaming endpoint.

```typescript
// POST /api/generate/stream
router.post('/stream', async (req: Request, res: Response) => {
  // Validate input
  const { prompt, referenceUrl } = streamGenerateSchema.parse(req.body);
  
  // Initialize SSE
  const sseWriter = new SSEWriter(res);
  sseWriter.initialize();
  
  // Create session
  const session = sessionStore.create(prompt, referenceUrl, sseWriter);
  
  // Send session event
  sseWriter.write({ type: 'session', sessionId: session.id, timestamp: Date.now() });
  
  // Start heartbeat
  const heartbeatInterval = setInterval(() => {
    if (sseWriter.isOpen()) {
      sseWriter.heartbeat();
    } else {
      clearInterval(heartbeatInterval);
    }
  }, 30000);
  
  // Handle client disconnect
  req.on('close', () => {
    clearInterval(heartbeatInterval);
    sessionStore.updateStatus(session.id, 'abandoned');
  });
  
  try {
    // Run generation with streaming
    const result = await generateWithAgentStreaming(
      prompt,
      referenceUrl,
      session.eventEmitter
    );
    
    // Emit complete event
    session.eventEmitter.emitComplete(
      result.code,
      result.parameters,
      result.totalIterations,
      result.visualScore
    );
    
    sessionStore.updateStatus(session.id, 'completed');
  } catch (error) {
    session.eventEmitter.emitError(error.message);
    sessionStore.updateStatus(session.id, 'error');
  } finally {
    clearInterval(heartbeatInterval);
    sseWriter.close();
    // Keep session briefly for potential reconnection
    setTimeout(() => sessionStore.remove(session.id), 60000);
  }
});
```

### 7. Message Injection Endpoint (`api/src/routes/generate.ts`)

```typescript
const messageSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1).max(1000)
});

// POST /api/generate/message
router.post('/message', async (req: Request, res: Response) => {
  const { sessionId, message } = messageSchema.parse(req.body);
  
  const session = sessionStore.get(sessionId);
  
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  
  if (session.status === 'completed') {
    return res.status(409).json({ error: 'Generation already completed' });
  }
  
  if (session.status === 'error') {
    return res.status(409).json({ error: 'Generation failed' });
  }
  
  const queued = sessionStore.queueMessage(sessionId, message);
  
  res.json({ queued, pendingMessages: session.messageQueue.length });
});
```

### 8. Agent Streaming Integration (`api/src/agent/index.ts`)

Modified agent function to support event emission.

```typescript
export async function generateWithAgentStreaming(
  prompt: string,
  referenceUrl: string | undefined,
  emitter: StreamingEventEmitter
): Promise<GenerateResult> {
  // Wrap agent to capture events
  const wrappedAgent = wrapAgentWithEmitter(codeGenAgent, emitter);
  
  // ... existing generation logic with emitter callbacks
}

function wrapAgentWithEmitter(
  agent: Agent,
  emitter: StreamingEventEmitter
): Agent {
  // Intercept tool calls
  // Intercept reasoning steps
  // Inject user messages before reasoning
}
```

## Data Models

### Stream Event (SSE Format)

```
event: {eventType}
data: {jsonPayload}

```

Example events:

```
event: session
data: {"type":"session","sessionId":"abc-123","timestamp":1699000000000}

event: thinking
data: {"type":"thinking","message":"Analyzing the prompt...","timestamp":1699000001000}

event: tool_call
data: {"type":"tool_call","tool":"search_docs","input":{"query":"cylinder"},"timestamp":1699000002000}

event: iteration
data: {"type":"iteration","number":1,"code":"from build123d...","validation":{"success":true},"visual":{"score":6,"issues":["proportions off"],"suggestions":["increase height"],"looksCorrect":false},"timestamp":1699000010000}

event: image
data: {"type":"image","angle":"front","content":"iVBORw0KGgo...","timestamp":1699000011000}

event: complete
data: {"type":"complete","code":"from build123d...","parameters":[{"name":"height","type":"number","default":10}],"totalIterations":3,"finalScore":8,"timestamp":1699000030000}

event: error
data: {"type":"error","message":"Generation timeout","code":"TIMEOUT","timestamp":1699000300000}
```

### Generation Session Schema

```typescript
interface GenerationSession {
  id: string;                    // UUID v4
  createdAt: Date;               // Session creation time
  status: SessionStatus;         // Current status
  prompt: string;                // Original user prompt
  referenceUrl?: string;         // Optional reference URL
  currentIteration: number;      // Current iteration number (0-indexed)
  messageQueue: string[];        // Pending user messages
  sseWriter: SSEWriter;          // SSE response writer
  eventEmitter: StreamingEventEmitter;  // Event emitter instance
  lastActivity: Date;            // Last activity timestamp for TTL
}

type SessionStatus = 'active' | 'completed' | 'error' | 'abandoned';
```

### Message Injection Request/Response

```typescript
// Request
interface MessageRequest {
  sessionId: string;  // UUID of active session
  message: string;    // User message (1-1000 chars)
}

// Response (success)
interface MessageResponse {
  queued: boolean;       // Whether message was queued
  pendingMessages: number;  // Number of messages in queue
}

// Response (error)
interface MessageErrorResponse {
  error: string;  // Error description
}
```

### Session State (for reconnection)

```typescript
interface SessionState {
  id: string;
  status: SessionStatus;
  currentIteration: number;
  pendingMessages: number;
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, the following properties can be verified through testing:

### Property 1: Session Creation on Connection

*For any* client connection to the streaming endpoint with valid authentication, the system SHALL create a GenerationSession and emit a `session` event containing a valid UUID as the first event.

**Validates: Requirements 1.2**

### Property 2: Event Structure Validation

*For any* StreamEvent emitted by the system, the event SHALL contain all required fields for its type: `thinking` events contain `message` (string), `tool_call` events contain `tool` (string) and `input` (object), `iteration` events contain `number`, `code`, and `validation`, `image` events contain `angle` and `content`, `complete` events contain `code` and `parameters`, `error` events contain `message`.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

### Property 3: SSE Wire Format

*For any* event written by SSEWriter, the output SHALL be valid SSE format with `event:` line followed by `data:` line containing valid JSON, followed by a blank line.

**Validates: Requirements 2.7**

### Property 4: Terminal Event on Success

*For any* generation that completes successfully, the system SHALL emit exactly one `complete` event as the final event before closing the connection.

**Validates: Requirements 1.4**

### Property 5: Terminal Event on Error

*For any* generation that fails with an error, the system SHALL emit exactly one `error` event as the final event before closing the connection.

**Validates: Requirements 1.5**

### Property 6: Event Ordering Preservation

*For any* sequence of events emitted by the EventEmitter, the events SHALL arrive at the client in the same order they were emitted.

**Validates: Requirements 3.6**

### Property 7: Message Injection Session Validation

*For any* message injection request, the system SHALL return: 404 if the session ID does not exist, 409 if the session status is 'completed' or 'error', and 200 with the message queued if the session is 'active'.

**Validates: Requirements 4.2, 4.3, 4.5, 4.6**

### Property 8: Session Lifecycle Management

*For any* generation lifecycle, the SessionStore SHALL: create a session with all required fields (id, createdAt, status, prompt, messageQueue, sseWriter, eventEmitter, lastActivity) when streaming begins, and remove the session when generation completes (success or error).

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 9: Session TTL Expiration

*For any* session in the SessionStore that has not had activity for longer than the configured TTL, the cleanup process SHALL remove that session.

**Validates: Requirements 5.4**

### Property 10: Disconnect Detection

*For any* client that disconnects mid-generation, the SSEWriter SHALL detect the disconnection and subsequent write attempts SHALL not throw errors (fail silently or return false).

**Validates: Requirements 6.1**

### Property 11: Reconnection State Retrieval

*For any* reconnection attempt with a valid session ID that has not been removed, the system SHALL return the current session state including status and current iteration.

**Validates: Requirements 6.4**

## Error Handling

### Error Categories

| Error Type | Handling | Response |
|------------|----------|----------|
| Invalid authentication | Reject before streaming | 401 Unauthorized |
| Invalid input (prompt) | Reject before streaming | 400 Bad Request with Zod errors |
| Session not found | Return error response | 404 Not Found |
| Session completed | Return conflict response | 409 Conflict |
| Agent error during generation | Emit error event, close stream | `error` event with message |
| Generation timeout (5 min) | Emit error event, close stream | `error` event with code `TIMEOUT` |
| Client disconnect | Mark session abandoned, continue generation | No response (client gone) |
| SSE write failure | Log error, stop emitting | Silent failure |

### Error Flow

```mermaid
flowchart TD
    Start[Request received] --> Auth{Authenticated?}
    Auth -->|No| Reject401[401 Unauthorized]
    Auth -->|Yes| Validate{Valid input?}
    Validate -->|No| Reject400[400 Bad Request]
    Validate -->|Yes| CreateSession[Create Session]
    
    CreateSession --> StartGen[Start Generation]
    StartGen --> GenLoop{Generation Loop}
    
    GenLoop -->|Success| EmitComplete[Emit complete event]
    GenLoop -->|Error| EmitError[Emit error event]
    GenLoop -->|Timeout| EmitTimeout[Emit timeout error]
    GenLoop -->|Client disconnect| MarkAbandoned[Mark session abandoned]
    
    EmitComplete --> CloseStream[Close SSE stream]
    EmitError --> CloseStream
    EmitTimeout --> CloseStream
    MarkAbandoned --> ContinueGen[Continue generation silently]
    
    CloseStream --> CleanupSession[Schedule session cleanup]
```

### Timeout Configuration

```typescript
const HEARTBEAT_INTERVAL_MS = 30000;      // 30 seconds between heartbeats
const GENERATION_TIMEOUT_MS = 300000;     // 5 minutes max generation time
const SESSION_TTL_MS = 600000;            // 10 minutes session TTL
const SESSION_CLEANUP_INTERVAL_MS = 60000; // 1 minute cleanup interval
const POST_COMPLETION_KEEP_MS = 60000;    // 1 minute keep after completion
```

### Graceful Degradation

- If SSE write fails (client disconnected), generation continues but events are not emitted
- If message injection fails, the generation continues without the user's input
- If heartbeat fails, the connection is considered dead and marked for cleanup
- Best-effort delivery: events may be lost if client disconnects, but generation result is preserved

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify event structure invariants and session state management

### Property-Based Testing Configuration

- **Library**: fast-check (compatible with Jest)
- **Iterations**: 3-5 per property test (per workspace guidelines for tests with I/O)
- **Tag format**: `Feature: streaming-api, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **SSEWriter Tests** (`api/src/streaming/__tests__/sseWriter.test.ts`)
   - Sets correct SSE headers on initialize
   - Formats events correctly with event: and data: lines
   - Writes heartbeat comments
   - Detects closed connections
   - Handles write errors gracefully

2. **SessionStore Tests** (`api/src/streaming/__tests__/sessionStore.test.ts`)
   - Creates sessions with all required fields
   - Retrieves sessions by ID
   - Queues messages for active sessions
   - Consumes and clears message queue
   - Updates session status
   - Removes sessions on completion
   - Expires sessions after TTL
   - Returns undefined for non-existent sessions

3. **StreamingEventEmitter Tests** (`api/src/streaming/__tests__/eventEmitter.test.ts`)
   - Emits thinking events with message
   - Emits tool_call events with tool and input
   - Emits iteration events with all fields
   - Emits image events with angle and content
   - Emits complete events with code and parameters
   - Emits error events with message
   - Returns pending messages from queue
   - Checks client connection status

4. **Streaming Endpoint Tests** (`api/src/routes/__tests__/generate.stream.test.ts`)
   - Returns 401 without authentication
   - Returns 400 for invalid input
   - Returns SSE headers on valid request
   - Sends session event as first event
   - Sends complete event on success
   - Sends error event on failure
   - Handles client disconnect

5. **Message Endpoint Tests** (`api/src/routes/__tests__/generate.message.test.ts`)
   - Returns 404 for invalid session ID
   - Returns 409 for completed session
   - Returns 200 and queues message for active session
   - Validates message length

#### Property Tests

1. **Event Structure Property** (`api/src/streaming/__tests__/eventEmitter.property.test.ts`)
   - Generate random event data
   - Verify all emitted events have required fields
   - `{ numRuns: 5 }`

2. **SSE Format Property** (`api/src/streaming/__tests__/sseWriter.property.test.ts`)
   - Generate random StreamEvents
   - Verify output matches SSE format regex
   - `{ numRuns: 5 }`

3. **Session Lifecycle Property** (`api/src/streaming/__tests__/sessionStore.property.test.ts`)
   - Generate random session operations (create, update, remove)
   - Verify invariants hold (created sessions exist, removed sessions don't)
   - `{ numRuns: 5 }`

4. **Message Injection Validation Property** (`api/src/streaming/__tests__/sessionStore.property.test.ts`)
   - Generate random session states and message requests
   - Verify correct response codes based on session state
   - `{ numRuns: 5 }`

### Mocking Strategy

- Mock agent execution for endpoint tests
- Mock SSEWriter for EventEmitter tests
- Use real SessionStore (pure in-memory, no I/O)
- Mock Response object for SSEWriter tests

### Test Data Generators

```typescript
// Generate random stream events
const streamEventArbitrary = fc.oneof(
  fc.record({
    type: fc.constant('thinking'),
    message: fc.string({ minLength: 1 }),
    timestamp: fc.integer({ min: 0 })
  }),
  fc.record({
    type: fc.constant('tool_call'),
    tool: fc.string({ minLength: 1 }),
    input: fc.dictionary(fc.string(), fc.jsonValue()),
    timestamp: fc.integer({ min: 0 })
  }),
  fc.record({
    type: fc.constant('iteration'),
    number: fc.integer({ min: 1, max: 10 }),
    code: fc.string({ minLength: 10 }),
    validation: fc.record({
      success: fc.boolean(),
      error: fc.option(fc.string())
    }),
    visual: fc.option(fc.record({
      score: fc.integer({ min: 1, max: 10 }),
      issues: fc.array(fc.string(), { maxLength: 3 }),
      suggestions: fc.array(fc.string(), { maxLength: 3 }),
      looksCorrect: fc.boolean()
    })),
    timestamp: fc.integer({ min: 0 })
  }),
  fc.record({
    type: fc.constant('complete'),
    code: fc.string({ minLength: 10 }),
    parameters: fc.array(fc.record({
      name: fc.string({ minLength: 1 }),
      type: fc.constantFrom('number', 'string', 'boolean'),
      default: fc.jsonValue()
    })),
    totalIterations: fc.integer({ min: 1, max: 10 }),
    finalScore: fc.option(fc.integer({ min: 1, max: 10 })),
    timestamp: fc.integer({ min: 0 })
  }),
  fc.record({
    type: fc.constant('error'),
    message: fc.string({ minLength: 1 }),
    code: fc.option(fc.string()),
    timestamp: fc.integer({ min: 0 })
  })
);

// Generate session states for message injection tests
const sessionStateArbitrary = fc.record({
  exists: fc.boolean(),
  status: fc.constantFrom('active', 'completed', 'error', 'abandoned')
});
```
