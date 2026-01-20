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

// Mock the agent module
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

/**
 * Tests for GET /api/generate/session/:id endpoint
 * 
 * This endpoint supports reconnection by returning the current session state.
 * 
 * **Validates: Requirement 6.4**
 */
describe('GET /api/generate/session/:id', () => {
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

  describe('Session ID validation', () => {
    it('returns 400 for invalid session ID format', async () => {
      const response = await request(app)
        .get('/api/generate/session/invalid-id');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid session ID format');
    });

    it('returns 400 for non-UUID session ID', async () => {
      const response = await request(app)
        .get('/api/generate/session/12345');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid session ID format');
    });

    it('returns 400 for UUID v1 format (not v4)', async () => {
      // UUID v1 has different format in the third group (starts with 1, not 4)
      const response = await request(app)
        .get('/api/generate/session/550e8400-e29b-11d4-a716-446655440000');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid session ID format');
    });
  });

  describe('Session not found', () => {
    /**
     * **Validates: Requirement 6.4**
     * Tests that 404 is returned when session doesn't exist
     */
    it('returns 404 for non-existent session', async () => {
      const validUuid = '550e8400-e29b-41d4-a716-446655440000';

      const response = await request(app)
        .get(`/api/generate/session/${validUuid}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Session not found');
    });
  });

  describe('Session state retrieval', () => {
    /**
     * **Validates: Requirement 6.4**
     * Tests that session state is returned correctly for existing sessions
     */
    it('returns session state for existing active session', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: session.id,
        status: 'active',
        currentIteration: 0,
        pendingMessages: 0
      });
    });

    it('returns correct iteration count', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      // Update iteration
      sessionStore.updateIteration(session.id, 3);

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body.currentIteration).toBe(3);
    });

    it('returns correct pending message count', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      // Queue some messages
      sessionStore.queueMessage(session.id, 'Message 1');
      sessionStore.queueMessage(session.id, 'Message 2');

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body.pendingMessages).toBe(2);
    });

    it('returns correct status for completed session', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      // Update status to completed
      sessionStore.updateStatus(session.id, 'completed');

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('completed');
    });

    it('returns correct status for error session', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      // Update status to error
      sessionStore.updateStatus(session.id, 'error');

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('error');
    });

    it('returns correct status for abandoned session', async () => {
      // Create a mock session
      const mockRes = {
        setHeader: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        writableEnded: false
      } as unknown as express.Response;

      const sseWriter = new SSEWriter(mockRes);
      const eventEmitter = new StreamingEventEmitter('', sseWriter, () => []);

      const session = sessionStore.create(
        'Test prompt',
        undefined,
        sseWriter,
        eventEmitter
      );

      // Update status to abandoned
      sessionStore.updateStatus(session.id, 'abandoned');

      const response = await request(app)
        .get(`/api/generate/session/${session.id}`);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('abandoned');
    });
  });
});
