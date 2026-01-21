/**
 * Property-based tests for Event Ordering Preservation
 *
 * Feature: intermediate-progress-display, Property 9: Event Ordering Preservation
 *
 * **Validates: Requirements 3.5**
 *
 * Property 9: Event Ordering Preservation
 * For any sequence of events emitted by the StreamingEventEmitter, the events SHALL
 * arrive at the client in the same order they were emitted, including intermediate_model
 * and preview_image events.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { StreamingEventEmitter } from '../eventEmitter';
import { SSEWriter, StreamEvent } from '../types';
import { EventFilter, defaultFilterConfig } from '../eventFilter';

// ============================================================================
// Mock Helpers
// ============================================================================

/**
 * Create a mock SSEWriter that captures events in order
 * This simulates the client receiving events via SSE
 */
function createMockSSEWriter(): {
  writer: SSEWriter;
  writtenEvents: StreamEvent[];
} {
  const writtenEvents: StreamEvent[] = [];

  const writer: SSEWriter = {
    initialize: vi.fn(),
    write: vi.fn((event: StreamEvent) => {
      writtenEvents.push(event);
    }),
    heartbeat: vi.fn(),
    close: vi.fn(),
    isOpen: vi.fn(() => true),
  };

  return {
    writer,
    writtenEvents,
  };
}

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate a thinking event emission action
 */
const thinkingActionArbitrary = fc.record({
  action: fc.constant('thinking' as const),
  message: fc.string({ minLength: 1, maxLength: 100 }),
});

/**
 * Generate a tool_call event emission action
 * Note: We exclude 'imageSearch' to ensure events pass through the filter
 */
const toolCallActionArbitrary = fc.record({
  action: fc.constant('tool_call' as const),
  tool: fc.constantFrom('validateCode', 'renderModel', 'evaluateVisual'),
  input: fc.dictionary(
    fc.string({ minLength: 1, maxLength: 10 }).filter(s => /^\w+$/.test(s)),
    fc.oneof(fc.string(), fc.integer(), fc.boolean())
  ),
});

/**
 * Generate an intermediate_model event emission action
 */
const intermediateModelActionArbitrary = fc.record({
  action: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 100 }),
  images: fc.array(
    fc.record({
      angle: fc.constantFrom('front', 'side', 'top', 'iso'),
      content: fc.base64String({ minLength: 10, maxLength: 50 }),
    }),
    { minLength: 1, maxLength: 2 }
  ),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
});

/**
 * Generate a preview_image event emission action
 */
const previewImageActionArbitrary = fc.record({
  action: fc.constant('preview_image' as const),
  content: fc.base64String({ minLength: 10, maxLength: 50 }),
  context: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
  iteration: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
});

/**
 * Generate a progress event emission action
 */
const progressActionArbitrary = fc.record({
  action: fc.constant('progress' as const),
  currentIteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.integer({ min: 1, max: 10 }),
  phase: fc.constantFrom('validating', 'rendering', 'evaluating') as fc.Arbitrary<'validating' | 'rendering' | 'evaluating'>,
  visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
});

/**
 * Generate an image event emission action
 */
const imageActionArbitrary = fc.record({
  action: fc.constant('image' as const),
  angle: fc.constantFrom('front', 'side', 'top', 'iso'),
  content: fc.base64String({ minLength: 10, maxLength: 50 }),
});

/**
 * Generate an iteration event emission action
 */
const iterationActionArbitrary = fc.record({
  action: fc.constant('iteration' as const),
  number: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 100 }),
  validation: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
  }),
});

/**
 * Union type for all emission actions
 */
type EmissionAction =
  | { action: 'thinking'; message: string }
  | { action: 'tool_call'; tool: string; input: Record<string, unknown> }
  | { action: 'intermediate_model'; iteration: number; code: string; images: { angle: string; content: string }[]; visualScore?: number }
  | { action: 'preview_image'; content: string; context?: string; iteration?: number }
  | { action: 'progress'; currentIteration: number; maxIterations: number; phase: 'validating' | 'rendering' | 'evaluating'; visualScore?: number }
  | { action: 'image'; angle: string; content: string }
  | { action: 'iteration'; number: number; code: string; validation: { success: boolean; error?: string } };

/**
 * Generate a random sequence of emission actions
 */
const emissionSequenceArbitrary: fc.Arbitrary<EmissionAction[]> = fc.array(
  fc.oneof(
    thinkingActionArbitrary,
    toolCallActionArbitrary,
    intermediateModelActionArbitrary,
    previewImageActionArbitrary,
    progressActionArbitrary,
    imageActionArbitrary,
    iterationActionArbitrary
  ),
  { minLength: 2, maxLength: 10 }
);

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Execute an emission action on the emitter
 */
function executeAction(emitter: StreamingEventEmitter, action: EmissionAction): void {
  switch (action.action) {
    case 'thinking':
      emitter.emitThinking(action.message);
      break;
    case 'tool_call':
      emitter.emitToolCall(action.tool, action.input);
      break;
    case 'intermediate_model':
      emitter.emitIntermediateModel(
        action.iteration,
        action.code,
        action.images,
        action.visualScore
      );
      break;
    case 'preview_image':
      emitter.emitPreviewImage(action.content, action.context, action.iteration);
      break;
    case 'progress':
      emitter.emitProgress(
        action.currentIteration,
        action.maxIterations,
        action.phase,
        action.visualScore
      );
      break;
    case 'image':
      emitter.emitImage(action.angle, action.content);
      break;
    case 'iteration':
      emitter.emitIteration({
        number: action.number,
        code: action.code,
        validation: action.validation,
      });
      break;
  }
}

/**
 * Get the expected event type for an action
 */
function getExpectedEventType(action: EmissionAction): string {
  switch (action.action) {
    case 'thinking':
      return 'thinking';
    case 'tool_call':
      return 'tool_call';
    case 'intermediate_model':
      return 'intermediate_model';
    case 'preview_image':
      return 'preview_image';
    case 'progress':
      return 'progress';
    case 'image':
      return 'image';
    case 'iteration':
      return 'iteration';
  }
}

// ============================================================================
// Property Tests
// ============================================================================

describe('Event Ordering Preservation Property Tests', () => {
  let mockWriter: ReturnType<typeof createMockSSEWriter>;
  let messageQueue: string[];
  let emitter: StreamingEventEmitter;
  const sessionId = 'test-session-ordering';

  beforeEach(() => {
    mockWriter = createMockSSEWriter();
    messageQueue = [];
    // Use a filter that doesn't hide any tools for ordering tests
    const noFilterConfig = {
      hideToolCalls: [],
      requireValidation: false,
      requireRender: false,
    };
    emitter = new StreamingEventEmitter(
      sessionId,
      mockWriter.writer,
      () => messageQueue,
      new EventFilter(noFilterConfig)
    );
  });

  describe('Property 9: Event Ordering Preservation', () => {
    /**
     * Feature: intermediate-progress-display, Property 9: Event Ordering Preservation
     *
     * **Validates: Requirements 3.5**
     *
     * For any sequence of events emitted by the StreamingEventEmitter, the events
     * SHALL arrive at the client in the same order they were emitted, including
     * intermediate_model and preview_image events.
     */
    it('should preserve event order for any sequence of emitted events', () => {
      fc.assert(
        fc.property(emissionSequenceArbitrary, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - events should be written in the same order
          expect(mockWriter.writtenEvents).toHaveLength(actions.length);

          // Verify each event type matches the expected order
          for (let i = 0; i < actions.length; i++) {
            const expectedType = getExpectedEventType(actions[i]);
            const actualType = mockWriter.writtenEvents[i].type;
            expect(actualType).toBe(expectedType);
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 3.5**
     *
     * Verify that timestamps are monotonically non-decreasing
     * (events emitted later should have equal or greater timestamps)
     */
    it('should have monotonically non-decreasing timestamps for any event sequence', () => {
      fc.assert(
        fc.property(emissionSequenceArbitrary, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - timestamps should be monotonically non-decreasing
          for (let i = 1; i < mockWriter.writtenEvents.length; i++) {
            const prevTimestamp = mockWriter.writtenEvents[i - 1].timestamp;
            const currTimestamp = mockWriter.writtenEvents[i].timestamp;
            expect(currTimestamp).toBeGreaterThanOrEqual(prevTimestamp);
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 3.5**
     *
     * Verify that intermediate_model events maintain their position in the sequence
     */
    it('should preserve intermediate_model event positions in any mixed sequence', () => {
      // Generate sequences that always include at least one intermediate_model
      const sequenceWithIntermediateModel = fc.tuple(
        fc.array(
          fc.oneof(thinkingActionArbitrary, progressActionArbitrary),
          { minLength: 1, maxLength: 3 }
        ),
        intermediateModelActionArbitrary,
        fc.array(
          fc.oneof(thinkingActionArbitrary, progressActionArbitrary),
          { minLength: 1, maxLength: 3 }
        )
      ).map(([before, middle, after]) => [...before, middle, ...after]);

      fc.assert(
        fc.property(sequenceWithIntermediateModel, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Find the expected position of intermediate_model
          const expectedPosition = actions.findIndex(a => a.action === 'intermediate_model');

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - intermediate_model should be at the expected position
          const actualPosition = mockWriter.writtenEvents.findIndex(
            e => e.type === 'intermediate_model'
          );
          expect(actualPosition).toBe(expectedPosition);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 3.5**
     *
     * Verify that preview_image events maintain their position in the sequence
     */
    it('should preserve preview_image event positions in any mixed sequence', () => {
      // Generate sequences that always include at least one preview_image
      const sequenceWithPreviewImage = fc.tuple(
        fc.array(
          fc.oneof(thinkingActionArbitrary, progressActionArbitrary),
          { minLength: 1, maxLength: 3 }
        ),
        previewImageActionArbitrary,
        fc.array(
          fc.oneof(thinkingActionArbitrary, progressActionArbitrary),
          { minLength: 1, maxLength: 3 }
        )
      ).map(([before, middle, after]) => [...before, middle, ...after]);

      fc.assert(
        fc.property(sequenceWithPreviewImage, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Find the expected position of preview_image
          const expectedPosition = actions.findIndex(a => a.action === 'preview_image');

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - preview_image should be at the expected position
          const actualPosition = mockWriter.writtenEvents.findIndex(
            e => e.type === 'preview_image'
          );
          expect(actualPosition).toBe(expectedPosition);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 3.5**
     *
     * Verify that multiple intermediate_model and preview_image events
     * maintain their relative order in a complex sequence
     */
    it('should preserve relative order of multiple intermediate_model and preview_image events', () => {
      // Generate sequences with multiple intermediate events
      const complexSequence = fc.array(
        fc.oneof(
          intermediateModelActionArbitrary,
          previewImageActionArbitrary,
          progressActionArbitrary,
          thinkingActionArbitrary
        ),
        { minLength: 3, maxLength: 8 }
      );

      fc.assert(
        fc.property(complexSequence, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Track expected order of intermediate events
          const expectedIntermediateOrder = actions
            .map((a, i) => ({ action: a, index: i }))
            .filter(
              item =>
                item.action.action === 'intermediate_model' ||
                item.action.action === 'preview_image'
            )
            .map(item => ({
              type: item.action.action,
              originalIndex: item.index,
            }));

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - extract actual intermediate events and verify order
          const actualIntermediateOrder = mockWriter.writtenEvents
            .map((e, i) => ({ event: e, index: i }))
            .filter(
              item =>
                item.event.type === 'intermediate_model' ||
                item.event.type === 'preview_image'
            )
            .map(item => ({
              type: item.event.type,
              actualIndex: item.index,
            }));

          // Same number of intermediate events
          expect(actualIntermediateOrder).toHaveLength(expectedIntermediateOrder.length);

          // Types should match in order
          for (let i = 0; i < expectedIntermediateOrder.length; i++) {
            expect(actualIntermediateOrder[i].type).toBe(expectedIntermediateOrder[i].type);
          }

          // Indices should be monotonically increasing (preserving relative order)
          for (let i = 1; i < actualIntermediateOrder.length; i++) {
            expect(actualIntermediateOrder[i].actualIndex).toBeGreaterThan(
              actualIntermediateOrder[i - 1].actualIndex
            );
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * **Validates: Requirements 3.5**
     *
     * Verify that event content is preserved correctly along with order
     */
    it('should preserve event content along with order for any sequence', () => {
      fc.assert(
        fc.property(emissionSequenceArbitrary, (actions: EmissionAction[]) => {
          // Arrange - reset for each test
          mockWriter.writtenEvents.length = 0;

          // Act - emit all events in sequence
          actions.forEach(action => executeAction(emitter, action));

          // Assert - verify content matches for each event type
          for (let i = 0; i < actions.length; i++) {
            const action = actions[i];
            const event = mockWriter.writtenEvents[i];

            switch (action.action) {
              case 'thinking':
                expect((event as { message: string }).message).toBe(action.message);
                break;
              case 'tool_call':
                expect((event as { tool: string }).tool).toBe(action.tool);
                expect((event as { input: Record<string, unknown> }).input).toEqual(action.input);
                break;
              case 'intermediate_model':
                expect((event as { iteration: number }).iteration).toBe(action.iteration);
                expect((event as { code: string }).code).toBe(action.code);
                break;
              case 'preview_image':
                expect((event as { content: string }).content).toBe(action.content);
                break;
              case 'progress':
                expect((event as { currentIteration: number }).currentIteration).toBe(
                  action.currentIteration
                );
                expect((event as { phase: string }).phase).toBe(action.phase);
                break;
              case 'image':
                expect((event as { angle: string }).angle).toBe(action.angle);
                expect((event as { content: string }).content).toBe(action.content);
                break;
              case 'iteration':
                expect((event as { number: number }).number).toBe(action.number);
                expect((event as { code: string }).code).toBe(action.code);
                break;
            }
          }
        }),
        { numRuns: 5 }
      );
    });
  });
});
