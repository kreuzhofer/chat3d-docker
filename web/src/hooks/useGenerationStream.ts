/**
 * useGenerationStream Hook
 *
 * Manages SSE connections for streaming generation and event parsing.
 * This hook provides the bridge between the streaming API and React components.
 *
 * Requirements: 3.1-3.8
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { api } from '../api/client';
import type { StreamEvent, IntermediateModelEvent, ProgressEvent as ProgressEventType } from '../api/types';
import type { ChatMessage, StreamStatus, UserMessage } from '../types/chat';
import type { Parameter } from '../api/types';
import { 
  parseStreamEvent, 
  createUserMessage, 
  parseIntermediateModelEvent, 
  parseProgressEvent,
  IntermediateModelData,
  ProgressData 
} from '../utils/eventParser';

// =============================================================================
// Types
// =============================================================================

export interface UseGenerationStreamOptions {
  /** Callback when model data is updated (from image events) */
  onModelUpdate?: (modelData: string) => void;
  /** Callback when parameters are extracted (from complete events) */
  onParametersUpdate?: (parameters: Parameter[]) => void;
}

export interface UseGenerationStreamReturn {
  /** Array of chat messages from the current session */
  messages: ChatMessage[];
  /** Current connection status */
  status: StreamStatus;
  /** Current session ID (null if no active session) */
  sessionId: string | null;
  /** Error message if status is 'error' */
  error: string | null;
  /** Current intermediate model for preview pane (null if none) */
  intermediateModel: IntermediateModelData | null;
  /** Current progress state (null if not generating) */
  progress: ProgressData | null;
  /** Start a new generation with the given prompt */
  startGeneration: (prompt: string, referenceUrl?: string) => void;
  /** Send a steering message during active generation */
  sendMessage: (content: string) => Promise<void>;
  /** Clear all messages and reset state */
  clearMessages: () => void;
}

// =============================================================================
// Constants
// =============================================================================

/** Maximum reconnection attempts before giving up */
const MAX_RECONNECT_ATTEMPTS = 3;

/** Delays between reconnection attempts (exponential backoff) */
const RECONNECT_DELAYS = [1000, 2000, 5000];

// =============================================================================
// Hook Implementation
// =============================================================================

export function useGenerationStream(
  options: UseGenerationStreamOptions = {}
): UseGenerationStreamReturn {
  const { onModelUpdate, onParametersUpdate } = options;

  // State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<StreamStatus>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intermediateModel, setIntermediateModel] = useState<IntermediateModelData | null>(null);
  const [progress, setProgress] = useState<ProgressData | null>(null);

  // Refs for managing EventSource and reconnection
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastPromptRef = useRef<string>('');
  const lastReferenceUrlRef = useRef<string | undefined>(undefined);

  // Cleanup function for EventSource
  const cleanupEventSource = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupEventSource();
    };
  }, [cleanupEventSource]);

  /**
   * Add a message to the messages array
   */
  const addMessage = useCallback((message: ChatMessage) => {
    setMessages((prev) => [...prev, message]);
  }, []);

  /**
   * Update a user message status (for steering messages)
   */
  const updateMessageStatus = useCallback(
    (messageId: string, newStatus: UserMessage['status']) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId && msg.type === 'user'
            ? { ...msg, status: newStatus }
            : msg
        )
      );
    },
    []
  );

  /**
   * Handle incoming SSE events
   */
  const handleEvent = useCallback(
    (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as StreamEvent;

        // Handle session event specially - store sessionId
        if (data.type === 'session') {
          setSessionId(data.sessionId);
          setStatus('streaming');
          reconnectAttemptsRef.current = 0; // Reset reconnect attempts on successful connection
          return;
        }

        // Handle complete event - update status and call callback
        if (data.type === 'complete') {
          setStatus('complete');
          setProgress(null); // Clear progress on completion
          if (onParametersUpdate && data.parameters) {
            onParametersUpdate(data.parameters);
          }
          cleanupEventSource();
        }

        // Handle error event - update status
        if (data.type === 'error') {
          setStatus('error');
          setError(data.message);
          setProgress(null); // Clear progress on error
          cleanupEventSource();
        }

        // Handle image event - call model update callback
        if (data.type === 'image' && onModelUpdate) {
          onModelUpdate(data.content);
        }

        // Handle intermediate_model event - update preview pane state
        if (data.type === 'intermediate_model') {
          const modelData = parseIntermediateModelEvent(data as IntermediateModelEvent);
          setIntermediateModel(modelData);
          // Also call onModelUpdate with the first image if available
          if (onModelUpdate && modelData.images.length > 0) {
            onModelUpdate(modelData.images[0].content);
          }
        }

        // Handle progress event - update progress state
        if (data.type === 'progress') {
          const progressData = parseProgressEvent(data as ProgressEventType);
          setProgress(progressData);
        }

        // Parse event to chat message and add to messages
        const chatMessage = parseStreamEvent(data);
        if (chatMessage) {
          addMessage(chatMessage);
        }
      } catch (err) {
        console.error('Failed to parse SSE event:', err);
      }
    },
    [addMessage, cleanupEventSource, onModelUpdate, onParametersUpdate]
  );

  /**
   * Handle SSE connection error
   */
  const handleError = useCallback(() => {
    // Only attempt reconnection if we were streaming
    if (status === 'streaming' && reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
      const delay = RECONNECT_DELAYS[reconnectAttemptsRef.current] || RECONNECT_DELAYS[RECONNECT_DELAYS.length - 1];
      reconnectAttemptsRef.current += 1;

      console.log(`SSE connection dropped, attempting reconnect ${reconnectAttemptsRef.current}/${MAX_RECONNECT_ATTEMPTS} in ${delay}ms`);

      reconnectTimeoutRef.current = setTimeout(() => {
        // Attempt to reconnect with the same prompt
        if (lastPromptRef.current) {
          const eventSource = api.createGenerationStream(
            lastPromptRef.current,
            lastReferenceUrlRef.current
          );
          setupEventSource(eventSource);
        }
      }, delay);
    } else {
      // Max reconnect attempts reached or not streaming
      setStatus('error');
      setError('Connection lost. Please try starting a new generation.');
      cleanupEventSource();
    }
  }, [status, cleanupEventSource]);

  /**
   * Set up event listeners on EventSource
   */
  const setupEventSource = useCallback(
    (eventSource: EventSource) => {
      eventSourceRef.current = eventSource;

      // Generic message handler for all event types
      const handleMessage = (event: MessageEvent) => {
        handleEvent(event);
      };

      // Listen for all named event types from the backend
      const eventTypes = [
        'session', 
        'thinking', 
        'tool_call', 
        'iteration', 
        'image', 
        'intermediate_model',
        'preview_image',
        'progress',
        'complete', 
        'error'
      ];
      eventTypes.forEach(type => {
        eventSource.addEventListener(type, handleMessage);
      });

      // Also listen for generic messages (fallback)
      eventSource.onmessage = handleMessage;

      eventSource.onerror = () => {
        handleError();
      };

      eventSource.onopen = () => {
        setStatus('streaming');
      };
    },
    [handleEvent, handleError]
  );

  /**
   * Start a new generation with the given prompt
   * Requirement 3.6
   */
  const startGeneration = useCallback(
    (prompt: string, referenceUrl?: string) => {
      // Clean up any existing connection
      cleanupEventSource();

      // Reset error and status but preserve messages for conversation continuity
      setSessionId(null);
      setError(null);
      setStatus('connecting');
      setIntermediateModel(null);
      setProgress(null);
      reconnectAttemptsRef.current = 0;

      // Store prompt for potential reconnection
      lastPromptRef.current = prompt;
      lastReferenceUrlRef.current = referenceUrl;

      // Add user message to chat (Requirement 3.3 - include imageUrl if provided)
      const userMessage = createUserMessage(prompt);
      userMessage.status = 'sent'; // Mark as sent immediately
      if (referenceUrl) {
        userMessage.imageUrl = referenceUrl;
      }
      addMessage(userMessage);

      // Create EventSource connection
      const eventSource = api.createGenerationStream(prompt, referenceUrl);
      setupEventSource(eventSource);
    },
    [addMessage, cleanupEventSource, setupEventSource]
  );

  /**
   * Send a steering message during active generation
   * Requirement 3.7
   */
  const sendMessage = useCallback(
    async (content: string) => {
      if (!sessionId || status !== 'streaming') {
        console.warn('Cannot send steering message: no active session');
        return;
      }

      // Create and add user message
      const userMessage = createUserMessage(content);
      addMessage(userMessage);

      try {
        // Send to API
        await api.sendSteeringMessage(sessionId, content);
        // Update message status to sent
        updateMessageStatus(userMessage.id, 'sent');
      } catch (err) {
        console.error('Failed to send steering message:', err);
        // Update message status to error
        updateMessageStatus(userMessage.id, 'error');
      }
    },
    [sessionId, status, addMessage, updateMessageStatus]
  );

  /**
   * Clear all messages and reset state
   */
  const clearMessages = useCallback(() => {
    cleanupEventSource();
    setMessages([]);
    setSessionId(null);
    setError(null);
    setStatus('idle');
    setIntermediateModel(null);
    setProgress(null);
    reconnectAttemptsRef.current = 0;
    lastPromptRef.current = '';
    lastReferenceUrlRef.current = undefined;
  }, [cleanupEventSource]);

  return {
    messages,
    status,
    sessionId,
    error,
    intermediateModel,
    progress,
    startGeneration,
    sendMessage,
    clearMessages,
  };
}

export default useGenerationStream;
