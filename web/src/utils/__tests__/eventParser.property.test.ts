/**
 * Event Parser Property Tests
 *
 * Property-based tests for the event parser utility that converts SSE stream events
 * to ChatMessage objects for display in the chat UI.
 *
 * Feature: chat-based-ui, Property 3: Event Parsing Produces Correctly Typed Messages
 * **Validates: Requirements 3.2**
 *
 * @see Requirements 3.2
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseStreamEvent } from '../eventParser';
import {
  ThinkingEvent,
  ToolCallEvent,
  IterationEvent,
  ImageEvent,
  CompleteEvent,
  ErrorEvent,
  SessionEvent,
  Parameter,
} from '../../api/types';

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate a valid timestamp (Unix timestamp in milliseconds)
 */
const timestampArbitrary = fc.integer({ min: 0, max: Date.now() + 1000000000 });

/**
 * Generate a valid ThinkingEvent
 */
const thinkingEventArbitrary: fc.Arbitrary<ThinkingEvent> = fc.record({
  type: fc.constant('thinking' as const),
  message: fc.string({ minLength: 1, maxLength: 1000 }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid ToolCallEvent
 */
const toolCallEventArbitrary: fc.Arbitrary<ToolCallEvent> = fc.record({
  type: fc.constant('tool_call' as const),
  tool: fc.string({ minLength: 1, maxLength: 100 }),
  input: fc.dictionary(
    fc.string({ minLength: 1, maxLength: 50 }),
    fc.oneof(fc.string(), fc.integer(), fc.boolean())
  ),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid ValidationResult
 */
const validationResultArbitrary = fc.record({
  success: fc.boolean(),
  error: fc.option(fc.string({ minLength: 1, maxLength: 200 }), { nil: undefined }),
});

/**
 * Generate a valid VisualEvaluation
 */
const visualEvaluationArbitrary = fc.record({
  score: fc.integer({ min: 1, max: 10 }),
  issues: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { maxLength: 5 }),
  suggestions: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { maxLength: 5 }),
  looksCorrect: fc.boolean(),
});

/**
 * Generate a valid IterationEvent
 */
const iterationEventArbitrary: fc.Arbitrary<IterationEvent> = fc.record({
  type: fc.constant('iteration' as const),
  number: fc.integer({ min: 1, max: 100 }),
  code: fc.string({ minLength: 1, maxLength: 500 }),
  validation: validationResultArbitrary,
  visual: fc.option(visualEvaluationArbitrary, { nil: undefined }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid ImageEvent
 */
const imageEventArbitrary: fc.Arbitrary<ImageEvent> = fc.record({
  type: fc.constant('image' as const),
  angle: fc.constantFrom('front', 'side', 'top', 'iso'),
  content: fc.base64String({ minLength: 10, maxLength: 200 }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid Parameter
 * Note: Using Math.fround() to ensure 32-bit float compatibility with fast-check
 */
const parameterArbitrary: fc.Arbitrary<Parameter> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 50 }),
  value: fc.float({ min: Math.fround(0), max: Math.fround(1000), noNaN: true }),
  unit: fc.constantFrom('mm', 'cm', 'm', 'deg', 'rad'),
  min: fc.float({ min: Math.fround(0), max: Math.fround(100), noNaN: true }),
  max: fc.float({ min: Math.fround(100), max: Math.fround(1000), noNaN: true }),
  step: fc.float({ min: Math.fround(0.01), max: Math.fround(10), noNaN: true }),
});

/**
 * Generate a valid CompleteEvent
 */
const completeEventArbitrary: fc.Arbitrary<CompleteEvent> = fc.record({
  type: fc.constant('complete' as const),
  code: fc.string({ minLength: 1, maxLength: 500 }),
  parameters: fc.array(parameterArbitrary, { maxLength: 10 }),
  totalIterations: fc.integer({ min: 1, max: 100 }),
  finalScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid ErrorEvent
 */
const errorEventArbitrary: fc.Arbitrary<ErrorEvent> = fc.record({
  type: fc.constant('error' as const),
  message: fc.string({ minLength: 1, maxLength: 500 }),
  code: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a valid SessionEvent (should return null when parsed)
 */
const sessionEventArbitrary: fc.Arbitrary<SessionEvent> = fc.record({
  type: fc.constant('session' as const),
  sessionId: fc.uuid(),
  timestamp: timestampArbitrary,
});

// =============================================================================
// Property Tests
// =============================================================================

describe('eventParser property tests', () => {
  describe('Property 3: Event Parsing Produces Correctly Typed Messages', () => {
    /**
     * Feature: chat-based-ui, Property 3: Event Parsing Produces Correctly Typed Messages
     * **Validates: Requirements 3.2**
     *
     * For any valid SSE StreamEvent, the parseStreamEvent function SHALL produce
     * a ChatMessage with the correct type field and all required properties for
     * that type populated from the event data.
     */

    it('thinking events produce ThinkingMessage with correct type and content', () => {
      fc.assert(
        fc.property(thinkingEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-thinking');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.id.length).toBeGreaterThan(0);

          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-thinking') {
            expect(result.content).toBe(event.message);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('tool_call events produce ToolCallMessage with correct type and properties', () => {
      fc.assert(
        fc.property(toolCallEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-tool');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-tool') {
            expect(result.tool).toBe(event.tool);
            expect(result.input).toEqual(event.input);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('iteration events produce IterationMessage with correct type and properties', () => {
      fc.assert(
        fc.property(iterationEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-iteration');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-iteration') {
            expect(result.iteration).toBe(event.number);
            expect(result.maxIterations).toBe(10); // Default value
            expect(result.code).toBe(event.code);
            expect(result.validation.success).toBe(event.validation.success);
            expect(result.validation.error).toBe(event.validation.error);

            // Score should be populated from visual evaluation if present
            if (event.visual) {
              expect(result.score).toBe(event.visual.score);
            } else {
              expect(result.score).toBeUndefined();
            }
          }
        }),
        { numRuns: 5 }
      );
    });

    it('image events produce ImageMessage with correct type and properties', () => {
      fc.assert(
        fc.property(imageEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-image');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-image') {
            expect(result.angle).toBe(event.angle);
            expect(result.content).toBe(event.content);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('complete events produce CompleteMessage with correct type and properties', () => {
      fc.assert(
        fc.property(completeEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-complete');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-complete') {
            expect(result.code).toBe(event.code);
            expect(result.parameters).toEqual(event.parameters);
            expect(result.totalIterations).toBe(event.totalIterations);
            expect(result.finalScore).toBe(event.finalScore);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('error events produce ErrorMessage with correct type and properties', () => {
      fc.assert(
        fc.property(errorEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Must produce a non-null result
          expect(result).not.toBeNull();

          // Must have correct type
          expect(result!.type).toBe('agent-error');

          // Must have all required properties
          expect(result!.id).toBeDefined();
          expect(typeof result!.id).toBe('string');
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);

          // Type-specific properties
          if (result!.type === 'agent-error') {
            expect(result.message).toBe(event.message);
            expect(result.code).toBe(event.code);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('session events return null (internal events not displayed)', () => {
      fc.assert(
        fc.property(sessionEventArbitrary, (event) => {
          const result = parseStreamEvent(event);

          // Session events should return null as they are internal
          expect(result).toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('all parsed messages have unique IDs', () => {
      // Generate multiple events and verify all IDs are unique
      fc.assert(
        fc.property(
          fc.array(
            fc.oneof(
              thinkingEventArbitrary,
              toolCallEventArbitrary,
              iterationEventArbitrary,
              imageEventArbitrary,
              completeEventArbitrary,
              errorEventArbitrary
            ),
            { minLength: 2, maxLength: 10 }
          ),
          (events) => {
            const results = events.map(parseStreamEvent).filter((r) => r !== null);
            const ids = results.map((r) => r!.id);
            const uniqueIds = new Set(ids);

            // All IDs should be unique
            expect(uniqueIds.size).toBe(ids.length);
          }
        ),
        { numRuns: 5 }
      );
    });

    it('timestamp conversion is consistent across all event types', () => {
      const allEventsArbitrary = fc.oneof(
        thinkingEventArbitrary,
        toolCallEventArbitrary,
        iterationEventArbitrary,
        imageEventArbitrary,
        completeEventArbitrary,
        errorEventArbitrary
      );

      fc.assert(
        fc.property(allEventsArbitrary, (event) => {
          const result = parseStreamEvent(event);

          expect(result).not.toBeNull();
          expect(result!.timestamp).toBeInstanceOf(Date);
          expect(result!.timestamp.getTime()).toBe(event.timestamp);
        }),
        { numRuns: 5 }
      );
    });
  });
});
