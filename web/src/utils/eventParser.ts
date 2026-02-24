/**
 * Event Parser Utility
 *
 * Converts SSE stream events to ChatMessage objects for display in the chat UI.
 * This module provides the bridge between the streaming API events and the
 * chat message types used by the UI components.
 *
 * @see Requirements 3.2
 */

import {
  StreamEvent,
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  IntermediateModelEvent,
  PreviewImageEvent,
  ProgressEvent,
  AgentMessageEvent,
  CompleteEvent,
  ErrorEvent,
} from '../api/types';
import {
  ChatMessage,
  UserMessage,
  ThinkingMessage,
  ToolCallMessage,
  IterationMessage,
  ImageMessage,
  PreviewImageMessage,
  AgentQuestionMessage,
  CompleteMessage,
  ErrorMessage,
} from '../types/chat';

// =============================================================================
// Message ID Generation
// =============================================================================

/**
 * Generates a unique message ID using a combination of timestamp and random string.
 * Format: msg-{timestamp}-{random}
 *
 * @returns A unique message ID string
 */
export function generateMessageId(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 9);
  return `msg-${timestamp}-${random}`;
}

// =============================================================================
// User Message Creation
// =============================================================================

/**
 * Creates a UserMessage object from user input content.
 *
 * @param content - The text content of the user's message
 * @returns A UserMessage object ready for display
 */
export function createUserMessage(content: string): UserMessage {
  return {
    id: generateMessageId(),
    type: 'user',
    timestamp: new Date(),
    content,
    status: 'sending',
  };
}

// =============================================================================
// Stream Event Parsing
// =============================================================================

/**
 * Parses a ThinkingEvent into a ThinkingMessage
 */
function parseThinkingEvent(event: ThinkingEvent): ThinkingMessage {
  return {
    id: generateMessageId(),
    type: 'agent-thinking',
    timestamp: new Date(event.timestamp),
    content: event.message,
  };
}

/**
 * Parses a ToolCallEvent into a ToolCallMessage
 */
function parseToolCallEvent(event: ToolCallEvent): ToolCallMessage {
  return {
    id: generateMessageId(),
    type: 'agent-tool',
    timestamp: new Date(event.timestamp),
    tool: event.tool,
    input: event.input,
  };
}

/**
 * Parses an IterationEvent into an IterationMessage
 */
function parseIterationEvent(event: IterationEvent): IterationMessage {
  return {
    id: generateMessageId(),
    type: 'agent-iteration',
    timestamp: new Date(event.timestamp),
    iteration: event.number,
    maxIterations: 10, // Default max iterations - could be made configurable
    score: event.visual?.score,
    validation: {
      success: event.validation.success,
      error: event.validation.error,
    },
    code: event.code,
  };
}

/**
 * Parses an ImageEvent into an ImageMessage
 */
function parseImageEvent(event: ImageEvent): ImageMessage {
  return {
    id: generateMessageId(),
    type: 'agent-image',
    timestamp: new Date(event.timestamp),
    angle: event.angle,
    content: event.content,
  };
}

/**
 * Parses a CompleteEvent into a CompleteMessage
 */
function parseCompleteEvent(event: CompleteEvent): CompleteMessage {
  return {
    id: generateMessageId(),
    type: 'agent-complete',
    timestamp: new Date(event.timestamp),
    code: event.code,
    parameters: event.parameters,
    totalIterations: event.totalIterations,
    finalScore: event.finalScore,
  };
}

/**
 * Parses an ErrorEvent into an ErrorMessage
 */
function parseErrorEvent(event: ErrorEvent): ErrorMessage {
  return {
    id: generateMessageId(),
    type: 'agent-error',
    timestamp: new Date(event.timestamp),
    message: event.message,
    code: event.code,
  };
}

/**
 * Parses a PreviewImageEvent into a PreviewImageMessage
 */
function parsePreviewImageEvent(event: PreviewImageEvent): PreviewImageMessage {
  return {
    id: generateMessageId(),
    type: 'agent-preview-image',
    timestamp: new Date(event.timestamp),
    content: event.content,
    context: event.context,
    iteration: event.iteration,
  };
}

/**
 * Parses an AgentMessageEvent into an AgentQuestionMessage
 */
function parseAgentMessageEvent(event: AgentMessageEvent): AgentQuestionMessage {
  return {
    id: generateMessageId(),
    type: 'agent-question',
    timestamp: new Date(event.timestamp),
    content: event.message,
    requiresResponse: event.requiresResponse,
    messageType: event.messageType,
  };
}

/**
 * Intermediate model data for preview pane
 */
export interface IntermediateModelData {
  images: { angle: string; content: string }[];
  iteration: number;
  visualScore?: number;
}

/**
 * Progress state data
 */
export interface ProgressData {
  currentIteration: number;
  maxIterations: number;
  phase: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;
}

/**
 * Parses an IntermediateModelEvent into IntermediateModelData
 * Note: This doesn't create a chat message, but returns data for the preview pane
 */
export function parseIntermediateModelEvent(event: IntermediateModelEvent): IntermediateModelData {
  return {
    images: event.images,
    iteration: event.iteration,
    visualScore: event.visualScore,
  };
}

/**
 * Parses a ProgressEvent into ProgressData
 * Note: This doesn't create a chat message, but returns data for the progress indicator
 */
export function parseProgressEvent(event: ProgressEvent): ProgressData {
  return {
    currentIteration: event.currentIteration,
    maxIterations: event.maxIterations,
    phase: event.phase,
    visualScore: event.visualScore,
  };
}

/**
 * Parses a StreamEvent into a ChatMessage.
 *
 * This function converts SSE events from the streaming API into ChatMessage
 * objects that can be displayed in the chat UI. Each event type is mapped
 * to its corresponding message type.
 *
 * Event Mapping:
 * - `session` → null (internal, not displayed)
 * - `thinking` → ThinkingMessage
 * - `tool_call` → ToolCallMessage
 * - `iteration` → IterationMessage
 * - `image` → ImageMessage
 * - `preview_image` → PreviewImageMessage
 * - `agent_message` → AgentQuestionMessage
 * - `intermediate_model` → null (handled separately for preview pane)
 * - `progress` → null (handled separately for progress indicator)
 * - `complete` → CompleteMessage
 * - `error` → ErrorMessage
 *
 * @param event - The StreamEvent to parse
 * @returns A ChatMessage object, or null for internal events (session, intermediate_model, progress)
 */
export function parseStreamEvent(event: StreamEvent): ChatMessage | null {
  switch (event.type) {
    case 'session':
      // Session events are internal and not displayed in the chat
      return null;

    case 'thinking':
      return parseThinkingEvent(event);

    case 'tool_call':
      return parseToolCallEvent(event);

    case 'iteration':
      return parseIterationEvent(event);

    case 'image':
      return parseImageEvent(event);

    case 'preview_image':
      return parsePreviewImageEvent(event);

    case 'agent_message':
      return parseAgentMessageEvent(event);

    case 'intermediate_model':
      // Intermediate model events are handled separately for the preview pane
      return null;

    case 'progress':
      // Progress events are handled separately for the progress indicator
      return null;

    case 'complete':
      return parseCompleteEvent(event);

    case 'error':
      return parseErrorEvent(event);

    default:
      // Handle unknown event types gracefully
      // This ensures forward compatibility if new event types are added
      console.warn('Unknown stream event type:', (event as { type: string }).type);
      return null;
  }
}
