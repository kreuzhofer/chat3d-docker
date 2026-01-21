/**
 * useGenerationStream Hook Unit Tests
 *
 * Tests for the useGenerationStream hook that manages SSE connections
 * and event parsing for streaming generation.
 *
 * Requirements: 3.1-3.8
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useGenerationStream } from '../useGenerationStream';
import { api } from '../../api/client';

// =============================================================================
// Mocks
// =============================================================================

// Mock the API client
vi.mock('../../api/client', () => ({
  api: {
    createGenerationStream: vi.fn(),
    sendSteeringMessage: vi.fn(),
  },
}));

// Mock EventSource
class MockEventSource {
  url: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  readyState = 0;
  private eventListeners: Map<string, ((event: MessageEvent) => void)[]> = new Map();

  constructor(url: string) {
    this.url = url;
    // Simulate connection opening
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 0);
  }

  close = vi.fn();

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (!this.eventListeners.has(type)) {
      this.eventListeners.set(type, []);
    }
    this.eventListeners.get(type)!.push(listener);
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    const listeners = this.eventListeners.get(type);
    if (listeners) {
      const index = listeners.indexOf(listener);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  // Helper to simulate receiving a message
  simulateMessage(data: unknown) {
    const event = { data: JSON.stringify(data) } as MessageEvent;
    // Call type-specific listeners (this is how the hook sets up listeners)
    const eventType = (data as { type: string }).type;
    const listeners = this.eventListeners.get(eventType);
    if (listeners && listeners.length > 0) {
      listeners.forEach(listener => listener(event));
    } else {
      // Fall back to generic onmessage only if no type-specific listeners
      this.onmessage?.(event);
    }
  }

  // Helper to simulate an error
  simulateError() {
    this.onerror?.();
  }
}

// =============================================================================
// Test Setup
// =============================================================================

describe('useGenerationStream', () => {
  let mockEventSource: MockEventSource;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Set up mock EventSource
    mockEventSource = new MockEventSource('');
    vi.mocked(api.createGenerationStream).mockReturnValue(mockEventSource as unknown as EventSource);
    vi.mocked(api.sendSteeringMessage).mockResolvedValue({ queued: true, pendingMessages: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ===========================================================================
  // Initial State Tests
  // ===========================================================================

  describe('initial state', () => {
    it('returns initial idle status', () => {
      const { result } = renderHook(() => useGenerationStream());

      expect(result.current.status).toBe('idle');
      expect(result.current.messages).toEqual([]);
      expect(result.current.sessionId).toBeNull();
      expect(result.current.error).toBeNull();
    });

    it('provides startGeneration function', () => {
      const { result } = renderHook(() => useGenerationStream());

      expect(typeof result.current.startGeneration).toBe('function');
    });

    it('provides sendMessage function', () => {
      const { result } = renderHook(() => useGenerationStream());

      expect(typeof result.current.sendMessage).toBe('function');
    });

    it('provides clearMessages function', () => {
      const { result } = renderHook(() => useGenerationStream());

      expect(typeof result.current.clearMessages).toBe('function');
    });
  });

  // ===========================================================================
  // Connection Lifecycle Tests
  // ===========================================================================

  describe('connection lifecycle', () => {
    it('creates EventSource on startGeneration', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      expect(api.createGenerationStream).toHaveBeenCalledWith('Create a cube', undefined);
    });

    it('creates EventSource with referenceUrl when provided', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube', 'https://example.com/ref.png');
      });

      expect(api.createGenerationStream).toHaveBeenCalledWith(
        'Create a cube',
        'https://example.com/ref.png'
      );
    });

    it('updates status to connecting on startGeneration', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      expect(result.current.status).toBe('connecting');
    });

    it('updates status to streaming on connection open', async () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      // Advance timers to trigger onopen
      await act(async () => {
        vi.advanceTimersByTime(10);
      });

      expect(result.current.status).toBe('streaming');
    });

    it('adds user message on startGeneration', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      expect(result.current.messages).toHaveLength(1);
      expect(result.current.messages[0].type).toBe('user');
      if (result.current.messages[0].type === 'user') {
        expect(result.current.messages[0].content).toBe('Create a cube');
      }
    });

    it('closes EventSource on complete event', async () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      // Simulate session event
      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      // Simulate complete event
      act(() => {
        mockEventSource.simulateMessage({
          type: 'complete',
          code: 'Box(1, 1, 1)',
          parameters: [],
          totalIterations: 3,
          timestamp: Date.now(),
        });
      });

      expect(mockEventSource.close).toHaveBeenCalled();
      expect(result.current.status).toBe('complete');
    });
  });

  // ===========================================================================
  // Event Parsing Tests
  // ===========================================================================

  describe('event parsing', () => {
    it('parses session event and stores sessionId', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      expect(result.current.sessionId).toBe('test-session-123');
    });

    it('parses thinking events to messages', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'thinking',
          message: 'Analyzing the prompt...',
          timestamp: Date.now(),
        });
      });

      // Should have user message + thinking message
      expect(result.current.messages).toHaveLength(2);
      expect(result.current.messages[1].type).toBe('agent-thinking');
    });

    it('parses iteration events to messages', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'iteration',
          number: 1,
          code: 'Box(1, 1, 1)',
          validation: { success: true },
          timestamp: Date.now(),
        });
      });

      expect(result.current.messages).toHaveLength(2);
      expect(result.current.messages[1].type).toBe('agent-iteration');
    });

    it('parses image events and calls onModelUpdate', () => {
      const onModelUpdate = vi.fn();
      const { result } = renderHook(() => useGenerationStream({ onModelUpdate }));

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'image',
          angle: 'front',
          content: 'base64imagedata',
          timestamp: Date.now(),
        });
      });

      expect(onModelUpdate).toHaveBeenCalledWith('base64imagedata');
      expect(result.current.messages).toHaveLength(2);
      expect(result.current.messages[1].type).toBe('agent-image');
    });

    it('parses complete events and calls onParametersUpdate', () => {
      const onParametersUpdate = vi.fn();
      const { result } = renderHook(() => useGenerationStream({ onParametersUpdate }));

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      const parameters = [
        { name: 'width', value: 10, unit: 'mm', min: 1, max: 100, step: 1 },
      ];

      act(() => {
        mockEventSource.simulateMessage({
          type: 'complete',
          code: 'Box(10, 10, 10)',
          parameters,
          totalIterations: 3,
          timestamp: Date.now(),
        });
      });

      expect(onParametersUpdate).toHaveBeenCalledWith(parameters);
      expect(result.current.status).toBe('complete');
    });
  });

  // ===========================================================================
  // Error Handling Tests
  // ===========================================================================

  describe('error handling', () => {
    it('sets error status on error event', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'error',
          message: 'Generation failed',
          timestamp: Date.now(),
        });
      });

      expect(result.current.status).toBe('error');
      expect(result.current.error).toBe('Generation failed');
    });

    it('closes EventSource on error event', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'error',
          message: 'Generation failed',
          timestamp: Date.now(),
        });
      });

      expect(mockEventSource.close).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Steering Message Tests
  // ===========================================================================

  describe('steering messages', () => {
    it('sends steering message via API', async () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      // Simulate session event to get sessionId
      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      await act(async () => {
        await result.current.sendMessage('Make it bigger');
      });

      expect(api.sendSteeringMessage).toHaveBeenCalledWith('test-session-123', 'Make it bigger');
    });

    it('adds user message for steering', async () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      await act(async () => {
        await result.current.sendMessage('Make it bigger');
      });

      // Should have initial user message + steering message
      const userMessages = result.current.messages.filter((m) => m.type === 'user');
      expect(userMessages).toHaveLength(2);
    });

    it('does not send steering message without active session', async () => {
      const { result } = renderHook(() => useGenerationStream());

      await act(async () => {
        await result.current.sendMessage('Make it bigger');
      });

      expect(api.sendSteeringMessage).not.toHaveBeenCalled();
    });

    it('updates message status to error on send failure', async () => {
      vi.mocked(api.sendSteeringMessage).mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      await act(async () => {
        await result.current.sendMessage('Make it bigger');
      });

      // Find the steering message
      const steeringMessage = result.current.messages.find(
        (m) => m.type === 'user' && m.content === 'Make it bigger'
      );
      expect(steeringMessage).toBeDefined();
      if (steeringMessage?.type === 'user') {
        expect(steeringMessage.status).toBe('error');
      }
    });
  });

  // ===========================================================================
  // Clear Messages Tests
  // ===========================================================================

  describe('clearMessages', () => {
    it('clears all messages', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'thinking',
          message: 'Analyzing...',
          timestamp: Date.now(),
        });
      });

      expect(result.current.messages.length).toBeGreaterThan(0);

      act(() => {
        result.current.clearMessages();
      });

      expect(result.current.messages).toEqual([]);
    });

    it('resets status to idle', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        result.current.clearMessages();
      });

      expect(result.current.status).toBe('idle');
    });

    it('clears sessionId', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        mockEventSource.simulateMessage({
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: Date.now(),
        });
      });

      expect(result.current.sessionId).toBe('test-session-123');

      act(() => {
        result.current.clearMessages();
      });

      expect(result.current.sessionId).toBeNull();
    });

    it('closes EventSource', () => {
      const { result } = renderHook(() => useGenerationStream());

      act(() => {
        result.current.startGeneration('Create a cube');
      });

      act(() => {
        result.current.clearMessages();
      });

      expect(mockEventSource.close).toHaveBeenCalled();
    });
  });
});
