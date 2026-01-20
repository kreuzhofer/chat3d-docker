/**
 * Property-based tests for SSEWriter class
 *
 * **Validates: Requirements 2.7**
 *
 * Property 3: SSE Wire Format
 * For any event written by SSEWriter, the output SHALL be valid SSE format
 * with `event:` line followed by `data:` line containing valid JSON,
 * followed by a blank line.
 */

import { describe, it, expect, vi } from 'vitest';
import { Response } from 'express';
import * as fc from 'fast-check';
import { SSEWriter } from '../sseWriter';
import { StreamEvent } from '../types';
import { Parameter } from '../../utils/parameters';

// Mock Express Response that captures written data
function createMockResponse(): {
  res: Partial<Response>;
  written: string[];
} {
  const written: string[] = [];

  const res: Partial<Response> = {
    setHeader: vi.fn().mockReturnThis(),
    flushHeaders: vi.fn(),
    write: vi.fn((data: string) => {
      written.push(data);
      return true;
    }),
    end: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
  };

  return { res, written };
}

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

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
 * Generate random stream events matching the StreamEvent union type
 * Based on the design doc's test data generator specification
 */
const streamEventArbitrary: fc.Arbitrary<StreamEvent> = fc.oneof(
  // SessionEvent
  fc.record({
    type: fc.constant('session' as const),
    sessionId: fc.uuid(),
    timestamp: fc.integer({ min: 0 }),
  }),
  // ThinkingEvent
  fc.record({
    type: fc.constant('thinking' as const),
    message: fc.string({ minLength: 1, maxLength: 200 }),
    timestamp: fc.integer({ min: 0 }),
  }),
  // ToolCallEvent
  fc.record({
    type: fc.constant('tool_call' as const),
    tool: fc.string({ minLength: 1, maxLength: 50 }).filter(s => /^\w+$/.test(s)),
    input: fc.dictionary(
      fc.string({ minLength: 1, maxLength: 20 }).filter(s => /^\w+$/.test(s)),
      fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null))
    ),
    timestamp: fc.integer({ min: 0 }),
  }),
  // IterationEvent
  fc.record({
    type: fc.constant('iteration' as const),
    number: fc.integer({ min: 1, max: 10 }),
    code: fc.string({ minLength: 10, maxLength: 500 }),
    validation: fc.record({
      success: fc.boolean(),
      error: fc.option(fc.string({ minLength: 1, maxLength: 100 }), { nil: undefined }),
    }),
    visual: fc.option(
      fc.record({
        score: fc.integer({ min: 1, max: 10 }),
        issues: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 }),
        suggestions: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 }),
        looksCorrect: fc.boolean(),
      }),
      { nil: undefined }
    ),
    timestamp: fc.integer({ min: 0 }),
  }),
  // ImageEvent
  fc.record({
    type: fc.constant('image' as const),
    angle: fc.constantFrom('front', 'side', 'top', 'iso'),
    content: fc.base64String({ minLength: 10, maxLength: 100 }),
    timestamp: fc.integer({ min: 0 }),
  }),
  // CompleteEvent
  fc.record({
    type: fc.constant('complete' as const),
    code: fc.string({ minLength: 10, maxLength: 500 }),
    parameters: fc.array(parameterArbitrary, { minLength: 0, maxLength: 5 }),
    totalIterations: fc.integer({ min: 1, max: 10 }),
    finalScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
    timestamp: fc.integer({ min: 0 }),
  }),
  // ErrorEvent
  fc.record({
    type: fc.constant('error' as const),
    message: fc.string({ minLength: 1, maxLength: 200 }),
    code: fc.option(fc.string({ minLength: 1, maxLength: 20 }), { nil: undefined }),
    timestamp: fc.integer({ min: 0 }),
  })
);

// ============================================================================
// Property Tests
// ============================================================================

describe('SSEWriter Property Tests', () => {
  describe('Property 3: SSE Wire Format', () => {
    /**
     * **Validates: Requirements 2.7**
     *
     * For any event written by SSEWriter, the output SHALL be valid SSE format
     * with `event:` line followed by `data:` line containing valid JSON,
     * followed by a blank line.
     */
    it('should produce valid SSE format for any StreamEvent', () => {
      fc.assert(
        fc.property(streamEventArbitrary, (event: StreamEvent) => {
          // Arrange
          const { res, written } = createMockResponse();
          const writer = new SSEWriter(res as Response);
          writer.initialize();

          // Act
          writer.write(event);

          // Assert - should have written exactly one message
          expect(written).toHaveLength(1);

          const sseOutput = written[0];

          // Property 1: Output matches SSE format pattern
          // Format: event: {eventType}\ndata: {jsonPayload}\n\n
          const sseFormatRegex = /^event: \w+\ndata: .+\n\n$/;
          expect(sseOutput).toMatch(sseFormatRegex);

          // Property 2: Event type in output matches the event's type
          const eventTypeMatch = sseOutput.match(/^event: (\w+)\n/);
          expect(eventTypeMatch).not.toBeNull();
          expect(eventTypeMatch![1]).toBe(event.type);

          // Property 3: Data field contains valid JSON
          const dataMatch = sseOutput.match(/\ndata: (.+)\n\n$/);
          expect(dataMatch).not.toBeNull();

          let parsedData: unknown;
          expect(() => {
            parsedData = JSON.parse(dataMatch![1]);
          }).not.toThrow();

          // Property 4: Parsed JSON matches the original event structure
          expect(parsedData).toEqual(event);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.7**
     *
     * Verify that the SSE output ends with exactly two newlines (blank line terminator)
     */
    it('should terminate each event with a blank line (double newline)', () => {
      fc.assert(
        fc.property(streamEventArbitrary, (event: StreamEvent) => {
          // Arrange
          const { res, written } = createMockResponse();
          const writer = new SSEWriter(res as Response);
          writer.initialize();

          // Act
          writer.write(event);

          // Assert
          const sseOutput = written[0];

          // Must end with exactly \n\n (blank line)
          expect(sseOutput.endsWith('\n\n')).toBe(true);

          // Should not end with more than two newlines
          expect(sseOutput.endsWith('\n\n\n')).toBe(false);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 2.7**
     *
     * Verify that multiple events written in sequence each maintain valid SSE format
     */
    it('should produce valid SSE format for multiple events in sequence', () => {
      fc.assert(
        fc.property(
          fc.array(streamEventArbitrary, { minLength: 1, maxLength: 5 }),
          (events: StreamEvent[]) => {
            // Arrange
            const { res, written } = createMockResponse();
            const writer = new SSEWriter(res as Response);
            writer.initialize();

            // Act
            events.forEach(event => writer.write(event));

            // Assert - should have written one message per event
            expect(written).toHaveLength(events.length);

            // Each message should be valid SSE format
            const sseFormatRegex = /^event: \w+\ndata: .+\n\n$/;
            written.forEach((sseOutput, index) => {
              expect(sseOutput).toMatch(sseFormatRegex);

              // Verify JSON is valid and matches original event
              const dataMatch = sseOutput.match(/\ndata: (.+)\n\n$/);
              expect(dataMatch).not.toBeNull();

              const parsedData = JSON.parse(dataMatch![1]);
              expect(parsedData).toEqual(events[index]);
            });
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
