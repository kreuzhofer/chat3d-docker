/**
 * Property-based tests for StreamingEventEmitter class
 *
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**
 *
 * Property 2: Event Structure Validation
 * For any StreamEvent emitted by the system, the event SHALL contain all required
 * fields for its type: `thinking` events contain `message` (string), `tool_call`
 * events contain `tool` (string) and `input` (object), `iteration` events contain
 * `number`, `code`, and `validation`, `image` events contain `angle` and `content`,
 * `complete` events contain `code` and `parameters`, `error` events contain `message`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { StreamingEventEmitter } from '../eventEmitter';
import {
  SSEWriter,
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  CompleteEvent,
  ErrorEvent,
  StreamEvent,
} from '../types';
import { Parameter } from '../../utils/parameters';

// ============================================================================
// Mock Helpers
// ============================================================================

/**
 * Create a mock SSEWriter that captures written events
 */
function createMockSSEWriter(): {
  writer: SSEWriter;
  writtenEvents: StreamEvent[];
  isOpenValue: boolean;
  setIsOpen: (value: boolean) => void;
} {
  const writtenEvents: StreamEvent[] = [];
  let isOpenValue = true;

  const writer: SSEWriter = {
    initialize: vi.fn(),
    write: vi.fn((event: StreamEvent) => {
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

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate valid thinking message strings
 */
const thinkingMessageArbitrary = fc.string({ minLength: 1, maxLength: 200 });

/**
 * Generate valid tool names
 */
const toolNameArbitrary = fc.string({ minLength: 1, maxLength: 50 }).filter(s => /^\w+$/.test(s));

/**
 * Generate valid tool input objects
 */
const toolInputArbitrary = fc.dictionary(
  fc.string({ minLength: 1, maxLength: 20 }).filter(s => /^\w+$/.test(s)),
  fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null))
);

/**
 * Generate valid iteration numbers
 */
const iterationNumberArbitrary = fc.integer({ min: 1, max: 100 });

/**
 * Generate valid code strings
 */
const codeArbitrary = fc.string({ minLength: 10, maxLength: 500 });

/**
 * Generate valid validation results
 */
const validationArbitrary = fc.record({
  success: fc.boolean(),
  error: fc.option(fc.string({ minLength: 1, maxLength: 100 }), { nil: undefined }),
});

/**
 * Generate optional visual evaluation
 */
const visualArbitrary = fc.option(
  fc.record({
    score: fc.integer({ min: 1, max: 10 }),
    issues: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 }),
    suggestions: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 }),
    looksCorrect: fc.boolean(),
  }),
  { nil: undefined }
);

/**
 * Generate valid image angles
 */
const angleArbitrary = fc.constantFrom('front', 'side', 'top', 'iso');

/**
 * Generate valid base64 image content
 */
const imageContentArbitrary = fc.base64String({ minLength: 10, maxLength: 100 });

/**
 * Generate valid Parameter objects for complete events
 */
const parameterArbitrary: fc.Arbitrary<Parameter> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 20 }).filter(s => /^\w+$/.test(s)),
  value: fc.oneof(fc.integer(), fc.double({ noNaN: true })),
  unit: fc.constantFrom('mm', 'cm', 'm', 'deg', 'rad'),
  min: fc.integer({ min: 0, max: 100 }),
  max: fc.integer({ min: 100, max: 1000 }),
  step: fc.integer({ min: 1, max: 10 }),
});

/**
 * Generate valid error messages
 */
const errorMessageArbitrary = fc.string({ minLength: 1, maxLength: 200 });

/**
 * Generate optional error codes
 */
const errorCodeArbitrary = fc.option(
  fc.string({ minLength: 1, maxLength: 20 }).filter(s => /^\w+$/.test(s)),
  { nil: undefined }
);

// ============================================================================
// Property Tests
// ============================================================================

describe('StreamingEventEmitter Property Tests', () => {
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

  describe('Property 2: Event Structure Validation', () => {
    /**
     * **Validates: Requirements 2.1**
     *
     * For any thinking event emitted, it SHALL contain:
     * - type: 'thinking' (string)
     * - message: string
     * - timestamp: number (positive)
     */
    it('should emit thinking events with all required fields for any message', () => {
      fc.assert(
        fc.property(thinkingMessageArbitrary, (message: string) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Act
          emitter.emitThinking(message);

          // Assert - event was written
          expect(mockWriter.writtenEvents).toHaveLength(1);

          const event = mockWriter.writtenEvents[0] as ThinkingEvent;

          // Required field: type must be 'thinking'
          expect(event.type).toBe('thinking');
          expect(typeof event.type).toBe('string');

          // Required field: message must be a string matching input
          expect(event.message).toBe(message);
          expect(typeof event.message).toBe('string');

          // Required field: timestamp must be a positive number
          expect(typeof event.timestamp).toBe('number');
          expect(event.timestamp).toBeGreaterThan(0);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.2**
     *
     * For any tool_call event emitted, it SHALL contain:
     * - type: 'tool_call' (string)
     * - tool: string
     * - input: object (Record<string, unknown>)
     * - timestamp: number (positive)
     */
    it('should emit tool_call events with all required fields for any tool and input', () => {
      fc.assert(
        fc.property(
          toolNameArbitrary,
          toolInputArbitrary,
          (tool: string, input: Record<string, unknown>) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act
            emitter.emitToolCall(tool, input);

            // Assert - event was written
            expect(mockWriter.writtenEvents).toHaveLength(1);

            const event = mockWriter.writtenEvents[0] as ToolCallEvent;

            // Required field: type must be 'tool_call'
            expect(event.type).toBe('tool_call');
            expect(typeof event.type).toBe('string');

            // Required field: tool must be a string matching input
            expect(event.tool).toBe(tool);
            expect(typeof event.tool).toBe('string');

            // Required field: input must be an object matching input
            expect(event.input).toEqual(input);
            expect(typeof event.input).toBe('object');
            expect(event.input).not.toBeNull();

            // Required field: timestamp must be a positive number
            expect(typeof event.timestamp).toBe('number');
            expect(event.timestamp).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.3**
     *
     * For any iteration event emitted, it SHALL contain:
     * - type: 'iteration' (string)
     * - number: number (positive integer)
     * - code: string
     * - validation: object with success (boolean) and optional error (string)
     * - timestamp: number (positive)
     * - visual: optional object (when provided)
     */
    it('should emit iteration events with all required fields for any iteration data', () => {
      fc.assert(
        fc.property(
          iterationNumberArbitrary,
          codeArbitrary,
          validationArbitrary,
          visualArbitrary,
          (
            number: number,
            code: string,
            validation: { success: boolean; error?: string },
            visual?: { score: number; issues: string[]; suggestions: string[]; looksCorrect: boolean }
          ) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act
            emitter.emitIteration({ number, code, validation, visual });

            // Assert - event was written
            expect(mockWriter.writtenEvents).toHaveLength(1);

            const event = mockWriter.writtenEvents[0] as IterationEvent;

            // Required field: type must be 'iteration'
            expect(event.type).toBe('iteration');
            expect(typeof event.type).toBe('string');

            // Required field: number must be a positive integer
            expect(event.number).toBe(number);
            expect(typeof event.number).toBe('number');
            expect(Number.isInteger(event.number)).toBe(true);

            // Required field: code must be a string
            expect(event.code).toBe(code);
            expect(typeof event.code).toBe('string');

            // Required field: validation must be an object with success boolean
            expect(typeof event.validation).toBe('object');
            expect(event.validation).not.toBeNull();
            expect(typeof event.validation.success).toBe('boolean');
            expect(event.validation.success).toBe(validation.success);

            // Optional field: validation.error (if present, must be string)
            if (validation.error !== undefined) {
              expect(typeof event.validation.error).toBe('string');
              expect(event.validation.error).toBe(validation.error);
            }

            // Optional field: visual (if provided, must have correct structure)
            if (visual !== undefined) {
              expect(event.visual).toBeDefined();
              expect(typeof event.visual!.score).toBe('number');
              expect(Array.isArray(event.visual!.issues)).toBe(true);
              expect(Array.isArray(event.visual!.suggestions)).toBe(true);
              expect(typeof event.visual!.looksCorrect).toBe('boolean');
            }

            // Required field: timestamp must be a positive number
            expect(typeof event.timestamp).toBe('number');
            expect(event.timestamp).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.4**
     *
     * For any image event emitted, it SHALL contain:
     * - type: 'image' (string)
     * - angle: string
     * - content: string (base64)
     * - timestamp: number (positive)
     */
    it('should emit image events with all required fields for any angle and content', () => {
      fc.assert(
        fc.property(
          angleArbitrary,
          imageContentArbitrary,
          (angle: string, content: string) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act
            emitter.emitImage(angle, content);

            // Assert - event was written
            expect(mockWriter.writtenEvents).toHaveLength(1);

            const event = mockWriter.writtenEvents[0] as ImageEvent;

            // Required field: type must be 'image'
            expect(event.type).toBe('image');
            expect(typeof event.type).toBe('string');

            // Required field: angle must be a string matching input
            expect(event.angle).toBe(angle);
            expect(typeof event.angle).toBe('string');

            // Required field: content must be a string matching input
            expect(event.content).toBe(content);
            expect(typeof event.content).toBe('string');

            // Required field: timestamp must be a positive number
            expect(typeof event.timestamp).toBe('number');
            expect(event.timestamp).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.5**
     *
     * For any complete event emitted, it SHALL contain:
     * - type: 'complete' (string)
     * - code: string
     * - parameters: array of Parameter objects
     * - totalIterations: number (positive integer)
     * - timestamp: number (positive)
     * - finalScore: optional number (when provided)
     */
    it('should emit complete events with all required fields for any completion data', () => {
      fc.assert(
        fc.property(
          codeArbitrary,
          fc.array(parameterArbitrary, { minLength: 0, maxLength: 5 }),
          fc.integer({ min: 1, max: 10 }),
          fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
          (
            code: string,
            parameters: Parameter[],
            totalIterations: number,
            finalScore?: number
          ) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act
            emitter.emitComplete(code, parameters, totalIterations, finalScore);

            // Assert - event was written
            expect(mockWriter.writtenEvents).toHaveLength(1);

            const event = mockWriter.writtenEvents[0] as CompleteEvent;

            // Required field: type must be 'complete'
            expect(event.type).toBe('complete');
            expect(typeof event.type).toBe('string');

            // Required field: code must be a string matching input
            expect(event.code).toBe(code);
            expect(typeof event.code).toBe('string');

            // Required field: parameters must be an array
            expect(Array.isArray(event.parameters)).toBe(true);
            expect(event.parameters).toEqual(parameters);

            // Required field: totalIterations must be a positive integer
            expect(event.totalIterations).toBe(totalIterations);
            expect(typeof event.totalIterations).toBe('number');
            expect(Number.isInteger(event.totalIterations)).toBe(true);
            expect(event.totalIterations).toBeGreaterThan(0);

            // Optional field: finalScore (if provided, must be a number)
            if (finalScore !== undefined) {
              expect(typeof event.finalScore).toBe('number');
              expect(event.finalScore).toBe(finalScore);
            }

            // Required field: timestamp must be a positive number
            expect(typeof event.timestamp).toBe('number');
            expect(event.timestamp).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.6**
     *
     * For any error event emitted, it SHALL contain:
     * - type: 'error' (string)
     * - message: string
     * - timestamp: number (positive)
     * - code: optional string (when provided)
     */
    it('should emit error events with all required fields for any error data', () => {
      fc.assert(
        fc.property(
          errorMessageArbitrary,
          errorCodeArbitrary,
          (message: string, code?: string) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act
            emitter.emitError(message, code);

            // Assert - event was written
            expect(mockWriter.writtenEvents).toHaveLength(1);

            const event = mockWriter.writtenEvents[0] as ErrorEvent;

            // Required field: type must be 'error'
            expect(event.type).toBe('error');
            expect(typeof event.type).toBe('string');

            // Required field: message must be a string matching input
            expect(event.message).toBe(message);
            expect(typeof event.message).toBe('string');

            // Optional field: code (if provided, must be a string)
            if (code !== undefined) {
              expect(typeof event.code).toBe('string');
              expect(event.code).toBe(code);
            }

            // Required field: timestamp must be a positive number
            expect(typeof event.timestamp).toBe('number');
            expect(event.timestamp).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**
     *
     * For any sequence of mixed events emitted, each event SHALL maintain
     * its required structure regardless of emission order.
     */
    it('should maintain correct event structure for mixed event sequences', () => {
      fc.assert(
        fc.property(
          thinkingMessageArbitrary,
          toolNameArbitrary,
          toolInputArbitrary,
          iterationNumberArbitrary,
          codeArbitrary,
          validationArbitrary,
          angleArbitrary,
          imageContentArbitrary,
          errorMessageArbitrary,
          (
            thinkingMsg: string,
            tool: string,
            input: Record<string, unknown>,
            iterNum: number,
            code: string,
            validation: { success: boolean; error?: string },
            angle: string,
            imageContent: string,
            errorMsg: string
          ) => {
            // Arrange - reset for each test
            mockWriter.writtenEvents.length = 0;

            // Act - emit a sequence of different event types
            emitter.emitThinking(thinkingMsg);
            emitter.emitToolCall(tool, input);
            emitter.emitIteration({ number: iterNum, code, validation });
            emitter.emitImage(angle, imageContent);
            emitter.emitError(errorMsg);

            // Assert - all events were written
            expect(mockWriter.writtenEvents).toHaveLength(5);

            // Verify each event has correct type and required fields
            const [thinking, toolCall, iteration, image, error] = mockWriter.writtenEvents;

            // Thinking event structure
            expect(thinking.type).toBe('thinking');
            expect((thinking as ThinkingEvent).message).toBe(thinkingMsg);
            expect(typeof thinking.timestamp).toBe('number');

            // Tool call event structure
            expect(toolCall.type).toBe('tool_call');
            expect((toolCall as ToolCallEvent).tool).toBe(tool);
            expect((toolCall as ToolCallEvent).input).toEqual(input);
            expect(typeof toolCall.timestamp).toBe('number');

            // Iteration event structure
            expect(iteration.type).toBe('iteration');
            expect((iteration as IterationEvent).number).toBe(iterNum);
            expect((iteration as IterationEvent).code).toBe(code);
            expect((iteration as IterationEvent).validation).toEqual(validation);
            expect(typeof iteration.timestamp).toBe('number');

            // Image event structure
            expect(image.type).toBe('image');
            expect((image as ImageEvent).angle).toBe(angle);
            expect((image as ImageEvent).content).toBe(imageContent);
            expect(typeof image.timestamp).toBe('number');

            // Error event structure
            expect(error.type).toBe('error');
            expect((error as ErrorEvent).message).toBe(errorMsg);
            expect(typeof error.timestamp).toBe('number');
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
