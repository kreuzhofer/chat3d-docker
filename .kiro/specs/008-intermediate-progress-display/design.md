# Design Document: Intermediate Progress Display

## Overview

This design describes the implementation of intermediate progress display for Chat3D. The feature enables users to see real-time progress during model generation through two channels: intermediate models displayed in the preview pane and agent-generated preview images shown in the chat.

The implementation consists of:
- Extended streaming event types for intermediate models and preview images
- Preview pane updates that show renderable intermediate models as they're generated
- Chat integration for displaying agent-generated preview images
- An image search tool for the agent to find reference images (internal, not user-facing)
- Progress indicator UI showing generation status
- Filtering logic to ensure only successful results reach the user

This builds on the streaming API (spec 004), chat-based UI (spec 005), visual evaluation service (spec 002), and iterative generation loop (spec 003).

## Architecture

```mermaid
flowchart TB
    subgraph Agent["Agent Layer"]
        AgentExec[Agent Execution]
        ImageSearchTool[Image Search Tool]
        IterTracker[Iteration Tracker]
        CodeValidator[Code Validator]
        Renderer[Image Renderer]
    end
    
    subgraph Streaming["Streaming Layer"]
        EventEmitter[Event Emitter]
        EventFilter[Event Filter]
        SSEWriter[SSE Writer]
    end
    
    subgraph Frontend["Frontend"]
        ChatPanel[Chat Panel]
        PreviewPane[Preview Pane]
        ProgressIndicator[Progress Indicator]
    end
    
    subgraph External["External Services"]
        ImageSearchAPI[Image Search API]
    end
    
    AgentExec --> ImageSearchTool
    ImageSearchTool --> ImageSearchAPI
    AgentExec --> IterTracker
    IterTracker --> CodeValidator
    CodeValidator -->|valid code| Renderer
    Renderer -->|rendered images| EventEmitter
    
    EventEmitter --> EventFilter
    EventFilter -->|filtered events| SSEWriter
    SSEWriter -->|SSE stream| ChatPanel
    SSEWriter -->|SSE stream| PreviewPane
    
    PreviewPane --> ProgressIndicator
```

### Intermediate Model Flow

```mermaid
sequenceDiagram
    participant Agent
    participant Validator as Code Validator
    participant Renderer as Image Renderer
    participant Emitter as Event Emitter
    participant Filter as Event Filter
    participant Frontend
    
    Agent->>Validator: Submit code iteration
    
    alt Validation succeeds
        Validator-->>Agent: Valid
        Agent->>Renderer: Render model
        
        alt Render succeeds
            Renderer-->>Emitter: Rendered images
            Emitter->>Filter: intermediate_model event
            Filter->>Frontend: Stream event
            Frontend->>Frontend: Update preview pane
        else Render fails
            Renderer-->>Agent: Render error
            Note over Filter,Frontend: No event emitted (filtered)
        end
    else Validation fails
        Validator-->>Agent: Validation error
        Note over Filter,Frontend: No event emitted (filtered)
    end
```

### Image Search Tool Flow

```mermaid
sequenceDiagram
    participant Agent
    participant SearchTool as Image Search Tool
    participant SearchAPI as Image Search API
    participant Emitter as Event Emitter
    
    Note over Agent: No reference image provided
    Agent->>SearchTool: search("wooden chair")
    SearchTool->>SearchAPI: Query images
    SearchAPI-->>SearchTool: Image results
    SearchTool-->>Agent: Image URLs + metadata
    
    Note over Emitter: Tool call NOT emitted to user
    Note over Agent: Agent uses images internally
```

### Preview Image Chat Flow

```mermaid
sequenceDiagram
    participant Agent
    participant Emitter as Event Emitter
    participant Filter as Event Filter
    participant Chat as Chat Panel
    
    Agent->>Emitter: Generate preview image
    Emitter->>Filter: preview_image event
    Filter->>Chat: Stream event
    Chat->>Chat: Display image inline
    Chat->>Chat: Add timestamp
    Chat->>Chat: Show iteration context
```

## Components and Interfaces

### 1. Extended Stream Event Types (`api/src/streaming/types.ts`)

```typescript
// Existing events from spec 004...

// New: Intermediate model available for preview
interface IntermediateModelEvent extends BaseStreamEvent {
  type: 'intermediate_model';
  iteration: number;
  code: string;
  images: {
    angle: string;  // 'front', 'side', 'top', 'iso'
    content: string;  // base64 PNG
  }[];
  validation: {
    success: true;  // Only emitted for successful validation
  };
  visualScore?: number;  // If visual evaluation completed
}

// New: Preview image for chat display
interface PreviewImageEvent extends BaseStreamEvent {
  type: 'preview_image';
  content: string;  // base64 PNG
  context?: string;  // Optional description
  iteration?: number;  // Associated iteration if applicable
}

// New: Progress update event
interface ProgressEvent extends BaseStreamEvent {
  type: 'progress';
  currentIteration: number;
  maxIterations: number;
  phase: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;
}

// Extended union type
type StreamEvent = 
  | SessionEvent
  | ThinkingEvent
  | ToolCallEvent
  | IterationEvent
  | ImageEvent
  | IntermediateModelEvent  // New
  | PreviewImageEvent       // New
  | ProgressEvent           // New
  | CompleteEvent
  | ErrorEvent;
```

### 2. Event Filter (`api/src/streaming/eventFilter.ts`)

Filters events before they reach the user to hide internal operations.

```typescript
interface EventFilterConfig {
  hideToolCalls: string[];  // Tool names to hide (e.g., 'imageSearch')
  requireValidation: boolean;  // Only emit models that pass validation
  requireRender: boolean;  // Only emit models that render successfully
}

class EventFilter {
  private config: EventFilterConfig;
  
  constructor(config: EventFilterConfig);
  
  // Filter an event, returns null if should be hidden
  filter(event: StreamEvent): StreamEvent | null;
  
  // Check if a tool call should be hidden
  private shouldHideToolCall(toolName: string): boolean;
  
  // Check if an intermediate model should be shown
  private shouldShowIntermediateModel(event: IntermediateModelEvent): boolean;
}

// Default configuration
const defaultFilterConfig: EventFilterConfig = {
  hideToolCalls: ['imageSearch'],
  requireValidation: true,
  requireRender: true
};
```

### 3. Image Search Tool (`api/src/agent/tools/imageSearch.ts`)

Internal agent tool for finding reference images.

```typescript
interface ImageSearchResult {
  url: string;
  title: string;
  source: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
}

interface ImageSearchToolInput {
  query: string;
  maxResults?: number;  // Default 5
}

interface ImageSearchToolOutput {
  results: ImageSearchResult[];
  query: string;
}

// Tool definition for Strands agent
const imageSearchTool = {
  name: 'imageSearch',
  description: 'Search for reference images to understand what the target object should look like. Use when no reference image is provided by the user.',
  input: ImageSearchToolInput,
  handler: async (input: ImageSearchToolInput): Promise<ImageSearchToolOutput> => {
    // Implementation calls external image search API
  }
};
```

### 4. Image Search Service (`api/src/services/imageSearch.ts`)

Service that interfaces with external image search APIs.

```typescript
interface ImageSearchService {
  search(query: string, maxResults: number): Promise<ImageSearchResult[]>;
}

class GoogleImageSearchService implements ImageSearchService {
  private apiKey: string;
  private searchEngineId: string;
  
  constructor(apiKey: string, searchEngineId: string);
  
  async search(query: string, maxResults: number): Promise<ImageSearchResult[]>;
}

// Factory for creating search service based on config
function createImageSearchService(): ImageSearchService;
```

### 5. Extended Streaming Event Emitter (`api/src/streaming/eventEmitter.ts`)

Extended to support new event types.

```typescript
class StreamingEventEmitter extends EventEmitter {
  // Existing methods...
  
  // Emit intermediate model event
  emitIntermediateModel(
    iteration: number,
    code: string,
    images: { angle: string; content: string }[],
    visualScore?: number
  ): void;
  
  // Emit preview image event
  emitPreviewImage(
    content: string,
    context?: string,
    iteration?: number
  ): void;
  
  // Emit progress update
  emitProgress(
    currentIteration: number,
    maxIterations: number,
    phase: 'validating' | 'rendering' | 'evaluating',
    visualScore?: number
  ): void;
}
```

### 6. Preview Pane Component (`frontend/src/components/PreviewPane.tsx`)

Extended to handle intermediate models.

```typescript
interface PreviewPaneProps {
  modelImages?: { angle: string; content: string }[];
  isGenerating: boolean;
  currentIteration?: number;
  maxIterations?: number;
  phase?: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;
}

function PreviewPane({
  modelImages,
  isGenerating,
  currentIteration,
  maxIterations,
  phase,
  visualScore
}: PreviewPaneProps): JSX.Element;
```

### 7. Progress Indicator Component (`frontend/src/components/ProgressIndicator.tsx`)

Overlay showing generation progress.

```typescript
interface ProgressIndicatorProps {
  currentIteration: number;
  maxIterations: number;
  phase: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;
  visible: boolean;
}

function ProgressIndicator({
  currentIteration,
  maxIterations,
  phase,
  visualScore,
  visible
}: ProgressIndicatorProps): JSX.Element;
```

### 8. Extended Chat Message Types (`frontend/src/types/chat.ts`)

```typescript
// New: Preview image message
interface PreviewImageMessage extends BaseMessage {
  type: 'agent-preview-image';
  content: string;  // base64
  context?: string;
  iteration?: number;
}

// Extended union type
type ChatMessage = 
  | UserMessage
  | ThinkingMessage
  | ToolCallMessage
  | IterationMessage
  | ImageMessage
  | PreviewImageMessage  // New
  | CodeMessage
  | CompleteMessage
  | ErrorMessage;
```

### 9. Extended useGenerationStream Hook (`frontend/src/hooks/useGenerationStream.ts`)

```typescript
interface UseGenerationStreamReturn {
  // Existing...
  
  // New: Current intermediate model
  intermediateModel: {
    images: { angle: string; content: string }[];
    iteration: number;
    visualScore?: number;
  } | null;
  
  // New: Progress state
  progress: {
    currentIteration: number;
    maxIterations: number;
    phase: 'validating' | 'rendering' | 'evaluating';
    visualScore?: number;
  } | null;
}
```

## Data Models

### Stream Event Schemas

```typescript
// Intermediate Model Event (SSE format)
// event: intermediate_model
// data: {"type":"intermediate_model","iteration":3,"code":"from build123d...","images":[{"angle":"front","content":"iVBORw0..."}],"validation":{"success":true},"visualScore":7,"timestamp":1699000015000}

// Preview Image Event (SSE format)
// event: preview_image
// data: {"type":"preview_image","content":"iVBORw0...","context":"Reference sketch","iteration":2,"timestamp":1699000012000}

// Progress Event (SSE format)
// event: progress
// data: {"type":"progress","currentIteration":3,"maxIterations":10,"phase":"rendering","visualScore":6,"timestamp":1699000014000}
```

### Image Search Result Schema

```typescript
interface ImageSearchResult {
  url: string;           // Full image URL
  title: string;         // Image title/description
  source: string;        // Source website
  thumbnailUrl?: string; // Thumbnail for preview
  width?: number;        // Image dimensions
  height?: number;
}

// Example response
{
  "results": [
    {
      "url": "https://example.com/chair.jpg",
      "title": "Modern wooden chair design",
      "source": "example.com",
      "thumbnailUrl": "https://example.com/chair_thumb.jpg",
      "width": 800,
      "height": 600
    }
  ],
  "query": "wooden chair"
}
```

### Progress State Schema

```typescript
interface ProgressState {
  currentIteration: number;  // 1-indexed
  maxIterations: number;     // Usually 10
  phase: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;      // 1-10 if available
  lastUpdate: Date;
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, the following properties can be verified through testing:

### Property 1: Intermediate Model Filtering

*For any* iteration result, the system SHALL only emit an `intermediate_model` event to the user stream if and only if the code passes validation AND renders without errors.

**Validates: Requirements 1.6, 6.1, 6.2**

### Property 2: Preview Pane Shows Latest Model

*For any* sequence of `intermediate_model` events, the preview pane SHALL display only the most recent model, replacing any previously displayed model.

**Validates: Requirements 1.1, 1.2**

### Property 3: Progress Indicator State Display

*For any* progress state with `isGenerating=true`, the ProgressIndicator component SHALL render with: the progress overlay visible, current iteration number displayed, maximum iterations displayed, current phase displayed, and visual score displayed if available.

**Validates: Requirements 1.3, 5.1, 5.2, 5.3, 5.4**

### Property 4: Internal Operations Filtering

*For any* tool call event where the tool name is in the hidden tools list (e.g., 'imageSearch'), the EventFilter SHALL return null, preventing the event from reaching the user's stream.

**Validates: Requirements 4.5, 6.4, 6.5**

### Property 5: Preview Images Appear in Chat

*For any* `preview_image` event emitted by the agent, the chat panel SHALL create and display a corresponding `agent-preview-image` message.

**Validates: Requirements 2.1**

### Property 6: Preview Images Chronological Order

*For any* sequence of preview images with timestamps, the chat panel SHALL display them in ascending timestamp order (oldest first, newest last).

**Validates: Requirements 2.3**

### Property 7: Preview Image Metadata Display

*For any* preview image message, the rendered output SHALL include: the timestamp, and if an iteration number is present, the iteration context.

**Validates: Requirements 2.4, 2.5**

### Property 8: Intermediate Model Event Structure

*For any* `intermediate_model` event, the event SHALL contain: type='intermediate_model', iteration (number), code (string), images (array with angle and content), validation.success=true, and timestamp.

**Validates: Requirements 3.3**

### Property 9: Event Ordering Preservation

*For any* sequence of events emitted by the StreamingEventEmitter, the events SHALL arrive at the client in the same order they were emitted, including intermediate_model and preview_image events.

**Validates: Requirements 3.5**

### Property 10: Image Search Result Schema

*For any* successful image search response, each result SHALL contain: url (string), title (string), and source (string).

**Validates: Requirements 4.3**

### Property 11: Image Search Result Limiting

*For any* image search query with maxResults=N, the returned results array SHALL have length <= N.

**Validates: Requirements 4.7**

## Error Handling

### Error Categories

| Error Type | Handling | User Feedback |
|------------|----------|---------------|
| Validation failure | Filter out, retain previous model | No change to preview |
| Render failure | Filter out, retain previous model | No change to preview |
| Image search API failure | Log error, continue without reference | None (internal tool) |
| Image search timeout | Return empty results, continue | None (internal tool) |
| Invalid event data | Log warning, skip event | No user feedback |
| Preview image too large | Compress or skip | Show placeholder |

### Error Flow

```mermaid
flowchart TD
    Start[Iteration Complete] --> Validate{Validation OK?}
    
    Validate -->|Yes| Render[Render Model]
    Validate -->|No| FilterOut1[Filter: No Event]
    FilterOut1 --> RetainPrev1[Retain Previous Model]
    
    Render --> RenderOK{Render OK?}
    RenderOK -->|Yes| EmitEvent[Emit intermediate_model]
    RenderOK -->|No| FilterOut2[Filter: No Event]
    FilterOut2 --> RetainPrev2[Retain Previous Model]
    
    EmitEvent --> UpdatePreview[Update Preview Pane]
    
    subgraph ImageSearch["Image Search (Internal)"]
        SearchStart[Search Query] --> SearchAPI[Call API]
        SearchAPI --> SearchOK{Success?}
        SearchOK -->|Yes| ReturnResults[Return Results]
        SearchOK -->|No| LogError[Log Error]
        LogError --> EmptyResults[Return Empty Array]
    end
```

### Graceful Degradation

- If intermediate model fails to render, previous model remains visible
- If image search fails, agent continues without reference images
- If preview image is corrupted, show placeholder with error message
- If event parsing fails, skip event and continue streaming
- If progress update fails, continue with last known state

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify filtering invariants, event structure, and ordering guarantees

### Property-Based Testing Configuration

- **Library**: fast-check (Jest for backend, Vitest for frontend)
- **Iterations**: 3-5 per property test (per workspace guidelines)
- **Tag format**: `Feature: intermediate-progress-display, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **EventFilter Tests** (`api/src/streaming/__tests__/eventFilter.test.ts`)
   - Filters out imageSearch tool calls
   - Passes through other tool calls
   - Filters intermediate_model with validation.success=false
   - Passes intermediate_model with validation.success=true
   - Handles missing fields gracefully

2. **Image Search Tool Tests** (`api/src/agent/tools/__tests__/imageSearch.test.ts`)
   - Returns results with required fields
   - Limits results to maxResults
   - Handles API errors gracefully
   - Returns empty array on timeout
   - Validates input query

3. **Extended EventEmitter Tests** (`api/src/streaming/__tests__/eventEmitter.test.ts`)
   - Emits intermediate_model events with correct structure
   - Emits preview_image events with correct structure
   - Emits progress events with correct structure
   - Maintains event ordering

4. **PreviewPane Tests** (`frontend/src/components/__tests__/PreviewPane.test.tsx`)
   - Displays model images when provided
   - Shows progress indicator when isGenerating=true
   - Hides progress indicator when isGenerating=false
   - Displays iteration number and score
   - Updates when new model received

5. **ProgressIndicator Tests** (`frontend/src/components/__tests__/ProgressIndicator.test.tsx`)
   - Displays current iteration / max iterations
   - Shows phase indicator
   - Displays visual score when available
   - Hidden when visible=false

6. **PreviewImageMessage Tests** (`frontend/src/components/__tests__/ChatMessage.test.tsx`)
   - Renders preview image inline
   - Shows timestamp
   - Shows iteration context when present
   - Handles click-to-expand

#### Property Tests

1. **Event Filter Property** (`api/src/streaming/__tests__/eventFilter.property.test.ts`)
   - Generate random tool_call events with various tool names
   - Verify hidden tools are filtered, others pass through
   - `{ numRuns: 5 }`

2. **Intermediate Model Filter Property** (`api/src/streaming/__tests__/eventFilter.property.test.ts`)
   - Generate random intermediate_model events with various validation states
   - Verify only validation.success=true events pass through
   - `{ numRuns: 5 }`

3. **Image Search Result Schema Property** (`api/src/agent/tools/__tests__/imageSearch.property.test.ts`)
   - Generate random search results
   - Verify all results have url, title, source
   - `{ numRuns: 5 }`

4. **Image Search Limiting Property** (`api/src/agent/tools/__tests__/imageSearch.property.test.ts`)
   - Generate random maxResults values
   - Verify results.length <= maxResults
   - `{ numRuns: 5 }`

5. **Event Structure Property** (`api/src/streaming/__tests__/eventEmitter.property.test.ts`)
   - Generate random intermediate_model event data
   - Verify emitted event has all required fields
   - `{ numRuns: 5 }`

6. **Preview Image Ordering Property** (`frontend/src/components/__tests__/ChatPanel.property.test.tsx`)
   - Generate random sequences of preview images with timestamps
   - Verify displayed order matches timestamp order
   - `{ numRuns: 5 }`

### Test Data Generators

```typescript
import * as fc from 'fast-check';

// Generate random intermediate model event
const intermediateModelEventArbitrary = fc.record({
  type: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
  images: fc.array(
    fc.record({
      angle: fc.constantFrom('front', 'side', 'top', 'iso'),
      content: fc.base64String({ minLength: 100, maxLength: 1000 })
    }),
    { minLength: 1, maxLength: 4 }
  ),
  validation: fc.record({
    success: fc.boolean()
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 })
});

// Generate random preview image event
const previewImageEventArbitrary = fc.record({
  type: fc.constant('preview_image' as const),
  content: fc.base64String({ minLength: 100, maxLength: 1000 }),
  context: fc.option(fc.string({ minLength: 1, maxLength: 100 })),
  iteration: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 })
});

// Generate random tool call event
const toolCallEventArbitrary = fc.record({
  type: fc.constant('tool_call' as const),
  tool: fc.constantFrom('imageSearch', 'validateCode', 'renderModel', 'evaluateVisual'),
  input: fc.dictionary(fc.string(), fc.jsonValue()),
  timestamp: fc.integer({ min: 0 })
});

// Generate random image search result
const imageSearchResultArbitrary = fc.record({
  url: fc.webUrl(),
  title: fc.string({ minLength: 1, maxLength: 100 }),
  source: fc.string({ minLength: 1, maxLength: 50 }),
  thumbnailUrl: fc.option(fc.webUrl()),
  width: fc.option(fc.integer({ min: 100, max: 2000 })),
  height: fc.option(fc.integer({ min: 100, max: 2000 }))
});

// Generate random progress state
const progressStateArbitrary = fc.record({
  currentIteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.integer({ min: 1, max: 10 }),
  phase: fc.constantFrom('validating', 'rendering', 'evaluating'),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 }))
});
```

### Mocking Strategy

- Mock external image search API for tool tests
- Mock SSEWriter for EventEmitter tests
- Mock EventFilter for streaming endpoint tests
- Use React Testing Library for component tests
- Mock useGenerationStream for PreviewPane integration tests
