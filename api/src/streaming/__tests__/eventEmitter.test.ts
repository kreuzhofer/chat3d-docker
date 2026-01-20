/**
 * Unit tests for StreamingEventEmitter class
 *
 * Tests the event emission methods, message queue access,
 * and client connection status checking.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StreamingEventEmitter } from '../eventEmitter';
import {
  SSEWriter,
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  CompleteEvent,
  ErrorEvent,
} from '../types';

// Mock SSEWriter
function createMockSSEWriter(): {
  writer: SSEWriter;
  writtenEvents: unknown[];
  isOpenValue: boolean;
  setIsOpen: (value: boolean) => void;
} {
  const writtenEvents: unknown[] = [];
  let isOpenValue = true;

  const writer: SSEWriter = {
    initialize: vi.fn(),
    write: vi.fn((event: unknown) => {
      writtenEvents.push(event);
    }),
    heartbeat: vi.fn(),
    close: vi.fn(),
    isOpen: vi.fn(() => isOpenValue),
  };

  return {
    writer,
    writtenEvents,
    isOpenValue,
    setIsOpen: (value: boolean) => {
      isOpenValue = value;
      (writer.isOpen as ReturnType<typeof vi.fn>).mockReturnValue(value);
    },
  };
}

describe('StreamingEventEmitter', () => {
  let mockWriter: ReturnType<typeof createMockSSEWriter>;
  let messageQueue: string[];
  let emitter: StreamingEventEmitter;
  const sessionId = 'test-session-123';

  beforeEach(() => {
    mockWriter = createMockSSEWriter();
    messageQueue = [];
    emitter = new StreamingEventEmitter(
      sessionId,
      mockWriter.writer,
      () => messageQueue
    );
  });

  describe('emitThinking', () => {
    it('should write thinking event to SSEWriter', () => {
      const message = 'Analyzing the prompt...';

      emitter.emitThinking(message);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as ThinkingEvent;
      expect(event.type).toBe('thinking');
      expect(event.message).toBe(message);
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should emit thinking event on EventEmitter', () => {
      const message = 'Analyzing the prompt...';
      const eventHandler = vi.fn();
      emitter.on('thinking', eventHandler);

      emitter.emitThinking(message);

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'thinking',
          message,
        })
      );
    });
  });

  describe('emitToolCall', () => {
    it('should write tool_call event to SSEWriter', () => {
      const tool = 'search_docs';
      const input = { query: 'cylinder' };

      emitter.emitToolCall(tool, input);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as ToolCallEvent;
      expect(event.type).toBe('tool_call');
      expect(event.tool).toBe(tool);
      expect(event.input).toEqual(input);
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should emit tool_call event on EventEmitter', () => {
      const tool = 'render_model';
      const input = { code: 'from build123d import *' };
      const eventHandler = vi.fn();
      emitter.on('tool_call', eventHandler);

      emitter.emitToolCall(tool, input);

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'tool_call',
          tool,
          input,
        })
      );
    });

    it('should handle complex nested input objects', () => {
      const tool = 'complex_tool';
      const input = {
        nested: { deep: { value: [1, 2, 3] } },
        array: ['a', 'b'],
      };

      emitter.emitToolCall(tool, input);

      const event = mockWriter.writtenEvents[0] as ToolCallEvent;
      expect(event.input).toEqual(input);
    });
  });

  describe('emitIteration', () => {
    it('should write iteration event to SSEWriter', () => {
      const data = {
        number: 1,
        code: 'from build123d import *',
        validation: { success: true },
      };

      emitter.emitIteration(data);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as IterationEvent;
      expect(event.type).toBe('iteration');
      expect(event.number).toBe(1);
      expect(event.code).toBe(data.code);
      expect(event.validation).toEqual({ success: true });
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should include visual evaluation when provided', () => {
      const data = {
        number: 2,
        code: 'from build123d import *',
        validation: { success: true },
        visual: {
          score: 7,
          issues: ['proportions off'],
          suggestions: ['increase height'],
          looksCorrect: false,
        },
      };

      emitter.emitIteration(data);

      const event = mockWriter.writtenEvents[0] as IterationEvent;
      expect(event.visual).toEqual(data.visual);
    });

    it('should include validation error when present', () => {
      const data = {
        number: 1,
        code: 'invalid code',
        validation: { success: false, error: 'Syntax error on line 5' },
      };

      emitter.emitIteration(data);

      const event = mockWriter.writtenEvents[0] as IterationEvent;
      expect(event.validation.success).toBe(false);
      expect(event.validation.error).toBe('Syntax error on line 5');
    });

    it('should emit iteration event on EventEmitter', () => {
      const data = {
        number: 1,
        code: 'from build123d import *',
        validation: { success: true },
      };
      const eventHandler = vi.fn();
      emitter.on('iteration', eventHandler);

      emitter.emitIteration(data);

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'iteration',
          number: 1,
        })
      );
    });
  });

  describe('emitImage', () => {
    it('should write image event to SSEWriter', () => {
      const angle = 'front';
      const content = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

      emitter.emitImage(angle, content);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as ImageEvent;
      expect(event.type).toBe('image');
      expect(event.angle).toBe(angle);
      expect(event.content).toBe(content);
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should emit image event on EventEmitter', () => {
      const angle = 'iso';
      const content = 'base64content';
      const eventHandler = vi.fn();
      emitter.on('image', eventHandler);

      emitter.emitImage(angle, content);

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'image',
          angle,
          content,
        })
      );
    });

    it('should handle different angle values', () => {
      const angles = ['front', 'side', 'top', 'iso'];

      angles.forEach((angle) => {
        emitter.emitImage(angle, 'content');
      });

      expect(mockWriter.writtenEvents).toHaveLength(4);
      angles.forEach((angle, index) => {
        const event = mockWriter.writtenEvents[index] as ImageEvent;
        expect(event.angle).toBe(angle);
      });
    });
  });

  describe('emitComplete', () => {
    it('should write complete event to SSEWriter', () => {
      const code = 'from build123d import *\n# Final code';
      const parameters = [
        { name: 'height', value: 10, unit: 'mm', min: 1, max: 100, step: 1 },
      ];
      const totalIterations = 3;

      emitter.emitComplete(code, parameters, totalIterations);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as CompleteEvent;
      expect(event.type).toBe('complete');
      expect(event.code).toBe(code);
      expect(event.parameters).toEqual(parameters);
      expect(event.totalIterations).toBe(totalIterations);
      expect(event.finalScore).toBeUndefined();
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should include finalScore when provided', () => {
      const code = 'from build123d import *';
      const parameters: { name: string; value: number; unit: string; min: number; max: number; step: number }[] = [];
      const totalIterations = 5;
      const finalScore = 8;

      emitter.emitComplete(code, parameters, totalIterations, finalScore);

      const event = mockWriter.writtenEvents[0] as CompleteEvent;
      expect(event.finalScore).toBe(8);
    });

    it('should emit complete event on EventEmitter', () => {
      const eventHandler = vi.fn();
      emitter.on('complete', eventHandler);

      emitter.emitComplete('code', [], 1);

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'complete',
        })
      );
    });
  });

  describe('emitError', () => {
    it('should write error event to SSEWriter', () => {
      const message = 'Generation timeout';

      emitter.emitError(message);

      expect(mockWriter.writtenEvents).toHaveLength(1);
      const event = mockWriter.writtenEvents[0] as ErrorEvent;
      expect(event.type).toBe('error');
      expect(event.message).toBe(message);
      expect(event.code).toBeUndefined();
      expect(event.timestamp).toBeGreaterThan(0);
    });

    it('should include error code when provided', () => {
      const message = 'Generation timeout';
      const code = 'TIMEOUT';

      emitter.emitError(message, code);

      const event = mockWriter.writtenEvents[0] as ErrorEvent;
      expect(event.code).toBe(code);
    });

    it('should emit streamError event on EventEmitter', () => {
      // Note: We use 'streamError' instead of 'error' to avoid Node's
      // special handling of 'error' events (which throws if no listener)
      const eventHandler = vi.fn();
      emitter.on('streamError', eventHandler);

      emitter.emitError('Test error', 'TEST_CODE');

      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          message: 'Test error',
          code: 'TEST_CODE',
        })
      );
    });
  });

  describe('getPendingMessages', () => {
    it('should return messages from the queue', () => {
      messageQueue.push('First message');
      messageQueue.push('Second message');

      const messages = emitter.getPendingMessages();

      expect(messages).toEqual(['First message', 'Second message']);
    });

    it('should return empty array when no messages', () => {
      const messages = emitter.getPendingMessages();

      expect(messages).toEqual([]);
    });

    it('should return current state of message queue', () => {
      // Initially empty
      expect(emitter.getPendingMessages()).toEqual([]);

      // Add a message
      messageQueue.push('New message');
      expect(emitter.getPendingMessages()).toEqual(['New message']);

      // Add another
      messageQueue.push('Another message');
      expect(emitter.getPendingMessages()).toEqual(['New message', 'Another message']);
    });
  });

  describe('isClientConnected', () => {
    it('should delegate to SSEWriter.isOpen()', () => {
      mockWriter.setIsOpen(true);
      expect(emitter.isClientConnected()).toBe(true);

      mockWriter.setIsOpen(false);
      expect(emitter.isClientConnected()).toBe(false);
    });

    it('should return true when connection is open', () => {
      mockWriter.setIsOpen(true);

      expect(emitter.isClientConnected()).toBe(true);
      expect(mockWriter.writer.isOpen).toHaveBeenCalled();
    });

    it('should return false when connection is closed', () => {
      mockWriter.setIsOpen(false);

      expect(emitter.isClientConnected()).toBe(false);
    });
  });

  describe('getSessionId', () => {
    it('should return the session ID', () => {
      expect(emitter.getSessionId()).toBe(sessionId);
    });
  });

  describe('event ordering', () => {
    it('should emit events in the order they are called', () => {
      emitter.emitThinking('Thinking...');
      emitter.emitToolCall('tool1', {});
      emitter.emitIteration({ number: 1, code: 'code', validation: { success: true } });
      emitter.emitImage('front', 'content');
      emitter.emitComplete('final', [], 1);

      expect(mockWriter.writtenEvents).toHaveLength(5);
      expect((mockWriter.writtenEvents[0] as ThinkingEvent).type).toBe('thinking');
      expect((mockWriter.writtenEvents[1] as ToolCallEvent).type).toBe('tool_call');
      expect((mockWriter.writtenEvents[2] as IterationEvent).type).toBe('iteration');
      expect((mockWriter.writtenEvents[3] as ImageEvent).type).toBe('image');
      expect((mockWriter.writtenEvents[4] as CompleteEvent).type).toBe('complete');
    });

    it('should preserve timestamps in increasing order', async () => {
      emitter.emitThinking('First');
      // Small delay to ensure different timestamps
      await new Promise((resolve) => setTimeout(resolve, 5));
      emitter.emitThinking('Second');

      const first = mockWriter.writtenEvents[0] as ThinkingEvent;
      const second = mockWriter.writtenEvents[1] as ThinkingEvent;

      expect(second.timestamp).toBeGreaterThanOrEqual(first.timestamp);
    });
  });
});
