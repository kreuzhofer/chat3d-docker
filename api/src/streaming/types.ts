/**
 * Stream Event Types for SSE-based generation streaming
 *
 * These types define the schema for all events sent from the server
 * to the client during model generation via Server-Sent Events.
 *
 * @see Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6
 */

import { Parameter } from '../utils/parameters';

// ============================================================================
// Base Event Structure
// ============================================================================

/**
 * Base structure for all stream events
 */
export interface BaseStreamEvent {
  /** Unix timestamp in milliseconds when the event was created */
  timestamp: number;
}

// ============================================================================
// Event Types
// ============================================================================

/**
 * Session started event - first event sent when streaming begins
 * @see Requirement 1.2
 */
export interface SessionEvent extends BaseStreamEvent {
  type: 'session';
  /** UUID v4 identifying this generation session */
  sessionId: string;
}

/**
 * Agent is reasoning/thinking
 * @see Requirement 2.1
 */
export interface ThinkingEvent extends BaseStreamEvent {
  type: 'thinking';
  /** Description of what the agent is thinking about */
  message: string;
}

/**
 * Agent called a tool
 * @see Requirement 2.2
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
 * @see Requirement 2.3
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
 * @see Requirement 2.4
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
 * @see Requirement 2.5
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
 * @see Requirement 2.6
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
 * Emitted when an iteration produces renderable code that passes validation
 * @see Requirements 3.3, 3.4 (spec 008)
 */
export interface IntermediateModelEvent extends BaseStreamEvent {
  type: 'intermediate_model';
  /** Iteration number (1-indexed) */
  iteration: number;
  /** Generated code for this iteration */
  code: string;
  /** Rendered images from multiple angles */
  images: {
    /** View angle identifier: 'front', 'side', 'top', 'iso' */
    angle: string;
    /** Base64-encoded PNG image content */
    content: string;
  }[];
  /** Validation result - only emitted for successful validation */
  validation: {
    success: true;
  };
  /** Visual quality score (1-10) if visual evaluation completed */
  visualScore?: number;
}

/**
 * Preview image for chat display
 * Emitted when the agent generates a preview image during generation
 * @see Requirements 3.3, 3.4 (spec 008)
 */
export interface PreviewImageEvent extends BaseStreamEvent {
  type: 'preview_image';
  /** Base64-encoded PNG image content */
  content: string;
  /** Optional description of the preview image */
  context?: string;
  /** Associated iteration number if applicable */
  iteration?: number;
}

/**
 * Progress update event
 * Emitted to show generation progress in the UI
 * @see Requirements 3.3, 3.4 (spec 008)
 */
export interface ProgressEvent extends BaseStreamEvent {
  type: 'progress';
  /** Current iteration number (1-indexed) */
  currentIteration: number;
  /** Maximum number of iterations */
  maxIterations: number;
  /** Current phase of the iteration */
  phase: 'validating' | 'rendering' | 'evaluating';
  /** Visual quality score (1-10) if available */
  visualScore?: number;
}

/**
 * Agent message event
 * Emitted when the agent has a message for the user (e.g., clarifying questions)
 * @see Requirements 2.1, 2.2 (spec 009 - clarifying questions)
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

// ============================================================================
// Union Type
// ============================================================================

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

// ============================================================================
// Session Types
// ============================================================================

/**
 * Status of a generation session
 * @see Requirement 5.2
 */
export type SessionStatus = 'active' | 'completed' | 'error' | 'abandoned';

/**
 * Forward declaration for SSEWriter (implemented in sseWriter.ts)
 * Used to avoid circular dependencies
 */
export interface SSEWriter {
  initialize(): void;
  write(event: StreamEvent): void;
  heartbeat(): void;
  close(): void;
  isOpen(): boolean;
}

/**
 * Forward declaration for StreamingEventEmitter (implemented in eventEmitter.ts)
 * Used to avoid circular dependencies
 */
export interface StreamingEventEmitter {
  emitThinking(message: string): void;
  emitToolCall(tool: string, input: Record<string, unknown>): void;
  emitIteration(data: Omit<IterationEvent, 'type' | 'timestamp'>): void;
  emitImage(angle: string, content: string): void;
  emitIntermediateModel(
    iteration: number,
    code: string,
    images: { angle: string; content: string }[],
    visualScore?: number
  ): void;
  emitPreviewImage(
    content: string,
    context?: string,
    iteration?: number
  ): void;
  emitProgress(
    currentIteration: number,
    maxIterations: number,
    phase: 'validating' | 'rendering' | 'evaluating',
    visualScore?: number
  ): void;
  emitAgentMessage(
    message: string,
    requiresResponse?: boolean,
    messageType?: 'clarifying_question' | 'info' | 'warning'
  ): void;
  emitComplete(
    code: string,
    parameters: Parameter[],
    totalIterations: number,
    finalScore?: number
  ): void;
  emitError(message: string, code?: string): void;
  getPendingMessages(): string[];
  isClientConnected(): boolean;
}

/**
 * Represents an active generation session
 * @see Requirements 5.1, 5.2
 */
export interface GenerationSession {
  /** UUID v4 identifying this session */
  id: string;
  /** Session creation timestamp */
  createdAt: Date;
  /** Current session status */
  status: SessionStatus;
  /** Original user prompt */
  prompt: string;
  /** Optional reference URL for the generation */
  referenceUrl?: string;
  /** Current iteration number (0-indexed) */
  currentIteration: number;
  /** Queue of pending user messages for injection */
  messageQueue: string[];
  /** SSE response writer instance */
  sseWriter: SSEWriter;
  /** Event emitter instance for this session */
  eventEmitter: StreamingEventEmitter;
  /** Last activity timestamp for TTL tracking */
  lastActivity: Date;
}

/**
 * Session state for reconnection support
 * @see Requirement 6.4
 */
export interface SessionState {
  /** Session ID */
  id: string;
  /** Current session status */
  status: SessionStatus;
  /** Current iteration number */
  currentIteration: number;
  /** Number of pending messages in queue */
  pendingMessages: number;
}
