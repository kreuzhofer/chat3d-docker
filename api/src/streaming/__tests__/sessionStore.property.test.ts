/**
 * Property-based tests for SessionStore class
 *
 * **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
 *
 * Property 8: Session Lifecycle Management
 * For any generation lifecycle, the SessionStore SHALL: create a session with all
 * required fields (id, createdAt, status, prompt, messageQueue, sseWriter, eventEmitter,
 * lastActivity) when streaming begins, and remove the session when generation completes
 * (success or error).
 *
 * Property 9: Session TTL Expiration
 * For any session in the SessionStore that has not had activity for longer than the
 * configured TTL, the cleanup process SHALL remove that session.
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { SessionStore } from '../sessionStore';
import { SSEWriter, StreamingEventEmitter, SessionStatus } from '../types';

// ============================================================================
// Mock Helpers
// ============================================================================

/**
 * Create a mock SSEWriter for testing
 */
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

/**
 * Create a mock StreamingEventEmitter for testing
 */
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

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate valid prompt strings
 */
const promptArbitrary = fc.string({ minLength: 1, maxLength: 200 });

/**
 * Generate optional reference URLs
 */
const referenceUrlArbitrary = fc.option(
  fc.webUrl({ validSchemes: ['https'] }),
  { nil: undefined }
);

/**
 * Generate terminal session status values (for lifecycle completion)
 */
const terminalStatusArbitrary: fc.Arbitrary<SessionStatus> = fc.constantFrom(
  'completed',
  'error'
);

// ============================================================================
// Property Tests
// ============================================================================

describe('SessionStore Property Tests', () => {
  let store: SessionStore;

  afterEach(() => {
    if (store) {
      store.destroy();
    }
  });

  describe('Property 8: Session Lifecycle Management', () => {
    /**
     * **Validates: Requirements 5.1, 5.2**
     *
     * For any session creation, the SessionStore SHALL create a session with all
     * required fields: id, createdAt, status, prompt, messageQueue, sseWriter,
     * eventEmitter, lastActivity.
     */
    it('should create sessions with all required fields for any valid input', () => {
      fc.assert(
        fc.property(
          promptArbitrary,
          referenceUrlArbitrary,
          (prompt: string, referenceUrl: string | undefined) => {
            // Arrange
            store = new SessionStore(600000, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act
            const session = store.create(prompt, referenceUrl, sseWriter, eventEmitter);

            // Assert - All required fields are present and valid

            // id: must be a valid UUID v4
            expect(session.id).toBeDefined();
            expect(session.id).toMatch(
              /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
            );

            // createdAt: must be a Date
            expect(session.createdAt).toBeInstanceOf(Date);

            // status: must be 'active' on creation
            expect(session.status).toBe('active');

            // prompt: must match input
            expect(session.prompt).toBe(prompt);

            // referenceUrl: must match input (including undefined)
            expect(session.referenceUrl).toBe(referenceUrl);

            // messageQueue: must be an empty array
            expect(session.messageQueue).toEqual([]);
            expect(Array.isArray(session.messageQueue)).toBe(true);

            // sseWriter: must be the provided writer
            expect(session.sseWriter).toBe(sseWriter);

            // eventEmitter: must be the provided emitter
            expect(session.eventEmitter).toBe(eventEmitter);

            // lastActivity: must be a Date
            expect(session.lastActivity).toBeInstanceOf(Date);

            // currentIteration: must be 0 on creation
            expect(session.currentIteration).toBe(0);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.1, 5.2**
     *
     * For any created session, it SHALL be retrievable from the store by its ID.
     */
    it('should allow retrieval of created sessions by ID', () => {
      fc.assert(
        fc.property(
          promptArbitrary,
          referenceUrlArbitrary,
          (prompt: string, referenceUrl: string | undefined) => {
            // Arrange
            store = new SessionStore(600000, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act
            const createdSession = store.create(prompt, referenceUrl, sseWriter, eventEmitter);
            const retrievedSession = store.get(createdSession.id);

            // Assert
            expect(retrievedSession).toBeDefined();
            expect(retrievedSession).toBe(createdSession);
            expect(retrievedSession?.id).toBe(createdSession.id);
            expect(retrievedSession?.prompt).toBe(prompt);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.3**
     *
     * For any session that is removed, it SHALL no longer be retrievable from the store.
     */
    it('should remove sessions when remove() is called', () => {
      fc.assert(
        fc.property(
          promptArbitrary,
          referenceUrlArbitrary,
          (prompt: string, referenceUrl: string | undefined) => {
            // Arrange
            store = new SessionStore(600000, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act - Create and then remove
            const session = store.create(prompt, referenceUrl, sseWriter, eventEmitter);
            const sessionId = session.id;

            // Verify session exists before removal
            expect(store.get(sessionId)).toBeDefined();

            // Remove the session
            store.remove(sessionId);

            // Assert - Session should no longer exist
            expect(store.get(sessionId)).toBeUndefined();
            expect(store.getState(sessionId)).toBeUndefined();

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.3**
     *
     * For any generation lifecycle that completes (success or error), the session
     * status SHALL be updated and the session can be removed.
     */
    it('should support full lifecycle: create -> update status -> remove', () => {
      fc.assert(
        fc.property(
          promptArbitrary,
          referenceUrlArbitrary,
          terminalStatusArbitrary,
          (prompt: string, referenceUrl: string | undefined, terminalStatus: SessionStatus) => {
            // Arrange
            store = new SessionStore(600000, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act - Simulate full lifecycle
            // 1. Create session (streaming begins)
            const session = store.create(prompt, referenceUrl, sseWriter, eventEmitter);
            const sessionId = session.id;

            // Verify initial state
            expect(session.status).toBe('active');
            expect(store.get(sessionId)).toBeDefined();

            // 2. Update status (generation completes with success or error)
            store.updateStatus(sessionId, terminalStatus);

            // Verify status was updated
            const updatedSession = store.get(sessionId);
            expect(updatedSession?.status).toBe(terminalStatus);

            // 3. Remove session (cleanup after completion)
            store.remove(sessionId);

            // Assert - Session should be fully removed
            expect(store.get(sessionId)).toBeUndefined();
            expect(store.size()).toBe(0);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.1, 5.2**
     *
     * For any number of sessions created, each SHALL have a unique ID and all
     * SHALL be retrievable.
     */
    it('should create multiple sessions with unique IDs', () => {
      fc.assert(
        fc.property(
          fc.array(promptArbitrary, { minLength: 2, maxLength: 5 }),
          (prompts: string[]) => {
            // Arrange
            store = new SessionStore(600000, false);
            const sessions: Array<{ id: string; prompt: string }> = [];

            // Act - Create multiple sessions
            for (const prompt of prompts) {
              const sseWriter = createMockSSEWriter();
              const eventEmitter = createMockEventEmitter();
              const session = store.create(prompt, undefined, sseWriter, eventEmitter);
              sessions.push({ id: session.id, prompt });
            }

            // Assert - All IDs are unique
            const ids = sessions.map(s => s.id);
            const uniqueIds = new Set(ids);
            expect(uniqueIds.size).toBe(ids.length);

            // Assert - All sessions are retrievable
            for (const { id, prompt } of sessions) {
              const retrieved = store.get(id);
              expect(retrieved).toBeDefined();
              expect(retrieved?.prompt).toBe(prompt);
            }

            // Assert - Store size matches
            expect(store.size()).toBe(prompts.length);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });
  });

  describe('Property 9: Session TTL Expiration', () => {
    /**
     * **Validates: Requirements 5.4**
     *
     * For any session in the SessionStore that has not had activity for longer
     * than the configured TTL, the cleanup process SHALL remove that session.
     */

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * **Validates: Requirements 5.4**
     *
     * For any TTL value and session, if the session has not had activity for
     * longer than the TTL, cleanup() SHALL remove that session.
     */
    it('should remove sessions that have exceeded TTL', () => {
      fc.assert(
        fc.property(
          // Generate TTL between 1 second and 10 minutes
          fc.integer({ min: 1000, max: 600000 }),
          promptArbitrary,
          (ttlMs: number, prompt: string) => {
            // Arrange
            vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
            store = new SessionStore(ttlMs, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act - Create session
            const session = store.create(prompt, undefined, sseWriter, eventEmitter);
            const sessionId = session.id;

            // Verify session exists
            expect(store.get(sessionId)).toBeDefined();
            expect(store.size()).toBe(1);

            // Advance time past TTL (TTL + 1ms to ensure expiration)
            vi.advanceTimersByTime(ttlMs + 1);

            // Run cleanup
            store.cleanup();

            // Assert - Session should be removed
            expect(store.get(sessionId)).toBeUndefined();
            expect(store.size()).toBe(0);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.4**
     *
     * For any session that has been touched (activity) within the TTL period,
     * cleanup() SHALL NOT remove that session.
     */
    it('should NOT remove sessions that have been touched within TTL', () => {
      fc.assert(
        fc.property(
          // Generate TTL between 1 second and 10 minutes
          fc.integer({ min: 1000, max: 600000 }),
          promptArbitrary,
          (ttlMs: number, prompt: string) => {
            // Arrange
            vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
            store = new SessionStore(ttlMs, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Act - Create session
            const session = store.create(prompt, undefined, sseWriter, eventEmitter);
            const sessionId = session.id;

            // Advance time to just before TTL expires
            vi.advanceTimersByTime(ttlMs - 100);

            // Touch the session to reset lastActivity
            store.touch(sessionId);

            // Advance time again (but not past TTL from the touch)
            vi.advanceTimersByTime(ttlMs - 100);

            // Run cleanup
            store.cleanup();

            // Assert - Session should still exist (touched recently)
            expect(store.get(sessionId)).toBeDefined();
            expect(store.size()).toBe(1);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.4**
     *
     * For any mix of expired and active sessions, cleanup() SHALL remove only
     * the expired sessions and preserve the active ones.
     */
    it('should remove only expired sessions when mixed with active sessions', () => {
      fc.assert(
        fc.property(
          // Generate TTL between 1 second and 5 minutes
          fc.integer({ min: 1000, max: 300000 }),
          // Generate number of sessions to expire (1-3)
          fc.integer({ min: 1, max: 3 }),
          // Generate number of sessions to keep active (1-3)
          fc.integer({ min: 1, max: 3 }),
          (ttlMs: number, expiredCount: number, activeCount: number) => {
            // Arrange
            vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
            store = new SessionStore(ttlMs, false);

            const expiredSessionIds: string[] = [];
            const activeSessionIds: string[] = [];

            // Create sessions that will expire
            for (let i = 0; i < expiredCount; i++) {
              const sseWriter = createMockSSEWriter();
              const eventEmitter = createMockEventEmitter();
              const session = store.create(`expired-${i}`, undefined, sseWriter, eventEmitter);
              expiredSessionIds.push(session.id);
            }

            // Advance time past TTL
            vi.advanceTimersByTime(ttlMs + 1);

            // Create sessions that will remain active (created after time advance)
            for (let i = 0; i < activeCount; i++) {
              const sseWriter = createMockSSEWriter();
              const eventEmitter = createMockEventEmitter();
              const session = store.create(`active-${i}`, undefined, sseWriter, eventEmitter);
              activeSessionIds.push(session.id);
            }

            // Verify all sessions exist before cleanup
            expect(store.size()).toBe(expiredCount + activeCount);

            // Run cleanup
            store.cleanup();

            // Assert - Only expired sessions should be removed
            for (const id of expiredSessionIds) {
              expect(store.get(id)).toBeUndefined();
            }

            // Assert - Active sessions should still exist
            for (const id of activeSessionIds) {
              expect(store.get(id)).toBeDefined();
            }

            // Assert - Store size should match active count
            expect(store.size()).toBe(activeCount);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 5.4**
     *
     * For any session that has activity (queueMessage, consumeMessages, updateStatus,
     * updateIteration), the lastActivity timestamp SHALL be updated, preventing
     * premature expiration.
     */
    it('should update lastActivity on various session operations', () => {
      fc.assert(
        fc.property(
          // Generate TTL between 1 second and 5 minutes
          fc.integer({ min: 1000, max: 300000 }),
          // Generate which operation to perform
          fc.constantFrom('queueMessage', 'consumeMessages', 'updateStatus', 'updateIteration'),
          promptArbitrary,
          (ttlMs: number, operation: string, prompt: string) => {
            // Arrange
            vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
            store = new SessionStore(ttlMs, false);
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter();

            // Create session
            const session = store.create(prompt, undefined, sseWriter, eventEmitter);
            const sessionId = session.id;

            // Advance time to just before TTL expires
            vi.advanceTimersByTime(ttlMs - 100);

            // Perform the operation (which should update lastActivity)
            switch (operation) {
              case 'queueMessage':
                store.queueMessage(sessionId, 'test message');
                break;
              case 'consumeMessages':
                store.consumeMessages(sessionId);
                break;
              case 'updateStatus':
                store.updateStatus(sessionId, 'active');
                break;
              case 'updateIteration':
                store.updateIteration(sessionId, 1);
                break;
            }

            // Advance time again (but not past TTL from the operation)
            vi.advanceTimersByTime(ttlMs - 100);

            // Run cleanup
            store.cleanup();

            // Assert - Session should still exist (activity updated lastActivity)
            expect(store.get(sessionId)).toBeDefined();
            expect(store.size()).toBe(1);

            // Cleanup
            store.destroy();
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
