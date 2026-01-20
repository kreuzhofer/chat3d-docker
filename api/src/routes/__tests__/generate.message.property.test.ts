/**
 * Property-based tests for Message Injection Endpoint
 *
 * **Validates: Requirements 4.2, 4.3, 4.5, 4.6**
 *
 * Property 7: Message Injection Session Validation
 * For any message injection request, the system SHALL return: 404 if the session ID
 * does not exist, 409 if the session status is 'completed' or 'error', and 200 with
 * the message queued if the session is 'active'.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import express, { Express } from 'express';
import request from 'supertest';

// Mock the authenticate middleware to bypass JWT validation
vi.mock('../../middleware/auth', () => ({
  authenticate: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    // Set minimal user object for authentication
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).user = {
      id: 'test-user-id',
      email: 'test@example.com',
      role: 'USER',
      passwordHash: 'test-hash',
      createdAt: new Date(),
      updatedAt: new Date()
    };
    next();
  }
}));

// Mock the agent module (not used directly but needed for route import)
vi.mock('../../agent', () => ({
  generateWithAgent: vi.fn()
}));

// Mock the LLM service to avoid OpenAI API key requirement
vi.mock('../../services/llm', () => ({
  refineModelCode: vi.fn()
}));

import generateRoutes, { sessionStore } from '../generate';
import { SSEWriter } from '../../streaming/sseWriter';
import { StreamingEventEmitter } from '../../streaming/eventEmitter';
import { SessionStatus } from '../../streaming/types';

// ============================================================================
// Mock Helpers
// ============================================================================

/**
 * Create a mock SSEWriter for testing
 */
function createMockSSEWriter(): SSEWriter {
  const mockRes = {
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
    on: vi.fn()
  } as unknown as express.Response;

  return new SSEWriter(mockRes);
}

/**
 * Create a mock StreamingEventEmitter for testing
 */
function createMockEventEmitter(sessionId: string, sseWriter: SSEWriter): StreamingEventEmitter {
  return new StreamingEventEmitter(sessionId, sseWriter, () => []);
}

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate session states for message injection tests
 * Based on design doc specification
 */
const sessionStateArbitrary = fc.record({
  exists: fc.boolean(),
  status: fc.constantFrom('active', 'completed', 'error', 'abandoned') as fc.Arbitrary<SessionStatus>
});

/**
 * Generate valid message strings (1-100 chars, alphanumeric with spaces)
 */
const messageArbitrary = fc.string({ minLength: 1, maxLength: 100 })
  .filter(s => s.trim().length > 0 && /^[a-zA-Z0-9 ]+$/.test(s));

/**
 * Generate valid prompt strings for session creation
 */
const promptArbitrary = fc.string({ minLength: 1, maxLength: 200 })
  .filter(s => s.trim().length > 0 && /^[a-zA-Z0-9 ]+$/.test(s));

// ============================================================================
// Property Tests
// ============================================================================

describe('Message Injection Property Tests', () => {
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create Express app with the route
    app = express();
    app.use(express.json());
    app.use('/api/generate', generateRoutes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // Clean up any sessions created during tests
    sessionStore.destroy();
  });

  describe('Property 7: Message Injection Session Validation', () => {
    /**
     * **Validates: Requirements 4.2, 4.3, 4.5, 4.6**
     *
     * For any message injection request, the system SHALL return:
     * - 404 if the session ID does not exist
     * - 409 if the session status is 'completed' or 'error'
     * - 200 with the message queued if the session is 'active'
     */
    it('should return correct status codes based on session state', async () => {
      await fc.assert(
        fc.asyncProperty(
          sessionStateArbitrary,
          messageArbitrary,
          promptArbitrary,
          async (
            sessionState: { exists: boolean; status: SessionStatus },
            message: string,
            prompt: string
          ) => {
            // Arrange
            let sessionId: string;

            if (sessionState.exists) {
              // Create a real session with the specified status
              const sseWriter = createMockSSEWriter();
              const eventEmitter = createMockEventEmitter('test-session', sseWriter);
              const session = sessionStore.create(prompt, undefined, sseWriter, eventEmitter);
              sessionId = session.id;

              // Update status if not 'active' (sessions are created as 'active')
              if (sessionState.status !== 'active') {
                sessionStore.updateStatus(sessionId, sessionState.status);
              }
            } else {
              // Use a non-existent session ID
              sessionId = '00000000-0000-0000-0000-000000000000';
            }

            // Act
            const response = await request(app)
              .post('/api/generate/message')
              .send({
                sessionId,
                message
              });

            // Assert based on session state
            if (!sessionState.exists) {
              // Session does not exist -> 404
              expect(response.status).toBe(404);
              expect(response.body.error).toBe('Session not found');
            } else if (sessionState.status === 'completed') {
              // Session completed -> 409
              expect(response.status).toBe(409);
              expect(response.body.error).toBe('Generation already completed');
            } else if (sessionState.status === 'error') {
              // Session errored -> 409
              expect(response.status).toBe(409);
              expect(response.body.error).toBe('Generation failed');
            } else if (sessionState.status === 'active') {
              // Session active -> 200 with message queued
              expect(response.status).toBe(200);
              expect(response.body.queued).toBe(true);
              expect(typeof response.body.pendingMessages).toBe('number');
              expect(response.body.pendingMessages).toBeGreaterThanOrEqual(1);
            } else if (sessionState.status === 'abandoned') {
              // Session abandoned -> 200 but message not queued (per implementation)
              expect(response.status).toBe(200);
              expect(response.body.queued).toBe(false);
            }

            // Cleanup session for next iteration
            if (sessionState.exists) {
              sessionStore.remove(sessionId);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 4.3**
     *
     * For any active session, multiple messages SHALL be queued in order
     * and the pending message count SHALL increase accordingly.
     */
    it('should queue multiple messages for active sessions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(messageArbitrary, { minLength: 1, maxLength: 5 }),
          promptArbitrary,
          async (messages: string[], prompt: string) => {
            // Arrange - Create an active session
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter('test-session', sseWriter);
            const session = sessionStore.create(prompt, undefined, sseWriter, eventEmitter);

            // Act - Send all messages
            for (let i = 0; i < messages.length; i++) {
              const response = await request(app)
                .post('/api/generate/message')
                .send({
                  sessionId: session.id,
                  message: messages[i]
                });

              // Assert - Each message should be queued
              expect(response.status).toBe(200);
              expect(response.body.queued).toBe(true);
              expect(response.body.pendingMessages).toBe(i + 1);
            }

            // Verify all messages are in the queue
            const queuedMessages = sessionStore.consumeMessages(session.id);
            expect(queuedMessages).toEqual(messages);

            // Cleanup
            sessionStore.remove(session.id);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 4.5**
     *
     * For any non-existent session ID (valid UUID format), the system SHALL
     * return 404.
     */
    it('should return 404 for any non-existent session ID', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.uuid(),
          messageArbitrary,
          async (sessionId: string, message: string) => {
            // Act - Try to inject message to non-existent session
            const response = await request(app)
              .post('/api/generate/message')
              .send({
                sessionId,
                message
              });

            // Assert - Should always be 404 for non-existent sessions
            expect(response.status).toBe(404);
            expect(response.body.error).toBe('Session not found');
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 4.6**
     *
     * For any session that transitions from active to completed/error,
     * subsequent message injections SHALL return 409.
     */
    it('should return 409 after session transitions to terminal state', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('completed', 'error') as fc.Arbitrary<SessionStatus>,
          messageArbitrary,
          promptArbitrary,
          async (terminalStatus: SessionStatus, message: string, prompt: string) => {
            // Arrange - Create an active session
            const sseWriter = createMockSSEWriter();
            const eventEmitter = createMockEventEmitter('test-session', sseWriter);
            const session = sessionStore.create(prompt, undefined, sseWriter, eventEmitter);

            // First message should succeed (session is active)
            const firstResponse = await request(app)
              .post('/api/generate/message')
              .send({
                sessionId: session.id,
                message: 'First message'
              });
            expect(firstResponse.status).toBe(200);
            expect(firstResponse.body.queued).toBe(true);

            // Transition session to terminal state
            sessionStore.updateStatus(session.id, terminalStatus);

            // Act - Try to inject another message
            const response = await request(app)
              .post('/api/generate/message')
              .send({
                sessionId: session.id,
                message
              });

            // Assert - Should be 409 after terminal state
            expect(response.status).toBe(409);
            if (terminalStatus === 'completed') {
              expect(response.body.error).toBe('Generation already completed');
            } else {
              expect(response.body.error).toBe('Generation failed');
            }

            // Cleanup
            sessionStore.remove(session.id);
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
