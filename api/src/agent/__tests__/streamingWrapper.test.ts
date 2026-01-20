import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createStreamingAgentInvoker,
  wrapToolsWithEmitter,
  injectPendingMessages,
  emitThinkingPhase,
} from '../streamingWrapper';
import { StreamingEventEmitter } from '../../streaming/eventEmitter';
import { SSEWriter } from '../../streaming/types';

// Mock SSEWriter
function createMockSSEWriter(): SSEWriter {
  return {
    initialize: vi.fn(),
    write: vi.fn(),
    heartbeat: vi.fn(),
    close: vi.fn(),
    isOpen: vi.fn().mockReturnValue(true),
  };
}

// Mock StreamingEventEmitter
function createMockEmitter(pendingMessages: string[] = []): StreamingEventEmitter {
  const mockWriter = createMockSSEWriter();
  let messages = [...pendingMessages];
  
  const emitter = new StreamingEventEmitter(
    'test-session-id',
    mockWriter,
    () => {
      const result = [...messages];
      messages = [];
      return result;
    }
  );
  
  return emitter;
}

// Helper to create an async generator from events
async function* createMockStream(events: unknown[]) {
  for (const event of events) {
    yield event;
  }
}

// Mock Agent that uses stream() method
function createMockAgent(responseText: string = 'Test response', toolCalls: Array<{ name: string; input: Record<string, unknown> }> = []) {
  const events: unknown[] = [];
  
  // Add tool call events
  for (const toolCall of toolCalls) {
    events.push({
      type: 'beforeToolCallEvent',
      toolUse: {
        name: toolCall.name,
        input: toolCall.input,
      },
    });
  }
  
  // Add final result event
  events.push({
    type: 'agentResult',
    lastMessage: {
      content: [{ text: responseText }],
    },
  });
  
  return {
    stream: vi.fn().mockImplementation(() => createMockStream(events)),
    invoke: vi.fn().mockResolvedValue({
      lastMessage: {
        content: [{ text: responseText }],
      },
    }),
  };
}

describe('streamingWrapper', () => {
  describe('createStreamingAgentInvoker', () => {
    it('invokes the agent with the provided message', async () => {
      const mockAgent = createMockAgent();
      const emitter = createMockEmitter();
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      await invoker('Test prompt');
      
      expect(mockAgent.stream).toHaveBeenCalledWith(expect.stringContaining('Test prompt'));
    });

    it('extracts text from agent response', async () => {
      const mockAgent = createMockAgent('Generated code here');
      const emitter = createMockEmitter();
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      const result = await invoker('Test prompt');
      
      expect(result.text).toBe('Generated code here');
    });

    it('emits thinking event at start of reasoning', async () => {
      const mockAgent = createMockAgent();
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      await invoker('Test prompt');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Analyzing the request and planning approach...'
      );
    });

    it('does not emit thinking when emitThinking config is false', async () => {
      const mockAgent = createMockAgent();
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter, {
        emitThinking: false,
      });
      await invoker('Test prompt');
      
      expect(emitThinkingSpy).not.toHaveBeenCalled();
    });

    it('injects pending messages into the prompt', async () => {
      const mockAgent = createMockAgent();
      const emitter = createMockEmitter(['User feedback 1', 'User feedback 2']);
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      const result = await invoker('Test prompt');
      
      expect(mockAgent.stream).toHaveBeenCalledWith(
        expect.stringContaining('[User Message]: User feedback 1')
      );
      expect(mockAgent.stream).toHaveBeenCalledWith(
        expect.stringContaining('[User Message]: User feedback 2')
      );
      expect(result.messagesInjected).toBe(2);
    });

    it('does not check pending messages when config is false', async () => {
      const mockAgent = createMockAgent();
      const emitter = createMockEmitter(['Should not be injected']);
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter, {
        checkPendingMessages: false,
      });
      const result = await invoker('Test prompt');
      
      expect(mockAgent.stream).toHaveBeenCalledWith('Test prompt');
      expect(result.messagesInjected).toBe(0);
    });

    it('emits tool call events from stream events', async () => {
      const mockAgent = createMockAgent('Response', [
        { name: 'search_docs', input: { query: 'cylinder' } },
        { name: 'validate_code', input: { code: 'test code' } },
      ]);
      
      const emitter = createMockEmitter();
      const emitToolCallSpy = vi.spyOn(emitter, 'emitToolCall');
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      const result = await invoker('Test prompt');
      
      expect(emitToolCallSpy).toHaveBeenCalledWith('search_docs', { query: 'cylinder' });
      expect(emitToolCallSpy).toHaveBeenCalledWith('validate_code', { code: 'test code' });
      expect(result.toolCallCount).toBe(2);
    });

    it('does not emit tool calls when emitToolCalls config is false', async () => {
      const mockAgent = createMockAgent('Response', [
        { name: 'search_docs', input: { query: 'test' } },
      ]);
      
      const emitter = createMockEmitter();
      const emitToolCallSpy = vi.spyOn(emitter, 'emitToolCall');
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter, {
        emitToolCalls: false,
      });
      await invoker('Test prompt');
      
      expect(emitToolCallSpy).not.toHaveBeenCalled();
    });

    it('does not emit events when client is disconnected', async () => {
      const mockAgent = createMockAgent();
      const mockWriter = createMockSSEWriter();
      mockWriter.isOpen = vi.fn().mockReturnValue(false);
      
      const emitter = new StreamingEventEmitter(
        'test-session',
        mockWriter,
        () => []
      );
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      await invoker('Test prompt');
      
      expect(emitThinkingSpy).not.toHaveBeenCalled();
    });

    it('returns raw result from agent', async () => {
      const mockAgent = createMockAgent('Test');
      
      const emitter = createMockEmitter();
      const invoker = createStreamingAgentInvoker(mockAgent as any, emitter);
      const result = await invoker('Test prompt');
      
      expect(result.rawResult).toBeDefined();
      expect((result.rawResult as any).type).toBe('agentResult');
    });
  });

  describe('wrapToolsWithEmitter', () => {
    it('wraps tools to emit tool call events', async () => {
      const emitter = createMockEmitter();
      const emitToolCallSpy = vi.spyOn(emitter, 'emitToolCall');
      
      const originalCallback = vi.fn().mockResolvedValue({ result: 'success' });
      const tools = [
        {
          name: 'test_tool',
          callback: originalCallback,
        },
      ];
      
      const wrappedTools = wrapToolsWithEmitter(tools, emitter);
      await wrappedTools[0].callback({ param: 'value' });
      
      expect(emitToolCallSpy).toHaveBeenCalledWith('test_tool', { param: 'value' });
      expect(originalCallback).toHaveBeenCalledWith({ param: 'value' });
    });

    it('preserves original tool properties', () => {
      const emitter = createMockEmitter();
      
      const tools = [
        {
          name: 'my_tool',
          description: 'A test tool',
          callback: vi.fn(),
        },
      ];
      
      const wrappedTools = wrapToolsWithEmitter(tools as any, emitter);
      
      expect(wrappedTools[0].name).toBe('my_tool');
      expect((wrappedTools[0] as any).description).toBe('A test tool');
    });

    it('handles undefined input gracefully', async () => {
      const emitter = createMockEmitter();
      const emitToolCallSpy = vi.spyOn(emitter, 'emitToolCall');
      
      const tools = [
        {
          name: 'no_input_tool',
          callback: vi.fn().mockResolvedValue({}),
        },
      ];
      
      const wrappedTools = wrapToolsWithEmitter(tools, emitter);
      await wrappedTools[0].callback();
      
      expect(emitToolCallSpy).toHaveBeenCalledWith('no_input_tool', {});
    });

    it('does not emit when client is disconnected', async () => {
      const mockWriter = createMockSSEWriter();
      mockWriter.isOpen = vi.fn().mockReturnValue(false);
      
      const emitter = new StreamingEventEmitter(
        'test-session',
        mockWriter,
        () => []
      );
      const emitToolCallSpy = vi.spyOn(emitter, 'emitToolCall');
      
      const tools = [
        {
          name: 'test_tool',
          callback: vi.fn().mockResolvedValue({}),
        },
      ];
      
      const wrappedTools = wrapToolsWithEmitter(tools, emitter);
      await wrappedTools[0].callback({ test: true });
      
      expect(emitToolCallSpy).not.toHaveBeenCalled();
    });
  });

  describe('injectPendingMessages', () => {
    it('returns original context when no pending messages', () => {
      const emitter = createMockEmitter([]);
      const result = injectPendingMessages(emitter, 'Original context');
      
      expect(result.context).toBe('Original context');
      expect(result.messagesInjected).toBe(0);
    });

    it('prepends user messages to context', () => {
      const emitter = createMockEmitter(['Fix the height', 'Make it wider']);
      const result = injectPendingMessages(emitter, 'Original context');
      
      expect(result.context).toContain('[User Feedback 1]: Fix the height');
      expect(result.context).toContain('[User Feedback 2]: Make it wider');
      expect(result.context).toContain('Original context');
      expect(result.messagesInjected).toBe(2);
    });

    it('includes instruction to consider feedback', () => {
      const emitter = createMockEmitter(['Some feedback']);
      const result = injectPendingMessages(emitter, 'Context');
      
      expect(result.context).toContain('Please consider this feedback');
    });
  });

  describe('emitThinkingPhase', () => {
    it('emits thinking event for analyzing phase', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'analyzing');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Analyzing the request and understanding requirements...'
      );
    });

    it('emits thinking event for planning phase', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'planning');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Planning the approach and selecting appropriate techniques...'
      );
    });

    it('emits thinking event for generating phase', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'generating');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Generating build123d code based on the plan...'
      );
    });

    it('emits thinking event for validating phase', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'validating');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Validating the generated code for correctness...'
      );
    });

    it('emits thinking event for refining phase', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'refining');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Refining the code based on feedback...'
      );
    });

    it('appends details to phase message', () => {
      const emitter = createMockEmitter();
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'validating', 'Iteration 3 of 10');
      
      expect(emitThinkingSpy).toHaveBeenCalledWith(
        'Validating the generated code for correctness... Iteration 3 of 10'
      );
    });

    it('does not emit when client is disconnected', () => {
      const mockWriter = createMockSSEWriter();
      mockWriter.isOpen = vi.fn().mockReturnValue(false);
      
      const emitter = new StreamingEventEmitter(
        'test-session',
        mockWriter,
        () => []
      );
      const emitThinkingSpy = vi.spyOn(emitter, 'emitThinking');
      
      emitThinkingPhase(emitter, 'analyzing');
      
      expect(emitThinkingSpy).not.toHaveBeenCalled();
    });
  });
});
