import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { generateWithAgent, generateWithAgentStreaming } from '../agent';
import { refineModelCode } from '../services/llm';
import { parseParameters } from '../utils/parameters';
import { SSEWriter } from '../streaming/sseWriter';
import { SessionStore } from '../streaming/sessionStore';
import { StreamingEventEmitter } from '../streaming/eventEmitter';

const router = Router();

router.use(authenticate);

// Constants from design doc
const HEARTBEAT_INTERVAL_MS = 15000;      // 15 seconds between heartbeats (reduced from 30s)
const GENERATION_TIMEOUT_MS = 300000;     // 5 minutes max generation time
const POST_COMPLETION_KEEP_MS = 60000;    // 1 minute keep after completion

// Singleton session store for managing active generation sessions
export const sessionStore = new SessionStore();

// Custom validator for referenceUrl - accepts either full URL or relative path starting with /api/
const referenceUrlSchema = z.string().refine(
  (val) => {
    // Accept relative paths starting with /api/
    if (val.startsWith('/api/')) return true;
    // Accept full URLs
    try {
      new URL(val);
      return true;
    } catch {
      return false;
    }
  },
  { message: 'Must be a valid URL or a relative path starting with /api/' }
).optional();

const generateSchema = z.object({
  prompt: z.string().min(1).max(2000),
  referenceUrl: referenceUrlSchema
});

const refineSchema = z.object({
  code: z.string().min(1),
  prompt: z.string().min(1).max(2000)
});

const streamGenerateSchema = z.object({
  prompt: z.string().min(1).max(2000),
  referenceUrl: referenceUrlSchema
});

// Schema for message injection endpoint
// @see Requirement 4.1
const messageSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1).max(1000)
});

// POST /api/generate - Generate new model from prompt
router.post('/', async (req: Request, res: Response) => {
  try {
    const { prompt, referenceUrl } = generateSchema.parse(req.body);

    const result = await generateWithAgent(prompt, referenceUrl);
    const parameters = parseParameters(result.code);

    if (!result.validated) {
      return res.status(422).json({ 
        message: result.error || 'Code validation failed',
        code: result.code,
        parameters 
      });
    }

    res.json({ code: result.code, parameters });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    console.error('Generate error:', error);
    res.status(500).json({ message: 'Failed to generate model' });
  }
});

// POST /api/generate/refine - Modify existing code
router.post('/refine', async (req: Request, res: Response) => {
  try {
    const { code, prompt } = refineSchema.parse(req.body);

    const newCode = await refineModelCode(code, prompt);
    const parameters = parseParameters(newCode);

    res.json({ code: newCode, parameters });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    console.error('Refine error:', error);
    res.status(500).json({ message: 'Failed to refine model' });
  }
});

// Schema for GET stream endpoint (query params)
const streamGetSchema = z.object({
  prompt: z.string().min(1).max(2000),
  referenceUrl: referenceUrlSchema,
  token: z.string().optional() // Token passed via query for EventSource
});

// Shared stream handler for both GET and POST
async function handleStreamGeneration(
  req: Request,
  res: Response,
  prompt: string,
  referenceUrl: string | undefined
) {
  // Initialize SSE
  const sseWriter = new SSEWriter(res);
  sseWriter.initialize();

  // Create event emitter with message queue accessor
  let session: ReturnType<typeof sessionStore.create>;
  
  const eventEmitter = new StreamingEventEmitter(
    '',
    sseWriter,
    () => sessionStore.consumeMessages(session?.id ?? '')
  );

  // Create session
  session = sessionStore.create(prompt, referenceUrl, sseWriter, eventEmitter);

  // Send session event as the first event
  sseWriter.write({ 
    type: 'session', 
    sessionId: session.id, 
    timestamp: Date.now() 
  });

  // Start heartbeat interval
  const heartbeatInterval = setInterval(() => {
    if (sseWriter.isOpen()) {
      sseWriter.heartbeat();
    } else {
      clearInterval(heartbeatInterval);
    }
  }, HEARTBEAT_INTERVAL_MS);

  // Set up generation timeout
  const timeoutId = setTimeout(() => {
    if (session.status === 'active') {
      eventEmitter.emitError('Generation timeout - exceeded 5 minute limit', 'TIMEOUT');
      sessionStore.updateStatus(session.id, 'error');
      clearInterval(heartbeatInterval);
      sseWriter.close();
    }
  }, GENERATION_TIMEOUT_MS);

  // Handle client disconnect
  req.on('close', () => {
    clearInterval(heartbeatInterval);
    clearTimeout(timeoutId);
    if (session.status === 'active') {
      sessionStore.updateStatus(session.id, 'abandoned');
    }
  });

  try {
    // Use the streaming version of generateWithAgent for real-time events
    const result = await generateWithAgentStreaming(prompt, referenceUrl, eventEmitter);
    const parameters = parseParameters(result.code);

    if (result.validated) {
      eventEmitter.emitComplete(result.code, parameters, result.totalIterations, result.visualScore);
      sessionStore.updateStatus(session.id, 'completed');
    } else {
      eventEmitter.emitError(result.error || 'Code validation failed');
      sessionStore.updateStatus(session.id, 'error');
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    eventEmitter.emitError(errorMessage);
    sessionStore.updateStatus(session.id, 'error');
  } finally {
    clearInterval(heartbeatInterval);
    clearTimeout(timeoutId);
    sseWriter.close();
    setTimeout(() => sessionStore.remove(session.id), POST_COMPLETION_KEEP_MS);
  }
}

// GET /api/generate/stream - Generate model with SSE streaming (for EventSource)
// Token is passed via query param since EventSource doesn't support headers
router.get('/stream', async (req: Request, res: Response) => {
  try {
    const parsed = streamGetSchema.parse(req.query);
    await handleStreamGeneration(req, res, parsed.prompt, parsed.referenceUrl);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    return res.status(400).json({ message: 'Invalid input' });
  }
});

// POST /api/generate/stream - Generate model with SSE streaming
// @see Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6
router.post('/stream', async (req: Request, res: Response) => {
  try {
    const parsed = streamGenerateSchema.parse(req.body);
    await handleStreamGeneration(req, res, parsed.prompt, parsed.referenceUrl);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    return res.status(400).json({ message: 'Invalid input' });
  }
});

// GET /api/generate/session/:id - Get session state for reconnection support
// @see Requirement 6.4
router.get('/session/:id', async (req: Request, res: Response) => {
  const sessionId = req.params.id as string;

  // Validate session ID format (UUID v4)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(sessionId)) {
    return res.status(400).json({ error: 'Invalid session ID format' });
  }

  const state = sessionStore.getState(sessionId);

  if (!state) {
    return res.status(404).json({ error: 'Session not found' });
  }

  res.json(state);
});

// POST /api/generate/message - Inject a message into an active generation session
// @see Requirements 4.1, 4.2, 4.3, 4.5, 4.6
router.post('/message', async (req: Request, res: Response) => {
  try {
    const { sessionId, message } = messageSchema.parse(req.body);

    const session = sessionStore.get(sessionId);

    // @see Requirement 4.5 - Return 404 if session not found
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // @see Requirement 4.6 - Return 409 if generation already completed
    if (session.status === 'completed') {
      return res.status(409).json({ error: 'Generation already completed' });
    }

    // @see Requirement 4.6 - Return 409 if generation failed
    if (session.status === 'error') {
      return res.status(409).json({ error: 'Generation failed' });
    }

    // @see Requirement 4.3 - Queue message for agent
    const queued = sessionStore.queueMessage(sessionId, message);

    // Get updated session to return current pending message count
    const updatedSession = sessionStore.get(sessionId);
    const pendingMessages = updatedSession?.messageQueue.length ?? 0;

    res.json({ queued, pendingMessages });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    console.error('Message injection error:', error);
    res.status(500).json({ message: 'Failed to inject message' });
  }
});

export default router;
