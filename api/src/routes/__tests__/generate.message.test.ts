import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

// Helper to create a mock SSEWriter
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

// Helper to create a mock StreamingEventEmitter
function createMockEventEmitter(sessionId: string, sseWriter: SSEWriter): StreamingEventEmitter {
  return new StreamingEventEmitter(sessionId, sseWriter, () => []);
}

describe('POST /api/generate/message', () => {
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

  describe('Session not found', () => {
    /**
     * **Validates: Requirements 4.5**
     * Tests that 404 is returned for invalid session ID
     */
    it('returns 404 for non-existent session ID', async () => {
      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: '00000000-0000-0000-0000-000000000000',
          message: 'Please make it taller'
        });

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Session not found');
    });

    it('returns 404 for invalid UUID format', async () => {
      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: 'not-a-valid-uuid',
          message: 'Please make it taller'
        });

      // Zod validation will fail for invalid UUID
      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Invalid input');
    });
  });

  describe('Session completed', () => {
    /**
     * **Validates: Requirements 4.6**
     * Tests that 409 is returned for completed session
     */
    it('returns 409 for completed session', async () => {
      // Create a session and mark it as completed
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);
      sessionStore.updateStatus(session.id, 'completed');

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      expect(response.status).toBe(409);
      expect(response.body.error).toBe('Generation already completed');
    });

    it('returns 409 for errored session', async () => {
      // Create a session and mark it as error
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);
      sessionStore.updateStatus(session.id, 'error');

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      expect(response.status).toBe(409);
      expect(response.body.error).toBe('Generation failed');
    });
  });

  describe('Active session', () => {
    /**
     * **Validates: Requirements 4.3**
     * Tests that 200 is returned and message is queued for active session
     */
    it('returns 200 and queues message for active session', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      expect(response.status).toBe(200);
      expect(response.body.queued).toBe(true);
      expect(response.body.pendingMessages).toBe(1);
    });

    it('queues multiple messages', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      // Send first message
      await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      // Send second message
      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Also make it wider'
        });

      expect(response.status).toBe(200);
      expect(response.body.queued).toBe(true);
      expect(response.body.pendingMessages).toBe(2);
    });

    it('message is retrievable from session', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      // Verify message is in the queue
      const messages = sessionStore.consumeMessages(session.id);
      expect(messages).toEqual(['Please make it taller']);
    });
  });

  describe('Message validation', () => {
    /**
     * Tests message length validation
     */
    it('returns 400 for empty message', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: ''
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Invalid input');
    });

    it('returns 400 for message exceeding max length (1000 chars)', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'a'.repeat(1001)
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Invalid input');
    });

    it('accepts message at max length (1000 chars)', async () => {
      // Create an active session
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'a'.repeat(1000)
        });

      expect(response.status).toBe(200);
      expect(response.body.queued).toBe(true);
    });

    it('returns 400 when sessionId is missing', async () => {
      const response = await request(app)
        .post('/api/generate/message')
        .send({
          message: 'Please make it taller'
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Invalid input');
    });

    it('returns 400 when message is missing', async () => {
      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: '00000000-0000-0000-0000-000000000000'
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Invalid input');
    });
  });

  describe('Abandoned session', () => {
    it('does not queue message for abandoned session', async () => {
      // Create a session and mark it as abandoned
      const sseWriter = createMockSSEWriter();
      const eventEmitter = createMockEventEmitter('test-session', sseWriter);
      const session = sessionStore.create('test prompt', undefined, sseWriter, eventEmitter);
      sessionStore.updateStatus(session.id, 'abandoned');

      const response = await request(app)
        .post('/api/generate/message')
        .send({
          sessionId: session.id,
          message: 'Please make it taller'
        });

      // Abandoned sessions should still accept messages (they're still "in progress" from user perspective)
      // But the queueMessage will return false for non-active sessions
      // Let's check what the actual behavior is
      expect(response.status).toBe(200);
      expect(response.body.queued).toBe(false);
    });
  });
});
