import { Parameter } from '../api/types';

// =============================================================================
// Base Message Structure
// =============================================================================

/**
 * Base interface for all chat messages
 */
interface BaseMessage {
  id: string;
  timestamp: Date;
}

// =============================================================================
// Message Type Definitions
// =============================================================================

/**
 * User-sent message
 */
export interface UserMessage extends BaseMessage {
  type: 'user';
  content: string;
  imageUrl?: string;  // Reference image URL
  status?: 'sending' | 'sent' | 'error';
}

/**
 * Agent thinking/reasoning message
 */
export interface ThinkingMessage extends BaseMessage {
  type: 'agent-thinking';
  content: string;
}

/**
 * Agent tool call message
 */
export interface ToolCallMessage extends BaseMessage {
  type: 'agent-tool';
  tool: string;
  input: Record<string, unknown>;
}

/**
 * Iteration progress message
 */
export interface IterationMessage extends BaseMessage {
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

/**
 * Rendered image message
 */
export interface ImageMessage extends BaseMessage {
  type: 'agent-image';
  angle: string;
  content: string; // base64
}

/**
 * Code block message
 */
export interface CodeMessage extends BaseMessage {
  type: 'agent-code';
  code: string;
  language: string;
}

/**
 * Preview image message - agent-generated image shown in chat during generation
 */
export interface PreviewImageMessage extends BaseMessage {
  type: 'agent-preview-image';
  content: string;  // base64
  context?: string;
  iteration?: number;
}

/**
 * Generation complete message
 */
export interface CompleteMessage extends BaseMessage {
  type: 'agent-complete';
  code: string;
  parameters: Parameter[];
  totalIterations: number;
  finalScore?: number;
}

/**
 * Error message
 */
export interface ErrorMessage extends BaseMessage {
  type: 'agent-error';
  message: string;
  code?: string;
}

/**
 * Agent question/clarification message
 */
export interface AgentQuestionMessage extends BaseMessage {
  type: 'agent-question';
  content: string;
  requiresResponse?: boolean;
  messageType?: 'clarifying_question' | 'info' | 'warning';
}

// =============================================================================
// Union Type
// =============================================================================

/**
 * Union type for all chat message variants
 */
export type ChatMessage =
  | UserMessage
  | ThinkingMessage
  | ToolCallMessage
  | IterationMessage
  | ImageMessage
  | CodeMessage
  | PreviewImageMessage
  | CompleteMessage
  | ErrorMessage
  | AgentQuestionMessage;

/**
 * All possible message type values
 */
export type ChatMessageType = ChatMessage['type'];

// =============================================================================
// Connection Status
// =============================================================================

/**
 * SSE connection status
 */
export type StreamStatus = 'idle' | 'connecting' | 'streaming' | 'complete' | 'error';

// =============================================================================
// Serialization Types for localStorage
// =============================================================================

/**
 * Serialized message with dates as ISO strings for localStorage persistence
 */
export interface SerializedUserMessage {
  id: string;
  type: 'user';
  timestamp: string; // ISO date string
  content: string;
  imageUrl?: string;  // Reference image URL
  status?: 'sending' | 'sent' | 'error';
}

export interface SerializedThinkingMessage {
  id: string;
  type: 'agent-thinking';
  timestamp: string;
  content: string;
}

export interface SerializedToolCallMessage {
  id: string;
  type: 'agent-tool';
  timestamp: string;
  tool: string;
  input: Record<string, unknown>;
}

export interface SerializedIterationMessage {
  id: string;
  type: 'agent-iteration';
  timestamp: string;
  iteration: number;
  maxIterations: number;
  score?: number;
  validation: {
    success: boolean;
    error?: string;
  };
  code: string;
}

export interface SerializedImageMessage {
  id: string;
  type: 'agent-image';
  timestamp: string;
  angle: string;
  content: string;
}

export interface SerializedCodeMessage {
  id: string;
  type: 'agent-code';
  timestamp: string;
  code: string;
  language: string;
}

export interface SerializedPreviewImageMessage {
  id: string;
  type: 'agent-preview-image';
  timestamp: string;
  content: string;  // base64
  context?: string;
  iteration?: number;
}

export interface SerializedCompleteMessage {
  id: string;
  type: 'agent-complete';
  timestamp: string;
  code: string;
  parameters: Parameter[];
  totalIterations: number;
  finalScore?: number;
}

export interface SerializedErrorMessage {
  id: string;
  type: 'agent-error';
  timestamp: string;
  message: string;
  code?: string;
}

export interface SerializedAgentQuestionMessage {
  id: string;
  type: 'agent-question';
  timestamp: string;
  content: string;
  requiresResponse?: boolean;
  messageType?: 'clarifying_question' | 'info' | 'warning';
}

/**
 * Union type for all serialized chat message variants
 */
export type SerializedChatMessage =
  | SerializedUserMessage
  | SerializedThinkingMessage
  | SerializedToolCallMessage
  | SerializedIterationMessage
  | SerializedImageMessage
  | SerializedCodeMessage
  | SerializedPreviewImageMessage
  | SerializedCompleteMessage
  | SerializedErrorMessage
  | SerializedAgentQuestionMessage;

/**
 * localStorage schema for chat persistence
 */
export interface PersistedChatState {
  messages: SerializedChatMessage[];
  sessionId: string | null;
  timestamp: number;
}

// =============================================================================
// Chat State (for React state management)
// =============================================================================

/**
 * Chat state stored in React state
 */
export interface ChatState {
  messages: ChatMessage[];
  sessionId: string | null;
  status: StreamStatus;
  error: string | null;
}
