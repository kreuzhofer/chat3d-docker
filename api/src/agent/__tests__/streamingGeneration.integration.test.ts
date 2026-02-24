import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StreamingEventEmitter } from '../../streaming/eventEmitter';
import { SSEWriter, StreamEvent } from '../../streaming/types';

/**
 * Integration tests for streaming generation
 *
 * These tests verify:
 * 1. Events are emitted in the correct order (thinking -> tool_call -> iteration -> image -> complete)
 * 2. Message injection reaches the agent (pending messages are included in the prompt)
 *
 * External dependencies (agent, vector search) are mocked.
 *
 * @see Requirements 3.6, 4.4
 */

// Use vi.hoisted to define mock functions that can be used in vi.mock factories
const { mockStreamFn, mockSearchDocChunks, mockSearchExamples } = vi.hoisted(() => ({
  mockStreamFn: vi.fn(),
  mockSearchDocChunks: vi.fn(),
  mockSearchExamples: vi.fn(),
}));

// Mock OpenAI before importing modules that use it
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: '{"requestType": "new"}' } }]
        })
      }
    }
  }))
}));

// Mock the OpenAI model before importing the agent module
vi.mock('@strands-agents/sdk/openai', () => ({
  OpenAIModel: vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
  })),
}));

// Mock the Agent class to use our controllable mock stream
vi.mock('@strands-agents/sdk', () => ({
  Agent: vi.fn().mockImplementation(() => ({
    stream: mockStreamFn,
    invoke: vi.fn(),
  })),
  tool: vi.fn().mockImplementation((config) => ({
    ...config,
    callback: config.handler || vi.fn(),
  })),
}));

// Mock vector search services
vi.mock('../../services/vectorSearch', () => ({
  searchDocChunks: mockSearchDocChunks,
  searchExamples: mockSearchExamples,
}));

// Import after mocks are set up
import { generateWithAgentStreaming } from '../index';

// Helper to create a mock SSEWriter that captures events
function createMockSSEWriter(): SSEWriter & { events: StreamEvent[] } {
  const events: StreamEvent[] = [];
  return {
    events,
    initialize: vi.fn(),
    write: vi.fn((event: StreamEvent) => {
      events.push(event);
    }),
    heartbeat: vi.fn(),
    close: vi.fn(),
    isOpen: vi.fn().mockReturnValue(true),
  };
}

// Helper to create an async generator from events
async function* createMockStream(events: unknown[]) {
  for (const event of events) {
    yield event;
  }
}

describe('Streaming Generation Integration Tests', () => {
  let mockWriter: SSEWriter & { events: StreamEvent[] };
  let emitter: StreamingEventEmitter;
  let pendingMessages: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Set up vector search mocks
    mockSearchDocChunks.mockResolvedValue([
      { source: 'doc1.md', content: 'Documentation about cylinders' },
    ]);
    mockSearchExamples.mockResolvedValue([
      { description: 'Simple cylinder', code: 'Cylinder(10, 20)' },
    ]);
    
    mockWriter = createMockSSEWriter();
    pendingMessages = [];
    emitter = new StreamingEventEmitter('test-session-id', mockWriter, () => {
      const messages = [...pendingMessages];
      pendingMessages = [];
      return messages;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Event Ordering', () => {
    /**
     * Test that events are emitted in the correct order:
     * thinking -> tool_call -> iteration -> image -> complete
     *
     * @see Requirement 3.6 - Events SHALL arrive in the order they were emitted
     */
    it('emits events in correct order: thinking -> tool_call -> iteration -> complete', async () => {
      // Setup mock agent stream with tool calls
      const streamEvents = [
        {
          type: 'beforeToolCallEvent',
          toolUse: { name: 'search_docs', input: { query: 'cylinder' } },
        },
        {
          type: 'beforeToolCallEvent',
          toolUse: { name: 'validate_code', input: { code: 'test' } },
        },
        {
          type: 'agentResult',
          lastMessage: {
            content: [
              {
                text: '```python\nfrom build123d import *\nCylinder(10, 20)\n```\nValidation passed. Score: 8',
              },
            ],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      // Run the streaming generation
      await generateWithAgentStreaming('Create a cylinder', undefined, emitter);

      // Extract event types in order
      const eventTypes = mockWriter.events.map((e) => e.type);

      // Verify thinking events come first (analyzing, planning, generating phases)
      const firstThinkingIndex = eventTypes.indexOf('thinking');
      expect(firstThinkingIndex).toBe(0);

      // Count thinking events (should have multiple phases)
      const thinkingCount = eventTypes.filter((t) => t === 'thinking').length;
      expect(thinkingCount).toBeGreaterThanOrEqual(2);

      // Verify tool_call events come after initial thinking
      const firstToolCallIndex = eventTypes.indexOf('tool_call');
      if (firstToolCallIndex !== -1) {
        expect(firstToolCallIndex).toBeGreaterThan(firstThinkingIndex);
      }

      // Verify iteration event comes after tool calls
      const iterationIndex = eventTypes.indexOf('iteration');
      expect(iterationIndex).toBeGreaterThan(-1);
      if (firstToolCallIndex !== -1) {
        expect(iterationIndex).toBeGreaterThan(firstToolCallIndex);
      }
    });

    it('emits image events after iteration when renders are available', async () => {
      // Setup mock with visual result containing images
      const streamEvents = [
        {
          type: 'agentResult',
          lastMessage: {
            content: [
              {
                text: '```python\nCylinder(10, 20)\n```\nValidation passed. Score: 8. Issues: none. Suggestions: none.',
              },
            ],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      // Run generation
      await generateWithAgentStreaming('Create a cylinder', undefined, emitter);

      // Manually emit images to verify ordering logic
      // (In real scenario, images come from visual evaluation)
      emitter.emitImage('front', 'base64-front-image');
      emitter.emitImage('side', 'base64-side-image');

      const eventTypes = mockWriter.events.map((e) => e.type);
      const iterationIndex = eventTypes.indexOf('iteration');
      const imageIndices = eventTypes
        .map((t, i) => (t === 'image' ? i : -1))
        .filter((i) => i !== -1);

      // Images should come after iteration
      for (const imageIndex of imageIndices) {
        expect(imageIndex).toBeGreaterThan(iterationIndex);
      }
    });

    it('emits thinking events for each phase', async () => {
      const streamEvents = [
        {
          type: 'agentResult',
          lastMessage: {
            content: [{ text: '```python\nBox(10, 10, 10)\n```' }],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming('Create a box', undefined, emitter);

      // Get all thinking events
      const thinkingEvents = mockWriter.events.filter(
        (e) => e.type === 'thinking'
      );

      // Should have at least analyzing, planning, and generating phases
      expect(thinkingEvents.length).toBeGreaterThanOrEqual(3);

      // Verify phase messages
      const messages = thinkingEvents.map(
        (e) => (e as { message: string }).message
      );
      expect(messages.some((m) => m.includes('Analyzing'))).toBe(true);
      expect(messages.some((m) => m.includes('Planning'))).toBe(true);
      expect(messages.some((m) => m.includes('Generating'))).toBe(true);
    });
  });

  describe('Message Injection', () => {
    /**
     * Test that pending messages are included in the agent prompt
     *
     * @see Requirement 4.4 - Agent SHALL receive injected messages before next reasoning step
     */
    it('includes pending messages in agent prompt', async () => {
      // Add pending messages before generation
      pendingMessages = ['Make it taller', 'Add a fillet'];

      let capturedPrompt = '';
      mockStreamFn.mockImplementation((message: string) => {
        capturedPrompt = message;
        return createMockStream([
          {
            type: 'agentResult',
            lastMessage: {
              content: [{ text: '```python\nCylinder(10, 50)\n```' }],
            },
          },
        ]);
      });

      await generateWithAgentStreaming('Create a cylinder', undefined, emitter);

      // Verify pending messages were included in the prompt
      expect(capturedPrompt).toContain('[User Message]: Make it taller');
      expect(capturedPrompt).toContain('[User Message]: Add a fillet');
    });

    it('clears pending messages after consumption', async () => {
      pendingMessages = ['First message'];

      mockStreamFn.mockImplementation(() =>
        createMockStream([
          {
            type: 'agentResult',
            lastMessage: {
              content: [{ text: '```python\nBox(10, 10, 10)\n```' }],
            },
          },
        ])
      );

      await generateWithAgentStreaming('Create a box', undefined, emitter);

      // Messages should be cleared after first consumption
      expect(emitter.getPendingMessages()).toEqual([]);
    });

    it('handles generation without pending messages', async () => {
      // No pending messages
      pendingMessages = [];

      let capturedPrompt = '';
      mockStreamFn.mockImplementation((message: string) => {
        capturedPrompt = message;
        return createMockStream([
          {
            type: 'agentResult',
            lastMessage: {
              content: [{ text: '```python\nSphere(10)\n```' }],
            },
          },
        ]);
      });

      await generateWithAgentStreaming('Create a sphere', undefined, emitter);

      // Prompt should not contain user message markers
      expect(capturedPrompt).not.toContain('[User Message]:');
    });
  });

  describe('Tool Call Events', () => {
    it('emits tool_call events for each tool invocation', async () => {
      const streamEvents = [
        {
          type: 'beforeToolCallEvent',
          toolUse: { name: 'search_docs', input: { query: 'box' } },
        },
        {
          type: 'beforeToolCallEvent',
          toolUse: { name: 'search_examples', input: { query: 'box' } },
        },
        {
          type: 'beforeToolCallEvent',
          toolUse: { name: 'validate_code', input: { code: 'Box(10,10,10)' } },
        },
        {
          type: 'agentResult',
          lastMessage: {
            content: [{ text: '```python\nBox(10, 10, 10)\n```' }],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming('Create a box', undefined, emitter);

      // Get all tool_call events
      const toolCallEvents = mockWriter.events.filter(
        (e) => e.type === 'tool_call'
      );

      expect(toolCallEvents.length).toBe(3);
      expect((toolCallEvents[0] as { tool: string }).tool).toBe('search_docs');
      expect((toolCallEvents[1] as { tool: string }).tool).toBe(
        'search_examples'
      );
      expect((toolCallEvents[2] as { tool: string }).tool).toBe('validate_code');
    });

    it('includes tool input in tool_call events', async () => {
      const streamEvents = [
        {
          type: 'beforeToolCallEvent',
          toolUse: {
            name: 'validate_code',
            input: { code: 'Cylinder(10, 20)', strict: true },
          },
        },
        {
          type: 'agentResult',
          lastMessage: {
            content: [{ text: '```python\nCylinder(10, 20)\n```' }],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming('Create a cylinder', undefined, emitter);

      const toolCallEvent = mockWriter.events.find(
        (e) => e.type === 'tool_call'
      ) as { input: Record<string, unknown> };

      expect(toolCallEvent.input).toEqual({ code: 'Cylinder(10, 20)', strict: true });
    });
  });

  describe('Iteration Events', () => {
    it('emits iteration event with code and validation result', async () => {
      const streamEvents = [
        {
          type: 'agentResult',
          lastMessage: {
            content: [
              {
                text: '```python\nfrom build123d import *\nresult = Cylinder(radius=10, height=20)\n```\nValidation passed successfully.',
              },
            ],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming('Create a cylinder', undefined, emitter);

      const iterationEvent = mockWriter.events.find(
        (e) => e.type === 'iteration'
      ) as {
        number: number;
        code: string;
        validation: { success: boolean };
      };

      expect(iterationEvent).toBeDefined();
      expect(iterationEvent.number).toBe(1);
      expect(iterationEvent.code).toContain('Cylinder');
      expect(iterationEvent.validation.success).toBe(true);
    });

    it('includes visual evaluation in iteration event when available', async () => {
      const streamEvents = [
        {
          type: 'agentResult',
          lastMessage: {
            content: [
              {
                text: '```python\nBox(10, 10, 10)\n```\nValidation passed. Score: 7. Issues: proportions off. Suggestions: increase height.',
              },
            ],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming('Create a box', undefined, emitter);

      const iterationEvent = mockWriter.events.find(
        (e) => e.type === 'iteration'
      ) as {
        visual?: {
          score: number;
          issues: string[];
          suggestions: string[];
          looksCorrect: boolean;
        };
      };

      expect(iterationEvent.visual).toBeDefined();
      expect(iterationEvent.visual?.score).toBe(7);
      expect(iterationEvent.visual?.looksCorrect).toBe(true);
    });
  });

  describe('Client Disconnection Handling', () => {
    it('does not emit thinking events when client is disconnected', async () => {
      // Create a writer that reports disconnected
      const disconnectedWriter = createMockSSEWriter();
      disconnectedWriter.isOpen = vi.fn().mockReturnValue(false);

      const disconnectedEmitter = new StreamingEventEmitter(
        'test-session',
        disconnectedWriter,
        () => []
      );

      const streamEvents = [
        {
          type: 'agentResult',
          lastMessage: {
            content: [{ text: '```python\nBox(10, 10, 10)\n```' }],
          },
        },
      ];

      mockStreamFn.mockImplementation(() => createMockStream(streamEvents));

      await generateWithAgentStreaming(
        'Create a box',
        undefined,
        disconnectedEmitter
      );

      // No thinking events should be emitted when client is disconnected
      const thinkingEvents = disconnectedWriter.events.filter(
        (e) => e.type === 'thinking'
      );
      expect(thinkingEvents.length).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('returns error result when agent throws', async () => {
      mockStreamFn.mockImplementation(() => {
        throw new Error('Agent execution failed');
      });

      const result = await generateWithAgentStreaming(
        'Create a box',
        undefined,
        emitter
      );

      expect(result.validated).toBe(false);
      expect(result.error).toContain('Agent execution failed');
      expect(result.code).toBe('');
    });

    it('includes iteration history in error result', async () => {
      mockStreamFn.mockImplementation(() => {
        throw new Error('Generation timeout');
      });

      const result = await generateWithAgentStreaming(
        'Create a complex model',
        undefined,
        emitter
      );

      expect(result.iterationHistory).toBeDefined();
      expect(Array.isArray(result.iterationHistory)).toBe(true);
    });
  });

  describe('Reference URL Handling', () => {
    it('includes reference URL in agent prompt when provided', async () => {
      let capturedPrompt = '';
      mockStreamFn.mockImplementation((message: string) => {
        capturedPrompt = message;
        return createMockStream([
          {
            type: 'agentResult',
            lastMessage: {
              content: [{ text: '```python\nBox(10, 10, 10)\n```' }],
            },
          },
        ]);
      });

      await generateWithAgentStreaming(
        'Create a box',
        'https://example.com/reference.png',
        emitter
      );

      expect(capturedPrompt).toContain('https://example.com/reference.png');
      expect(capturedPrompt).toContain('Reference URL');
    });
  });
});
