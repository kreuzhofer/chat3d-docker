# Design Document: Chat-Based UI

## Overview

This design describes the implementation of a chat-based user interface for Chat3D. The chat interface transforms the generation experience from a simple prompt-and-wait interaction into a collaborative conversation where users see real-time agent progress and can steer the AI mid-generation.

The implementation consists of:
- A `ChatMessage` component rendering different message types (user, thinking, image, code, iteration, complete)
- A `ChatPanel` component providing the scrollable message list and input field
- A `useGenerationStream` hook managing SSE connections and event parsing
- Refactored `StudioPage` integrating the chat panel with existing 3D viewer and parameter panel
- Steering input capability for mid-generation user guidance
- Chat history management with optional localStorage persistence

This builds on Milestone 4 (Streaming API) which provides the SSE events to display.

## Architecture

```mermaid
flowchart TB
    subgraph StudioPage["StudioPage"]
        ChatPanel[ChatPanel]
        ModelViewer[ModelViewer]
        ParameterPanel[ParameterPanel]
    end
    
    subgraph ChatPanel["ChatPanel Component"]
        MessageList[Message List]
        InputField[Input Field]
        SendButton[Send/Generate Button]
    end
    
    subgraph MessageList["Message List"]
        ChatMessage1[ChatMessage - user]
        ChatMessage2[ChatMessage - thinking]
        ChatMessage3[ChatMessage - image]
        ChatMessage4[ChatMessage - code]
        ChatMessage5[ChatMessage - complete]
    end
    
    subgraph Hooks["React Hooks"]
        useGenerationStream[useGenerationStream]
        useState[Chat State]
    end
    
    subgraph API["Backend API"]
        StreamEndpoint["/api/generate/stream"]
        MessageEndpoint["/api/generate/message"]
    end
    
    ChatPanel --> useGenerationStream
    useGenerationStream -->|SSE| StreamEndpoint
    InputField -->|steering| MessageEndpoint
    useGenerationStream -->|messages| MessageList
    useGenerationStream -->|model data| ModelViewer
    useGenerationStream -->|parameters| ParameterPanel
```

### Event Flow

```mermaid
sequenceDiagram
    participant User
    participant ChatPanel
    participant useGenerationStream
    participant SSE as SSE Endpoint
    participant MessageAPI as Message API
    
    User->>ChatPanel: Enter prompt
    ChatPanel->>useGenerationStream: startGeneration(prompt)
    useGenerationStream->>SSE: POST /api/generate/stream
    SSE-->>useGenerationStream: event: session
    useGenerationStream->>ChatPanel: status: connecting → streaming
    
    loop Generation Events
        SSE-->>useGenerationStream: event: thinking
        useGenerationStream->>ChatPanel: addMessage(agent-thinking)
        
        SSE-->>useGenerationStream: event: tool_call
        useGenerationStream->>ChatPanel: addMessage(agent-thinking)
        
        SSE-->>useGenerationStream: event: iteration
        useGenerationStream->>ChatPanel: addMessage(agent-iteration)
        
        SSE-->>useGenerationStream: event: image
        useGenerationStream->>ChatPanel: addMessage(agent-image)
        useGenerationStream->>ModelViewer: updateModel(imageData)
        
        opt User Steering
            User->>ChatPanel: Enter steering message
            ChatPanel->>useGenerationStream: sendMessage(text)
            useGenerationStream->>MessageAPI: POST /api/generate/message
            ChatPanel->>ChatPanel: addMessage(user)
        end
    end
    
    SSE-->>useGenerationStream: event: complete
    useGenerationStream->>ChatPanel: addMessage(agent-complete)
    useGenerationStream->>ParameterPanel: updateParameters(params)
    useGenerationStream->>ChatPanel: status: streaming → complete
```

### Component Hierarchy

```mermaid
flowchart TB
    StudioPage --> Header
    StudioPage --> MainContent
    
    MainContent --> LeftColumn
    MainContent --> RightColumn
    
    LeftColumn --> ChatPanel
    
    ChatPanel --> MessageList
    ChatPanel --> ChatInput
    
    MessageList --> ChatMessage
    
    ChatInput --> InputField
    ChatInput --> ActionButton
    
    RightColumn --> ModelViewer
    RightColumn --> ParameterPanel
    RightColumn --> ExportButtons
```

## Components and Interfaces

### 1. Chat Message Types (`web/src/types/chat.ts`)

```typescript
// Base message structure
interface BaseMessage {
  id: string;
  timestamp: Date;
}

// User-sent message
interface UserMessage extends BaseMessage {
  type: 'user';
  content: string;
  status?: 'sending' | 'sent' | 'error';
}

// Agent thinking/reasoning
interface ThinkingMessage extends BaseMessage {
  type: 'agent-thinking';
  content: string;
}

// Agent tool call
interface ToolCallMessage extends BaseMessage {
  type: 'agent-tool';
  tool: string;
  input: Record<string, unknown>;
}

// Iteration progress
interface IterationMessage extends BaseMessage {
  type: 'agent-iteration';
  iteration: number;
  maxIterations: number;
  score?: number;
  validation: {
    success: boolean;
    error?: string;
  };
  code: string;
}

// Rendered image
interface ImageMessage extends BaseMessage {
  type: 'agent-image';
  angle: string;
  content: string;  // base64
}

// Code block
interface CodeMessage extends BaseMessage {
  type: 'agent-code';
  code: string;
  language: string;
}

// Generation complete
interface CompleteMessage extends BaseMessage {
  type: 'agent-complete';
  code: string;
  parameters: Parameter[];
  totalIterations: number;
  finalScore?: number;
}

// Error message
interface ErrorMessage extends BaseMessage {
  type: 'agent-error';
  message: string;
  code?: string;
}

// Union type
type ChatMessage = 
  | UserMessage
  | ThinkingMessage
  | ToolCallMessage
  | IterationMessage
  | ImageMessage
  | CodeMessage
  | CompleteMessage
  | ErrorMessage;

// Connection status
type StreamStatus = 'idle' | 'connecting' | 'streaming' | 'complete' | 'error';
```

### 2. ChatMessage Component (`web/src/components/ChatMessage.tsx`)

Renders a single chat message based on its type.

```typescript
interface ChatMessageProps {
  message: ChatMessage;
  onImageClick?: (content: string) => void;
  onCodeCopy?: (code: string) => void;
}

function ChatMessage({ message, onImageClick, onCodeCopy }: ChatMessageProps): JSX.Element;
```

**Rendering by type:**
- `user`: Right-aligned bubble with blue background
- `agent-thinking`: Left-aligned bubble with gray background, italic text
- `agent-tool`: Left-aligned with tool icon and formatted input
- `agent-iteration`: Progress card showing iteration number, score, validation status
- `agent-image`: Inline image with click-to-expand
- `agent-code`: Syntax-highlighted code block with copy button
- `agent-complete`: Success card with summary
- `agent-error`: Error card with red styling

### 3. ChatPanel Component (`web/src/components/ChatPanel.tsx`)

Container for the chat interface.

```typescript
interface ChatPanelProps {
  messages: ChatMessage[];
  status: StreamStatus;
  onSendMessage: (content: string) => void;
  onStartGeneration: (prompt: string, referenceUrl?: string) => void;
  onNewChat: () => void;
  disabled?: boolean;
}

function ChatPanel({
  messages,
  status,
  onSendMessage,
  onStartGeneration,
  onNewChat,
  disabled
}: ChatPanelProps): JSX.Element;
```

**Features:**
- Scrollable message list with auto-scroll on new messages
- Input field with dynamic placeholder based on status
- Action button that changes between "Generate" and "Send"
- "New Chat" button in header
- Reference URL input (collapsible)

### 4. useGenerationStream Hook (`web/src/hooks/useGenerationStream.ts`)

Manages SSE connection and event parsing.

```typescript
interface UseGenerationStreamOptions {
  onModelUpdate?: (modelData: string) => void;
  onParametersUpdate?: (parameters: Parameter[]) => void;
}

interface UseGenerationStreamReturn {
  messages: ChatMessage[];
  status: StreamStatus;
  sessionId: string | null;
  error: string | null;
  startGeneration: (prompt: string, referenceUrl?: string) => void;
  sendMessage: (content: string) => Promise<void>;
  clearMessages: () => void;
}

function useGenerationStream(options?: UseGenerationStreamOptions): UseGenerationStreamReturn;
```

**Implementation details:**
- Uses `EventSource` API for SSE connection
- Parses events and converts to `ChatMessage` objects
- Manages reconnection on connection drop
- Stores session ID for message injection
- Calls callbacks for model/parameter updates

### 5. Event Parsing (`web/src/utils/eventParser.ts`)

Converts SSE events to chat messages.

```typescript
import { StreamEvent } from '../api/types';
import { ChatMessage } from '../types/chat';

function parseStreamEvent(event: StreamEvent): ChatMessage | null;

function createUserMessage(content: string): UserMessage;

function generateMessageId(): string;
```

**Mapping:**
- `session` → null (internal, not displayed)
- `thinking` → `ThinkingMessage`
- `tool_call` → `ToolCallMessage`
- `iteration` → `IterationMessage`
- `image` → `ImageMessage`
- `complete` → `CompleteMessage`
- `error` → `ErrorMessage`

### 6. API Client Extensions (`web/src/api/client.ts`)

Extended API client for streaming and message injection.

```typescript
class ApiClient {
  // ... existing methods
  
  // Create SSE connection for streaming generation
  createGenerationStream(
    prompt: string, 
    referenceUrl?: string
  ): EventSource;
  
  // Send steering message during generation
  async sendSteeringMessage(
    sessionId: string, 
    message: string
  ): Promise<{ queued: boolean; pendingMessages: number }>;
}
```

### 7. Syntax Highlighting (`web/src/components/CodeBlock.tsx`)

Code display with syntax highlighting.

```typescript
interface CodeBlockProps {
  code: string;
  language?: string;
  onCopy?: () => void;
  maxHeight?: string;
}

function CodeBlock({ code, language, onCopy, maxHeight }: CodeBlockProps): JSX.Element;
```

**Implementation:**
- Use `prism-react-renderer` or similar lightweight library
- Support Python syntax (build123d code)
- Copy button with feedback
- Collapsible for long code blocks

## Data Models

### Chat Message Schema

```typescript
// Stored in React state
interface ChatState {
  messages: ChatMessage[];
  sessionId: string | null;
  status: StreamStatus;
  error: string | null;
}

// localStorage schema for persistence
interface PersistedChatState {
  messages: SerializedChatMessage[];
  sessionId: string | null;
  timestamp: number;
}

// Serialized message (dates as ISO strings)
interface SerializedChatMessage {
  id: string;
  type: ChatMessage['type'];
  timestamp: string;  // ISO date string
  // ... type-specific fields
}
```

### Stream Event to Message Mapping

| SSE Event Type | Chat Message Type | Notes |
|----------------|-------------------|-------|
| `session` | (none) | Store sessionId internally |
| `thinking` | `agent-thinking` | Display reasoning text |
| `tool_call` | `agent-tool` | Show tool name and input |
| `iteration` | `agent-iteration` | Show progress card |
| `image` | `agent-image` | Display inline image |
| `complete` | `agent-complete` | Show success summary |
| `error` | `agent-error` | Show error message |

### Component Props Flow

```mermaid
flowchart LR
    subgraph State["React State"]
        messages[messages: ChatMessage[]]
        status[status: StreamStatus]
        sessionId[sessionId: string]
    end
    
    subgraph Hook["useGenerationStream"]
        startGen[startGeneration]
        sendMsg[sendMessage]
        clear[clearMessages]
    end
    
    subgraph ChatPanel["ChatPanel Props"]
        msgProp[messages]
        statusProp[status]
        onSend[onSendMessage]
        onStart[onStartGeneration]
        onNew[onNewChat]
    end
    
    messages --> msgProp
    status --> statusProp
    sendMsg --> onSend
    startGen --> onStart
    clear --> onNew
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, the following properties can be verified through testing:

### Property 1: ChatMessage Renders Correct Elements for Message Type

*For any* ChatMessage of any type, the rendered output SHALL contain the expected structural elements for that type: user messages have right-aligned styling, thinking messages have left-aligned styling with content text, image messages contain an img element with src, code messages contain syntax-highlighted code, iteration messages contain progress information, and complete messages contain summary information.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**

### Property 2: ChatPanel UI State Reflects Connection Status

*For any* StreamStatus value, the ChatPanel SHALL display the correct UI state: when status is 'idle' or 'complete', the action button shows "Generate" and input placeholder is for prompts; when status is 'streaming', the action button shows "Send" and input is enabled for steering.

**Validates: Requirements 2.6, 2.7, 5.1**

### Property 3: Event Parsing Produces Correctly Typed Messages

*For any* valid SSE StreamEvent, the parseStreamEvent function SHALL produce a ChatMessage with the correct type field and all required properties for that type populated from the event data.

**Validates: Requirements 3.2**

### Property 4: Auto-Scroll on New Messages

*For any* ChatPanel with messages, when a new message is added to the messages array, the scroll container SHALL scroll to show the new message (scrollTop equals scrollHeight minus clientHeight).

**Validates: Requirements 2.2**

### Property 5: localStorage Round-Trip Preserves Messages

*For any* array of ChatMessages, serializing to localStorage and deserializing SHALL produce an equivalent array with all message properties preserved (accounting for Date serialization as ISO strings).

**Validates: Requirements 6.4**

## Error Handling

### Error Categories

| Error Type | Handling | User Feedback |
|------------|----------|---------------|
| SSE connection failure | Set status to 'error', store error message | Display error message in chat |
| SSE connection drop | Attempt reconnection with sessionId | Show "Reconnecting..." indicator |
| Steering message send failure | Set message status to 'error' | Show error indicator on message |
| Invalid event data | Log warning, skip event | No user feedback (graceful degradation) |
| localStorage quota exceeded | Catch error, continue without persistence | No user feedback |
| localStorage parse error | Clear corrupted data, start fresh | No user feedback |

### Error Flow

```mermaid
flowchart TD
    Start[User Action] --> Action{Action Type}
    
    Action -->|Start Generation| Connect[Connect to SSE]
    Connect --> ConnResult{Connection OK?}
    ConnResult -->|Yes| Stream[Stream Events]
    ConnResult -->|No| ConnError[Set status: error]
    ConnError --> ShowError[Display error in chat]
    
    Stream --> EventLoop{Event Received}
    EventLoop -->|Valid| ParseEvent[Parse to ChatMessage]
    EventLoop -->|Invalid| LogWarn[Log warning, skip]
    EventLoop -->|Connection Drop| Reconnect[Attempt reconnection]
    
    ParseEvent --> AddMessage[Add to messages]
    Reconnect --> ReconnResult{Reconnect OK?}
    ReconnResult -->|Yes| Stream
    ReconnResult -->|No| ConnError
    
    Action -->|Send Steering| SendMsg[POST /api/generate/message]
    SendMsg --> SendResult{Send OK?}
    SendResult -->|Yes| MsgSent[Set message status: sent]
    SendResult -->|No| MsgError[Set message status: error]
    MsgError --> ShowMsgError[Show error indicator]
```

### Reconnection Strategy

```typescript
const RECONNECT_DELAYS = [1000, 2000, 5000]; // Exponential backoff
const MAX_RECONNECT_ATTEMPTS = 3;

// On connection drop:
// 1. Check if generation is still active (status !== 'complete')
// 2. If active, attempt reconnection with sessionId
// 3. On reconnect, request current state from session
// 4. After max attempts, set status to 'error'
```

### Graceful Degradation

- If localStorage is unavailable, chat works without persistence
- If syntax highlighting fails to load, code displays as plain text
- If image fails to load, show placeholder with error message
- If reconnection fails, user can manually start new generation

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify rendering invariants, event parsing, and serialization round-trips

### Property-Based Testing Configuration

- **Library**: fast-check (compatible with Vitest)
- **Iterations**: 3-5 per property test (per workspace guidelines for UI tests)
- **Tag format**: `Feature: chat-based-ui, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **ChatMessage Tests** (`web/src/components/__tests__/ChatMessage.test.tsx`)
   - Renders user message with right alignment
   - Renders thinking message with content
   - Renders image message with img element
   - Renders code message with syntax highlighting
   - Renders iteration message with progress
   - Renders complete message with summary
   - Renders error message with error styling
   - Displays timestamp for all message types

2. **ChatPanel Tests** (`web/src/components/__tests__/ChatPanel.test.tsx`)
   - Renders message list
   - Shows "Generate" button when idle
   - Shows "Send" button when streaming
   - Calls onStartGeneration when Generate clicked
   - Calls onSendMessage when Send clicked
   - Submits on Enter key press
   - Shows New Chat button
   - Calls onNewChat when clicked

3. **useGenerationStream Tests** (`web/src/hooks/__tests__/useGenerationStream.test.ts`)
   - Returns initial idle status
   - Creates EventSource on startGeneration
   - Updates status to streaming on connection
   - Parses thinking events to messages
   - Parses iteration events to messages
   - Parses image events and calls onModelUpdate
   - Parses complete events and calls onParametersUpdate
   - Sets error status on connection error
   - Attempts reconnection on drop
   - Closes connection on complete event

4. **Event Parser Tests** (`web/src/utils/__tests__/eventParser.test.ts`)
   - Parses thinking event to ThinkingMessage
   - Parses tool_call event to ToolCallMessage
   - Parses iteration event to IterationMessage
   - Parses image event to ImageMessage
   - Parses complete event to CompleteMessage
   - Parses error event to ErrorMessage
   - Returns null for session event
   - Handles malformed event data

5. **StudioPage Integration Tests** (`web/src/pages/__tests__/StudioPage.test.tsx`)
   - Renders ChatPanel component
   - Renders ModelViewer component
   - Renders ParameterPanel component
   - Updates ModelViewer on image event
   - Updates ParameterPanel on complete event

#### Property Tests

1. **ChatMessage Rendering Property** (`web/src/components/__tests__/ChatMessage.property.test.tsx`)
   - Generate random ChatMessages of each type
   - Verify rendered output contains expected elements
   - `{ numRuns: 5 }`

2. **Event Parsing Property** (`web/src/utils/__tests__/eventParser.property.test.ts`)
   - Generate random valid StreamEvents
   - Verify parsed ChatMessage has correct type and fields
   - `{ numRuns: 5 }`

3. **localStorage Round-Trip Property** (`web/src/hooks/__tests__/chatPersistence.property.test.ts`)
   - Generate random ChatMessage arrays
   - Serialize to localStorage format, deserialize
   - Verify equivalence
   - `{ numRuns: 5 }`

### Test Data Generators

```typescript
import * as fc from 'fast-check';
import { ChatMessage, StreamStatus } from '../types/chat';

// Generate random message types
const messageTypeArbitrary = fc.constantFrom(
  'user', 'agent-thinking', 'agent-tool', 'agent-iteration',
  'agent-image', 'agent-code', 'agent-complete', 'agent-error'
);

// Generate random user message
const userMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('user' as const),
  timestamp: fc.date(),
  content: fc.string({ minLength: 1, maxLength: 500 }),
  status: fc.constantFrom('sending', 'sent', 'error', undefined)
});

// Generate random thinking message
const thinkingMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-thinking' as const),
  timestamp: fc.date(),
  content: fc.string({ minLength: 1, maxLength: 1000 })
});

// Generate random iteration message
const iterationMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-iteration' as const),
  timestamp: fc.date(),
  iteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.integer({ min: 1, max: 10 }),
  score: fc.option(fc.integer({ min: 1, max: 10 })),
  validation: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string())
  }),
  code: fc.string({ minLength: 10, maxLength: 500 })
});

// Generate random stream status
const streamStatusArbitrary = fc.constantFrom<StreamStatus>(
  'idle', 'connecting', 'streaming', 'complete', 'error'
);

// Generate any chat message
const chatMessageArbitrary = fc.oneof(
  userMessageArbitrary,
  thinkingMessageArbitrary,
  iterationMessageArbitrary
  // ... other message types
);
```

### Mocking Strategy

- Mock EventSource for useGenerationStream tests
- Mock fetch for API client tests
- Mock localStorage for persistence tests
- Use React Testing Library for component tests
- Mock scrollIntoView for auto-scroll tests

