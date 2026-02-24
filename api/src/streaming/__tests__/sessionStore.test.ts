/**
 * Unit tests for SessionStore class
 *
 * Tests session creation, retrieval, message queuing,
 * status updates, and TTL-based cleanup.
 *
 * @see Requirements 5.1, 5.2, 5.3, 5.4
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SessionStore, SESSION_TTL_MS, SESSION_CLEANUP_INTERVAL_MS } from '../sessionStore';
import { SSEWriter, StreamingEventEmitter, GenerationSession } from '../types';

// Mock SSEWriter
function createMockSSEWriter(): SSEWriter {
  let open = true;
  return {
    initialize: vi.fn(),
    write: vi.fn(),
    heartbeat: vi.fn(),
    close: vi.fn(() => {
      open = false;
    }),
    isOpen: vi.fn(() => open),
  };
}

// Mock StreamingEventEmitter
function createMockEventEmitter(): StreamingEventEmitter {
  return {
    emitThinking: vi.fn(),
    emitToolCall: vi.fn(),
    emitIteration: vi.fn(),
    emitImage: vi.fn(),
    emitIntermediateModel: vi.fn(),
    emitPreviewImage: vi.fn(),
    emitProgress: vi.fn(),
    emitAgentMessage: vi.fn(),
    emitComplete: vi.fn(),
    emitError: vi.fn(),
    getPendingMessages: vi.fn(() => []),
    isClientConnected: vi.fn(() => true),
  };
}

describe('SessionStore', () => {
  let store: SessionStore;

  beforeEach(() => {
    // Create store without automatic cleanup to control timing in tests
    store = new SessionStore(SESSION_TTL_MS, false);
  });

  afterEach(() => {
    store.destroy();
  });

  describe('create', () => {
    it('should create a session with all required fields', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create(
        'Create a cylinder',
        'https://example.com/ref.png',
        sseWriter,
        eventEmitter
      );

      expect(session.id).toBeDefined();
      expect(session.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      expect(session.createdAt).toBeInstanceOf(Date);
      expect(session.status).toBe('active');
      expect(session.prompt).toBe('Create a cylinder');
      expect(session.referenceUrl).toBe('https://example.com/ref.png');
      expect(session.currentIteration).toBe(0);
      expect(session.messageQueue).toEqual([]);
      expect(session.sseWriter).toBe(sseWriter);
      expect(session.eventEmitter).toBe(eventEmitter);
      expect(session.lastActivity).toBeInstanceOf(Date);
    });

    it('should create a session without referenceUrl', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create(
        'Create a box',
        undefined,
        sseWriter,
        eventEmitter
      );

      expect(session.referenceUrl).toBeUndefined();
    });

    it('should generate unique session IDs', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session1 = store.create('Prompt 1', undefined, sseWriter, eventEmitter);
      const session2 = store.create('Prompt 2', undefined, sseWriter, eventEmitter);
      const session3 = store.create('Prompt 3', undefined, sseWriter, eventEmitter);

      expect(session1.id).not.toBe(session2.id);
      expect(session2.id).not.toBe(session3.id);
      expect(session1.id).not.toBe(session3.id);
    });

    it('should store the session in the store', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);

      expect(store.get(session.id)).toBe(session);
      expect(store.size()).toBe(1);
    });
  });

  describe('get', () => {
    it('should return the session if it exists', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      const retrieved = store.get(session.id);

      expect(retrieved).toBe(session);
    });

    it('should return undefined for non-existent session', () => {
      const retrieved = store.get('non-existent-id');

      expect(retrieved).toBeUndefined();
    });

    it('should return undefined for removed session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.remove(session.id);

      expect(store.get(session.id)).toBeUndefined();
    });
  });

  describe('queueMessage', () => {
    it('should queue a message for an active session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      const result = store.queueMessage(session.id, 'User message');

      expect(result).toBe(true);
      expect(session.messageQueue).toEqual(['User message']);
    });

    it('should queue multiple messages in order', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.queueMessage(session.id, 'First message');
      store.queueMessage(session.id, 'Second message');
      store.queueMessage(session.id, 'Third message');

      expect(session.messageQueue).toEqual([
        'First message',
        'Second message',
        'Third message',
      ]);
    });

    it('should return false for non-existent session', () => {
      const result = store.queueMessage('non-existent-id', 'Message');

      expect(result).toBe(false);
    });

    it('should return false for completed session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'completed');

      const result = store.queueMessage(session.id, 'Message');

      expect(result).toBe(false);
    });

    it('should return false for error session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'error');

      const result = store.queueMessage(session.id, 'Message');

      expect(result).toBe(false);
    });

    it('should return false for abandoned session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'abandoned');

      const result = store.queueMessage(session.id, 'Message');

      expect(result).toBe(false);
    });

    it('should update lastActivity when queuing a message', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      const originalActivity = session.lastActivity;

      // Wait a bit to ensure time difference
      vi.useFakeTimers();
      vi.advanceTimersByTime(100);

      store.queueMessage(session.id, 'Message');

      expect(session.lastActivity.getTime()).toBeGreaterThan(originalActivity.getTime());

      vi.useRealTimers();
    });
  });

  describe('consumeMessages', () => {
    it('should return and clear pending messages', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.queueMessage(session.id, 'Message 1');
      store.queueMessage(session.id, 'Message 2');

      const messages = store.consumeMessages(session.id);

      expect(messages).toEqual(['Message 1', 'Message 2']);
      expect(session.messageQueue).toEqual([]);
    });

    it('should return empty array for session with no messages', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);

      const messages = store.consumeMessages(session.id);

      expect(messages).toEqual([]);
    });

    it('should return empty array for non-existent session', () => {
      const messages = store.consumeMessages('non-existent-id');

      expect(messages).toEqual([]);
    });

    it('should allow consuming messages multiple times', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);

      store.queueMessage(session.id, 'First batch');
      const first = store.consumeMessages(session.id);

      store.queueMessage(session.id, 'Second batch');
      const second = store.consumeMessages(session.id);

      expect(first).toEqual(['First batch']);
      expect(second).toEqual(['Second batch']);
    });

    it('should update lastActivity when consuming messages', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.queueMessage(session.id, 'Message');
      const originalActivity = session.lastActivity;

      vi.useFakeTimers();
      vi.advanceTimersByTime(100);

      store.consumeMessages(session.id);

      expect(session.lastActivity.getTime()).toBeGreaterThan(originalActivity.getTime());

      vi.useRealTimers();
    });
  });

  describe('updateStatus', () => {
    it('should update session status to completed', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'completed');

      expect(session.status).toBe('completed');
    });

    it('should update session status to error', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'error');

      expect(session.status).toBe('error');
    });

    it('should update session status to abandoned', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'abandoned');

      expect(session.status).toBe('abandoned');
    });

    it('should do nothing for non-existent session', () => {
      // Should not throw
      expect(() => store.updateStatus('non-existent-id', 'completed')).not.toThrow();
    });

    it('should update lastActivity when updating status', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      const originalActivity = session.lastActivity;

      vi.useFakeTimers();
      vi.advanceTimersByTime(100);

      store.updateStatus(session.id, 'completed');

      expect(session.lastActivity.getTime()).toBeGreaterThan(originalActivity.getTime());

      vi.useRealTimers();
    });
  });

  describe('updateIteration', () => {
    it('should update the current iteration number', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateIteration(session.id, 3);

      expect(session.currentIteration).toBe(3);
    });

    it('should do nothing for non-existent session', () => {
      expect(() => store.updateIteration('non-existent-id', 5)).not.toThrow();
    });
  });

  describe('touch', () => {
    it('should update lastActivity timestamp', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      const originalActivity = session.lastActivity;

      vi.useFakeTimers();
      vi.advanceTimersByTime(100);

      store.touch(session.id);

      expect(session.lastActivity.getTime()).toBeGreaterThan(originalActivity.getTime());

      vi.useRealTimers();
    });

    it('should do nothing for non-existent session', () => {
      expect(() => store.touch('non-existent-id')).not.toThrow();
    });
  });

  describe('remove', () => {
    it('should remove a session from the store', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      expect(store.get(session.id)).toBeDefined();

      store.remove(session.id);

      expect(store.get(session.id)).toBeUndefined();
      expect(store.size()).toBe(0);
    });

    it('should do nothing for non-existent session', () => {
      expect(() => store.remove('non-existent-id')).not.toThrow();
    });
  });

  describe('getState', () => {
    it('should return session state for existing session', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateIteration(session.id, 2);
      store.queueMessage(session.id, 'Message 1');
      store.queueMessage(session.id, 'Message 2');

      const state = store.getState(session.id);

      expect(state).toEqual({
        id: session.id,
        status: 'active',
        currentIteration: 2,
        pendingMessages: 2,
      });
    });

    it('should return undefined for non-existent session', () => {
      const state = store.getState('non-existent-id');

      expect(state).toBeUndefined();
    });

    it('should reflect status changes', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session = store.create('Test prompt', undefined, sseWriter, eventEmitter);
      store.updateStatus(session.id, 'completed');

      const state = store.getState(session.id);

      expect(state?.status).toBe('completed');
    });
  });

  describe('size', () => {
    it('should return 0 for empty store', () => {
      expect(store.size()).toBe(0);
    });

    it('should return correct count after creating sessions', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      store.create('Prompt 1', undefined, sseWriter, eventEmitter);
      expect(store.size()).toBe(1);

      store.create('Prompt 2', undefined, sseWriter, eventEmitter);
      expect(store.size()).toBe(2);

      store.create('Prompt 3', undefined, sseWriter, eventEmitter);
      expect(store.size()).toBe(3);
    });

    it('should decrease after removing sessions', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const session1 = store.create('Prompt 1', undefined, sseWriter, eventEmitter);
      const session2 = store.create('Prompt 2', undefined, sseWriter, eventEmitter);

      expect(store.size()).toBe(2);

      store.remove(session1.id);
      expect(store.size()).toBe(1);

      store.remove(session2.id);
      expect(store.size()).toBe(0);
    });
  });

  describe('cleanup', () => {
    it('should remove expired sessions', () => {
      vi.useFakeTimers();

      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      // Create a store with 1 second TTL for testing
      const shortTtlStore = new SessionStore(1000, false);

      const session = shortTtlStore.create('Test prompt', undefined, sseWriter, eventEmitter);
      expect(shortTtlStore.get(session.id)).toBeDefined();

      // Advance time past TTL
      vi.advanceTimersByTime(1500);

      shortTtlStore.cleanup();

      expect(shortTtlStore.get(session.id)).toBeUndefined();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });

    it('should not remove sessions that are still active', () => {
      vi.useFakeTimers();

      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      // Create a store with 1 second TTL for testing
      const shortTtlStore = new SessionStore(1000, false);

      const session = shortTtlStore.create('Test prompt', undefined, sseWriter, eventEmitter);

      // Advance time but not past TTL
      vi.advanceTimersByTime(500);

      shortTtlStore.cleanup();

      expect(shortTtlStore.get(session.id)).toBeDefined();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });

    it('should close SSE connection when removing expired session', () => {
      vi.useFakeTimers();

      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const shortTtlStore = new SessionStore(1000, false);

      shortTtlStore.create('Test prompt', undefined, sseWriter, eventEmitter);

      // Advance time past TTL
      vi.advanceTimersByTime(1500);

      shortTtlStore.cleanup();

      expect(sseWriter.close).toHaveBeenCalled();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });

    it('should keep sessions that have been touched recently', () => {
      vi.useFakeTimers();

      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      const shortTtlStore = new SessionStore(1000, false);

      const session = shortTtlStore.create('Test prompt', undefined, sseWriter, eventEmitter);

      // Advance time partially
      vi.advanceTimersByTime(800);

      // Touch the session to reset activity
      shortTtlStore.touch(session.id);

      // Advance time again (total 1600ms from creation, but only 800ms from touch)
      vi.advanceTimersByTime(800);

      shortTtlStore.cleanup();

      // Session should still exist because it was touched
      expect(shortTtlStore.get(session.id)).toBeDefined();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });

    it('should remove multiple expired sessions', () => {
      vi.useFakeTimers();

      const shortTtlStore = new SessionStore(1000, false);

      const session1 = shortTtlStore.create(
        'Prompt 1',
        undefined,
        createMockSSEWriter(),
        createMockEventEmitter()
      );
      const session2 = shortTtlStore.create(
        'Prompt 2',
        undefined,
        createMockSSEWriter(),
        createMockEventEmitter()
      );
      const session3 = shortTtlStore.create(
        'Prompt 3',
        undefined,
        createMockSSEWriter(),
        createMockEventEmitter()
      );

      expect(shortTtlStore.size()).toBe(3);

      // Advance time past TTL
      vi.advanceTimersByTime(1500);

      shortTtlStore.cleanup();

      expect(shortTtlStore.size()).toBe(0);
      expect(shortTtlStore.get(session1.id)).toBeUndefined();
      expect(shortTtlStore.get(session2.id)).toBeUndefined();
      expect(shortTtlStore.get(session3.id)).toBeUndefined();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });
  });

  describe('destroy', () => {
    it('should clear all sessions', () => {
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      store.create('Prompt 1', undefined, sseWriter, eventEmitter);
      store.create('Prompt 2', undefined, sseWriter, eventEmitter);

      expect(store.size()).toBe(2);

      store.destroy();

      expect(store.size()).toBe(0);
    });

    it('should close all SSE connections', () => {
      const sseWriter1 = createMockSSEWriter();
      const sseWriter2 = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter();

      store.create('Prompt 1', undefined, sseWriter1, eventEmitter);
      store.create('Prompt 2', undefined, sseWriter2, eventEmitter);

      store.destroy();

      expect(sseWriter1.close).toHaveBeenCalled();
      expect(sseWriter2.close).toHaveBeenCalled();
    });

    it('should stop the cleanup interval', () => {
      // Create store with cleanup enabled
      const storeWithCleanup = new SessionStore(SESSION_TTL_MS, true);

      // Spy on clearInterval
      const clearIntervalSpy = vi.spyOn(global, 'clearInterval');

      storeWithCleanup.destroy();

      expect(clearIntervalSpy).toHaveBeenCalled();

      clearIntervalSpy.mockRestore();
    });
  });

  describe('automatic cleanup interval', () => {
    it('should run cleanup periodically when enabled', () => {
      vi.useFakeTimers();

      const shortTtlStore = new SessionStore(500, true);

      const session = shortTtlStore.create(
        'Test prompt',
        undefined,
        createMockSSEWriter(),
        createMockEventEmitter()
      );

      // Session should exist initially
      expect(shortTtlStore.get(session.id)).toBeDefined();

      // Advance time past TTL and cleanup interval
      vi.advanceTimersByTime(SESSION_CLEANUP_INTERVAL_MS + 100);

      // Session should be cleaned up
      expect(shortTtlStore.get(session.id)).toBeUndefined();

      shortTtlStore.destroy();
      vi.useRealTimers();
    });
  });

  describe('constants', () => {
    it('should export correct SESSION_TTL_MS', () => {
      expect(SESSION_TTL_MS).toBe(600000); // 10 minutes
    });

    it('should export correct SESSION_CLEANUP_INTERVAL_MS', () => {
      expect(SESSION_CLEANUP_INTERVAL_MS).toBe(60000); // 1 minute
    });
  });
});
