/**
 * Chat Persistence Utilities
 *
 * Provides functions for saving and loading chat history to/from localStorage.
 * Handles serialization of Date objects and graceful error handling.
 *
 * Requirements: 6.1-6.5
 */

import type {
  ChatMessage,
  SerializedChatMessage,
  PersistedChatState,
  UserMessage,
  ThinkingMessage,
  ToolCallMessage,
  IterationMessage,
  ImageMessage,
  CodeMessage,
  PreviewImageMessage,
  CompleteMessage,
  ErrorMessage,
} from '../types/chat';

// =============================================================================
// Constants
// =============================================================================

/** localStorage key for chat history */
const STORAGE_KEY = 'chat3d_chat_history';

/** Maximum age of persisted chat history (24 hours in milliseconds) */
const MAX_HISTORY_AGE_MS = 24 * 60 * 60 * 1000;

// =============================================================================
// Serialization Functions
// =============================================================================

/**
 * Serialize a ChatMessage to a format suitable for localStorage.
 * Converts Date objects to ISO strings.
 */
function serializeMessage(message: ChatMessage): SerializedChatMessage {
  const base = {
    id: message.id,
    timestamp: message.timestamp.toISOString(),
  };

  switch (message.type) {
    case 'user':
      return {
        ...base,
        type: 'user',
        content: message.content,
        status: message.status,
      };

    case 'agent-thinking':
      return {
        ...base,
        type: 'agent-thinking',
        content: message.content,
      };

    case 'agent-tool':
      return {
        ...base,
        type: 'agent-tool',
        tool: message.tool,
        input: message.input,
      };

    case 'agent-iteration':
      return {
        ...base,
        type: 'agent-iteration',
        iteration: message.iteration,
        maxIterations: message.maxIterations,
        score: message.score,
        validation: message.validation,
        code: message.code,
      };

    case 'agent-image':
      return {
        ...base,
        type: 'agent-image',
        angle: message.angle,
        content: message.content,
      };

    case 'agent-code':
      return {
        ...base,
        type: 'agent-code',
        code: message.code,
        language: message.language,
      };

    case 'agent-preview-image':
      return {
        ...base,
        type: 'agent-preview-image',
        content: message.content,
        context: message.context,
        iteration: message.iteration,
      };

    case 'agent-complete':
      return {
        ...base,
        type: 'agent-complete',
        code: message.code,
        parameters: message.parameters,
        totalIterations: message.totalIterations,
        finalScore: message.finalScore,
      };

    case 'agent-error':
      return {
        ...base,
        type: 'agent-error',
        message: message.message,
        code: message.code,
      };

    default:
      // TypeScript exhaustive check
      const _exhaustiveCheck: never = message;
      throw new Error(`Unknown message type: ${_exhaustiveCheck}`);
  }
}

/**
 * Deserialize a SerializedChatMessage back to a ChatMessage.
 * Converts ISO strings back to Date objects.
 */
function deserializeMessage(serialized: SerializedChatMessage): ChatMessage {
  const base = {
    id: serialized.id,
    timestamp: new Date(serialized.timestamp),
  };

  switch (serialized.type) {
    case 'user':
      return {
        ...base,
        type: 'user',
        content: serialized.content,
        status: serialized.status,
      } as UserMessage;

    case 'agent-thinking':
      return {
        ...base,
        type: 'agent-thinking',
        content: serialized.content,
      } as ThinkingMessage;

    case 'agent-tool':
      return {
        ...base,
        type: 'agent-tool',
        tool: serialized.tool,
        input: serialized.input,
      } as ToolCallMessage;

    case 'agent-iteration':
      return {
        ...base,
        type: 'agent-iteration',
        iteration: serialized.iteration,
        maxIterations: serialized.maxIterations,
        score: serialized.score,
        validation: serialized.validation,
        code: serialized.code,
      } as IterationMessage;

    case 'agent-image':
      return {
        ...base,
        type: 'agent-image',
        angle: serialized.angle,
        content: serialized.content,
      } as ImageMessage;

    case 'agent-code':
      return {
        ...base,
        type: 'agent-code',
        code: serialized.code,
        language: serialized.language,
      } as CodeMessage;

    case 'agent-preview-image':
      return {
        ...base,
        type: 'agent-preview-image',
        content: serialized.content,
        context: serialized.context,
        iteration: serialized.iteration,
      } as PreviewImageMessage;

    case 'agent-complete':
      return {
        ...base,
        type: 'agent-complete',
        code: serialized.code,
        parameters: serialized.parameters,
        totalIterations: serialized.totalIterations,
        finalScore: serialized.finalScore,
      } as CompleteMessage;

    case 'agent-error':
      return {
        ...base,
        type: 'agent-error',
        message: serialized.message,
        code: serialized.code,
      } as ErrorMessage;

    default:
      // Handle unknown types gracefully
      console.warn('Unknown serialized message type:', (serialized as { type: string }).type);
      throw new Error(`Unknown message type: ${(serialized as { type: string }).type}`);
  }
}

// =============================================================================
// Public API
// =============================================================================

/**
 * Save chat history to localStorage.
 *
 * @param messages - Array of chat messages to save
 * @param sessionId - Optional session ID to associate with the history
 * @returns true if save was successful, false otherwise
 *
 * Requirements: 6.4
 */
export function saveChatHistory(
  messages: ChatMessage[],
  sessionId: string | null = null
): boolean {
  try {
    const state: PersistedChatState = {
      messages: messages.map(serializeMessage),
      sessionId,
      timestamp: Date.now(),
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    // Handle localStorage errors gracefully (quota exceeded, etc.)
    console.error('Failed to save chat history to localStorage:', error);
    return false;
  }
}

/**
 * Load chat history from localStorage.
 *
 * @returns Object containing messages and sessionId, or null if no valid history exists
 *
 * Requirements: 6.5
 */
export function loadChatHistory(): { messages: ChatMessage[]; sessionId: string | null } | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return null;
    }

    const state: PersistedChatState = JSON.parse(stored);

    // Check if history is too old
    if (Date.now() - state.timestamp > MAX_HISTORY_AGE_MS) {
      clearChatHistory();
      return null;
    }

    // Deserialize messages
    const messages = state.messages.map(deserializeMessage);

    return {
      messages,
      sessionId: state.sessionId,
    };
  } catch (error) {
    // Handle parse errors gracefully - clear corrupted data
    console.error('Failed to load chat history from localStorage:', error);
    clearChatHistory();
    return null;
  }
}

/**
 * Clear chat history from localStorage.
 *
 * Requirements: 6.3
 */
export function clearChatHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    // Handle localStorage errors gracefully
    console.error('Failed to clear chat history from localStorage:', error);
  }
}

/**
 * Check if there is persisted chat history available.
 *
 * @returns true if valid chat history exists, false otherwise
 */
export function hasChatHistory(): boolean {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return false;
    }

    const state: PersistedChatState = JSON.parse(stored);

    // Check if history is too old
    if (Date.now() - state.timestamp > MAX_HISTORY_AGE_MS) {
      return false;
    }

    return state.messages.length > 0;
  } catch {
    return false;
  }
}
