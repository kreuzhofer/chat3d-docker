export interface User {
  id: string
  email: string
  role: 'ADMIN' | 'USER'
}

export interface LoginResponse {
  token: string
  user: User
}

export interface Parameter {
  name: string
  value: number
  unit: string
  min: number
  max: number
  step: number
}

export interface GenerateResponse {
  code: string
  parameters: Parameter[]
}

export interface RenderFile {
  filename: string
  content: string // base64
}

export interface RenderResponse {
  success: boolean
  files: RenderFile[]
  message: string
}

export interface UserWithModelCount extends User {
  createdAt: string
  modelCount: number
}

// =============================================================================
// Stream Event Types (for SSE parsing)
// =============================================================================

/**
 * Base structure for all stream events
 */
interface BaseStreamEvent {
  /** Unix timestamp in milliseconds when the event was created */
  timestamp: number;
}

/**
 * Session started event - first event sent when streaming begins
 */
export interface SessionEvent extends BaseStreamEvent {
  type: 'session';
  /** UUID v4 identifying this generation session */
  sessionId: string;
}

/**
 * Agent is reasoning/thinking
 */
export interface ThinkingEvent extends BaseStreamEvent {
  type: 'thinking';
  /** Description of what the agent is thinking about */
  message: string;
}

/**
 * Agent called a tool
 */
export interface ToolCallEvent extends BaseStreamEvent {
  type: 'tool_call';
  /** Name of the tool being called */
  tool: string;
  /** Input parameters passed to the tool */
  input: Record<string, unknown>;
}

/**
 * Validation result for an iteration
 */
export interface ValidationResult {
  /** Whether the code validated successfully */
  success: boolean;
  /** Error message if validation failed */
  error?: string;
}

/**
 * Visual evaluation result for an iteration
 */
export interface VisualEvaluation {
  /** Visual quality score (1-10) */
  score: number;
  /** List of identified issues */
  issues: string[];
  /** List of improvement suggestions */
  suggestions: string[];
  /** Whether the visual output looks correct */
  looksCorrect: boolean;
}

/**
 * Iteration completed event
 */
export interface IterationEvent extends BaseStreamEvent {
  type: 'iteration';
  /** Iteration number (1-indexed) */
  number: number;
  /** Generated code for this iteration */
  code: string;
  /** Validation result */
  validation: ValidationResult;
  /** Optional visual evaluation result */
  visual?: VisualEvaluation;
}

/**
 * Rendered image available
 */
export interface ImageEvent extends BaseStreamEvent {
  type: 'image';
  /** View angle identifier: 'front', 'side', 'top', 'iso' */
  angle: string;
  /** Base64-encoded PNG image content */
  content: string;
}

/**
 * Generation completed successfully
 */
export interface CompleteEvent extends BaseStreamEvent {
  type: 'complete';
  /** Final generated code */
  code: string;
  /** Extracted parameters from the code */
  parameters: Parameter[];
  /** Total number of iterations performed */
  totalIterations: number;
  /** Final visual quality score (if visual evaluation was performed) */
  finalScore?: number;
}

/**
 * Generation failed with an error
 */
export interface ErrorEvent extends BaseStreamEvent {
  type: 'error';
  /** Human-readable error message */
  message: string;
  /** Machine-readable error code for client handling */
  code?: string;
}

/**
 * Intermediate model available for preview
 */
export interface IntermediateModelEvent extends BaseStreamEvent {
  type: 'intermediate_model';
  /** Iteration number (1-indexed) */
  iteration: number;
  /** Generated code for this iteration */
  code: string;
  /** Rendered images for different angles */
  images: {
    /** View angle identifier: 'front', 'side', 'top', 'iso' */
    angle: string;
    /** Base64-encoded PNG image content */
    content: string;
  }[];
  /** Validation result (always success for intermediate models) */
  validation: {
    success: true;
  };
  /** Visual quality score (if visual evaluation was performed) */
  visualScore?: number;
}

/**
 * Preview image for chat display
 */
export interface PreviewImageEvent extends BaseStreamEvent {
  type: 'preview_image';
  /** Base64-encoded PNG image content */
  content: string;
  /** Optional description/context */
  context?: string;
  /** Associated iteration number if applicable */
  iteration?: number;
}

/**
 * Progress update event
 */
export interface ProgressEvent extends BaseStreamEvent {
  type: 'progress';
  /** Current iteration number (1-indexed) */
  currentIteration: number;
  /** Maximum number of iterations */
  maxIterations: number;
  /** Current phase of generation */
  phase: 'validating' | 'rendering' | 'evaluating';
  /** Visual quality score (if available) */
  visualScore?: number;
}

/**
 * Agent message event (e.g., clarifying questions)
 */
export interface AgentMessageEvent extends BaseStreamEvent {
  type: 'agent_message';
  /** The message content from the agent */
  message: string;
  /** Whether this message requires user response */
  requiresResponse?: boolean;
  /** Type of message for UI handling */
  messageType?: 'clarifying_question' | 'info' | 'warning';
}

/**
 * Union type for all stream events
 * Used for type-safe event handling on both server and client
 */
export type StreamEvent =
  | SessionEvent
  | ThinkingEvent
  | ToolCallEvent
  | IterationEvent
  | ImageEvent
  | IntermediateModelEvent
  | PreviewImageEvent
  | ProgressEvent
  | AgentMessageEvent
  | CompleteEvent
  | ErrorEvent;

/**
 * Event type discriminator values
 */
export type StreamEventType = StreamEvent['type'];
