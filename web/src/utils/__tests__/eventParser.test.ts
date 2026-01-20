/**
 * Event Parser Unit Tests
 *
 * Tests for the event parser utility that converts SSE stream events
 * to ChatMessage objects for display in the chat UI.
 *
 * @see Requirements 3.2
 */

import { describe, it, expect, vi } from 'vitest';
import {
  parseStreamEvent,
  createUserMessage,
  generateMessageId,
} from '../eventParser';
import {
  SessionEvent,
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  CompleteEvent,
  ErrorEvent,
} from '../../api/types';

describe('eventParser', () => {
  // Use a fixed timestamp for predictable tests
  const fixedTimestamp = 1700000000000;

  describe('generateMessageId', () => {
    it('generates unique IDs', () => {
      const id1 = generateMessageId();
      const id2 = generateMessageId();

      expect(id1).not.toBe(id2);
    });

    it('generates IDs with correct format', () => {
      const id = generateMessageId();

      expect(id).toMatch(/^msg-\d+-[a-z0-9]+$/);
    });

    it('includes timestamp in ID', () => {
      const before = Date.now();
      const id = generateMessageId();
      const after = Date.now();

      // Extract timestamp from ID
      const timestampStr = id.split('-')[1];
      const timestamp = parseInt(timestampStr, 10);

      expect(timestamp).toBeGreaterThanOrEqual(before);
      expect(timestamp).toBeLessThanOrEqual(after);
    });
  });

  describe('createUserMessage', () => {
    it('creates a user message with correct type', () => {
      const message = createUserMessage('Hello, world!');

      expect(message.type).toBe('user');
    });

    it('creates a user message with provided content', () => {
      const content = 'Test message content';
      const message = createUserMessage(content);

      expect(message.content).toBe(content);
    });

    it('creates a user message with sending status', () => {
      const message = createUserMessage('Test');

      expect(message.status).toBe('sending');
    });

    it('creates a user message with unique ID', () => {
      const message1 = createUserMessage('Test 1');
      const message2 = createUserMessage('Test 2');

      expect(message1.id).not.toBe(message2.id);
    });

    it('creates a user message with timestamp', () => {
      const before = new Date();
      const message = createUserMessage('Test');
      const after = new Date();

      expect(message.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(message.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
    });
  });

  describe('parseStreamEvent', () => {
    describe('session event', () => {
      it('returns null for session events (internal, not displayed)', () => {
        const event: SessionEvent = {
          type: 'session',
          sessionId: 'test-session-123',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).toBeNull();
      });
    });

    describe('thinking event', () => {
      it('parses thinking event to ThinkingMessage', () => {
        const event: ThinkingEvent = {
          type: 'thinking',
          message: 'Analyzing the prompt...',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-thinking');
      });

      it('preserves thinking message content', () => {
        const event: ThinkingEvent = {
          type: 'thinking',
          message: 'Planning the 3D model structure',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-thinking') {
          expect(result.content).toBe('Planning the 3D model structure');
        }
      });

      it('converts timestamp to Date object', () => {
        const event: ThinkingEvent = {
          type: 'thinking',
          message: 'Test',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.timestamp).toBeInstanceOf(Date);
        expect(result!.timestamp.getTime()).toBe(fixedTimestamp);
      });
    });

    describe('tool_call event', () => {
      it('parses tool_call event to ToolCallMessage', () => {
        const event: ToolCallEvent = {
          type: 'tool_call',
          tool: 'render_model',
          input: { code: 'Box(1, 1, 1)' },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-tool');
      });

      it('preserves tool name and input', () => {
        const event: ToolCallEvent = {
          type: 'tool_call',
          tool: 'validate_code',
          input: { code: 'Cylinder(1, 2)', strict: true },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-tool') {
          expect(result.tool).toBe('validate_code');
          expect(result.input).toEqual({ code: 'Cylinder(1, 2)', strict: true });
        }
      });
    });

    describe('iteration event', () => {
      it('parses iteration event to IterationMessage', () => {
        const event: IterationEvent = {
          type: 'iteration',
          number: 3,
          code: 'Box(1, 1, 1)',
          validation: { success: true },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-iteration');
      });

      it('maps iteration number correctly', () => {
        const event: IterationEvent = {
          type: 'iteration',
          number: 5,
          code: 'Sphere(1)',
          validation: { success: true },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-iteration') {
          expect(result.iteration).toBe(5);
        }
      });

      it('includes validation result', () => {
        const event: IterationEvent = {
          type: 'iteration',
          number: 1,
          code: 'InvalidCode',
          validation: { success: false, error: 'Syntax error' },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-iteration') {
          expect(result.validation.success).toBe(false);
          expect(result.validation.error).toBe('Syntax error');
        }
      });

      it('includes visual score when available', () => {
        const event: IterationEvent = {
          type: 'iteration',
          number: 2,
          code: 'Box(1, 1, 1)',
          validation: { success: true },
          visual: {
            score: 8,
            issues: [],
            suggestions: [],
            looksCorrect: true,
          },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-iteration') {
          expect(result.score).toBe(8);
        }
      });

      it('sets default maxIterations to 10', () => {
        const event: IterationEvent = {
          type: 'iteration',
          number: 1,
          code: 'Box(1, 1, 1)',
          validation: { success: true },
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-iteration') {
          expect(result.maxIterations).toBe(10);
        }
      });
    });

    describe('image event', () => {
      it('parses image event to ImageMessage', () => {
        const event: ImageEvent = {
          type: 'image',
          angle: 'front',
          content: 'base64encodedimage==',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-image');
      });

      it('preserves angle and content', () => {
        const event: ImageEvent = {
          type: 'image',
          angle: 'iso',
          content: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-image') {
          expect(result.angle).toBe('iso');
          expect(result.content).toBe('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
        }
      });
    });

    describe('complete event', () => {
      it('parses complete event to CompleteMessage', () => {
        const event: CompleteEvent = {
          type: 'complete',
          code: 'Box(1, 1, 1)',
          parameters: [],
          totalIterations: 5,
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-complete');
      });

      it('preserves all complete event fields', () => {
        const event: CompleteEvent = {
          type: 'complete',
          code: 'Cylinder(radius=2, height=5)',
          parameters: [
            { name: 'radius', value: 2, unit: 'mm', min: 1, max: 10, step: 0.5 },
            { name: 'height', value: 5, unit: 'mm', min: 1, max: 20, step: 1 },
          ],
          totalIterations: 3,
          finalScore: 9,
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-complete') {
          expect(result.code).toBe('Cylinder(radius=2, height=5)');
          expect(result.parameters).toHaveLength(2);
          expect(result.totalIterations).toBe(3);
          expect(result.finalScore).toBe(9);
        }
      });

      it('handles missing finalScore', () => {
        const event: CompleteEvent = {
          type: 'complete',
          code: 'Box(1, 1, 1)',
          parameters: [],
          totalIterations: 1,
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-complete') {
          expect(result.finalScore).toBeUndefined();
        }
      });
    });

    describe('error event', () => {
      it('parses error event to ErrorMessage', () => {
        const event: ErrorEvent = {
          type: 'error',
          message: 'Generation failed',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        expect(result!.type).toBe('agent-error');
      });

      it('preserves error message and code', () => {
        const event: ErrorEvent = {
          type: 'error',
          message: 'API rate limit exceeded',
          code: 'RATE_LIMIT',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-error') {
          expect(result.message).toBe('API rate limit exceeded');
          expect(result.code).toBe('RATE_LIMIT');
        }
      });

      it('handles missing error code', () => {
        const event: ErrorEvent = {
          type: 'error',
          message: 'Unknown error occurred',
          timestamp: fixedTimestamp,
        };

        const result = parseStreamEvent(event);

        expect(result).not.toBeNull();
        if (result?.type === 'agent-error') {
          expect(result.code).toBeUndefined();
        }
      });
    });

    describe('unknown event type', () => {
      it('returns null for unknown event types', () => {
        const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const event = {
          type: 'unknown_type',
          data: 'some data',
          timestamp: fixedTimestamp,
        } as unknown as any;

        const result = parseStreamEvent(event);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('Unknown stream event type:', 'unknown_type');

        consoleSpy.mockRestore();
      });
    });

    describe('message ID generation', () => {
      it('generates unique IDs for each parsed message', () => {
        const event1: ThinkingEvent = {
          type: 'thinking',
          message: 'First thought',
          timestamp: fixedTimestamp,
        };
        const event2: ThinkingEvent = {
          type: 'thinking',
          message: 'Second thought',
          timestamp: fixedTimestamp,
        };

        const result1 = parseStreamEvent(event1);
        const result2 = parseStreamEvent(event2);

        expect(result1).not.toBeNull();
        expect(result2).not.toBeNull();
        expect(result1!.id).not.toBe(result2!.id);
      });
    });
  });
});
