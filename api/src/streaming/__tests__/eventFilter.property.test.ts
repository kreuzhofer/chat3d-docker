/**
 * Property-based tests for EventFilter
 *
 * Feature: intermediate-progress-display
 *
 * Property 4: Internal Operations Filtering
 * **Validates: Requirements 4.5, 6.4, 6.5**
 * For any tool call event where the tool name is in the hidden tools list (e.g., 'imageSearch'),
 * the EventFilter SHALL return null, preventing the event from reaching the user's stream.
 *
 * Property 1: Intermediate Model Filtering
 * **Validates: Requirements 1.6, 6.1, 6.2**
 * For any iteration result, the system SHALL only emit an intermediate_model event to the user
 * stream if and only if the code passes validation AND renders without errors.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { EventFilter, defaultFilterConfig } from '../eventFilter';
import { ToolCallEvent, IntermediateModelEvent, StreamEvent } from '../types';

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate random tool call event with tools from the hidden list
 * Based on the design document's test data generator specification
 */
const hiddenToolCallEventArbitrary = fc.record({
  type: fc.constant('tool_call' as const),
  tool: fc.constant('imageSearch'), // Hidden tool from default config
  input: fc.dictionary(fc.string({ minLength: 1, maxLength: 20 }), fc.jsonValue()),
  timestamp: fc.integer({ min: 0 }),
});

/**
 * Generate random tool call event with tools NOT in the hidden list
 */
const visibleToolCallEventArbitrary = fc.record({
  type: fc.constant('tool_call' as const),
  tool: fc.constantFrom('validateCode', 'renderModel', 'evaluateVisual'),
  input: fc.dictionary(fc.string({ minLength: 1, maxLength: 20 }), fc.jsonValue()),
  timestamp: fc.integer({ min: 0 }),
});

/**
 * Generate random tool call event with any tool name
 * Used to test the filtering logic with various tool names
 */
const toolCallEventArbitrary = fc.record({
  type: fc.constant('tool_call' as const),
  tool: fc.constantFrom('imageSearch', 'validateCode', 'renderModel', 'evaluateVisual'),
  input: fc.dictionary(fc.string({ minLength: 1, maxLength: 20 }), fc.jsonValue()),
  timestamp: fc.integer({ min: 0 }),
});

// ============================================================================
// Intermediate Model Event Generators (Property 1)
// ============================================================================

/**
 * Generate random intermediate model event with configurable validation success
 * Based on the design document's test data generator specification
 */
const intermediateModelEventArbitrary = fc.record({
  type: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
  images: fc.array(
    fc.record({
      angle: fc.constantFrom('front', 'side', 'top', 'iso'),
      content: fc.base64String({ minLength: 100, maxLength: 1000 }),
    }),
    { minLength: 1, maxLength: 4 }
  ),
  validation: fc.record({
    success: fc.boolean(), // Note: can be true or false for testing
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 }),
});

/**
 * Generate intermediate model event with validation.success=true and non-empty images
 * These events SHOULD pass through the filter
 */
const validIntermediateModelEventArbitrary = fc.record({
  type: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
  images: fc.array(
    fc.record({
      angle: fc.constantFrom('front', 'side', 'top', 'iso'),
      content: fc.base64String({ minLength: 100, maxLength: 1000 }),
    }),
    { minLength: 1, maxLength: 4 } // At least 1 image
  ),
  validation: fc.record({
    success: fc.constant(true as const), // Always true
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 }),
});

/**
 * Generate intermediate model event with validation.success=false
 * These events SHOULD be filtered out
 */
const invalidValidationIntermediateModelEventArbitrary = fc.record({
  type: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
  images: fc.array(
    fc.record({
      angle: fc.constantFrom('front', 'side', 'top', 'iso'),
      content: fc.base64String({ minLength: 100, maxLength: 1000 }),
    }),
    { minLength: 1, maxLength: 4 }
  ),
  validation: fc.record({
    success: fc.constant(false as const), // Always false
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 }),
});

/**
 * Generate intermediate model event with empty images array
 * These events SHOULD be filtered out (render failed)
 */
const emptyImagesIntermediateModelEventArbitrary = fc.record({
  type: fc.constant('intermediate_model' as const),
  iteration: fc.integer({ min: 1, max: 10 }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
  images: fc.constant([]), // Empty images array
  validation: fc.record({
    success: fc.constant(true as const), // Validation passed but render failed
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 })),
  timestamp: fc.integer({ min: 0 }),
});

// ============================================================================
// Property Tests
// ============================================================================

describe('EventFilter Property Tests - Internal Operations Filtering', () => {
  let filter: EventFilter;

  beforeEach(() => {
    filter = new EventFilter();
  });

  describe('Property 4: Internal Operations Filtering', () => {
    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * For any tool call event where the tool name is in the hidden tools list (e.g., 'imageSearch'),
     * the EventFilter SHALL return null, preventing the event from reaching the user's stream.
     */
    it('should return null for any tool call event with a hidden tool name (imageSearch)', () => {
      fc.assert(
        fc.property(hiddenToolCallEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as StreamEvent);

          // Assert - hidden tool calls should be filtered out (return null)
          expect(result).toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * For any tool call event where the tool name is NOT in the hidden tools list,
     * the EventFilter SHALL return the event, allowing it to reach the user's stream.
     */
    it('should return the event for any tool call event with a non-hidden tool name', () => {
      fc.assert(
        fc.property(visibleToolCallEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as StreamEvent);

          // Assert - non-hidden tool calls should pass through
          expect(result).not.toBeNull();
          expect(result).toEqual(event);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * For any tool call event, the filter result should be deterministic:
     * - If tool is in hidden list -> return null
     * - If tool is NOT in hidden list -> return the original event
     */
    it('should deterministically filter based on tool name presence in hidden list', () => {
      fc.assert(
        fc.property(toolCallEventArbitrary, (event) => {
          // Arrange - get the hidden tools list
          const hiddenTools = defaultFilterConfig.hideToolCalls;

          // Act - filter the event
          const result = filter.filter(event as StreamEvent);

          // Assert - result depends on whether tool is in hidden list
          if (hiddenTools.includes(event.tool)) {
            expect(result).toBeNull();
          } else {
            expect(result).not.toBeNull();
            expect(result).toEqual(event);
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * The filter should be idempotent for visible events:
     * filtering a visible event multiple times should always return the same event.
     */
    it('should be idempotent for visible tool call events', () => {
      fc.assert(
        fc.property(visibleToolCallEventArbitrary, (event) => {
          // Act - filter the event multiple times
          const result1 = filter.filter(event as StreamEvent);
          const result2 = filter.filter(event as StreamEvent);

          // Assert - results should be identical
          expect(result1).toEqual(result2);
          expect(result1).toEqual(event);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * The filter should preserve all fields of visible tool call events.
     */
    it('should preserve all fields of visible tool call events', () => {
      fc.assert(
        fc.property(visibleToolCallEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as StreamEvent) as ToolCallEvent;

          // Assert - all fields should be preserved
          expect(result).not.toBeNull();
          expect(result.type).toBe(event.type);
          expect(result.tool).toBe(event.tool);
          expect(result.input).toEqual(event.input);
          expect(result.timestamp).toBe(event.timestamp);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 4: Internal Operations Filtering
     *
     * **Validates: Requirements 4.5, 6.4, 6.5**
     *
     * The default configuration should have 'imageSearch' in the hidden tools list.
     */
    it('should have imageSearch in the default hidden tools list', () => {
      // Assert - imageSearch should be in the default hidden tools list
      expect(defaultFilterConfig.hideToolCalls).toContain('imageSearch');
      expect(filter.isToolHidden('imageSearch')).toBe(true);
    });
  });

  // ==========================================================================
  // Property 1: Intermediate Model Filtering
  // ==========================================================================

  describe('Property 1: Intermediate Model Filtering', () => {
    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * For any intermediate_model event with validation.success=true AND non-empty images,
     * the EventFilter SHALL return the event, allowing it to reach the user's stream.
     */
    it('should pass through events with validation.success=true AND non-empty images', () => {
      fc.assert(
        fc.property(validIntermediateModelEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as unknown as StreamEvent);

          // Assert - valid events should pass through
          expect(result).not.toBeNull();
          expect(result).toEqual(event);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * For any intermediate_model event with validation.success=false,
     * the EventFilter SHALL return null, filtering out the event.
     */
    it('should filter out events with validation.success=false', () => {
      fc.assert(
        fc.property(invalidValidationIntermediateModelEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as unknown as StreamEvent);

          // Assert - invalid validation events should be filtered out
          expect(result).toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * For any intermediate_model event with empty images array (render failed),
     * the EventFilter SHALL return null, filtering out the event.
     */
    it('should filter out events with empty images array (render failed)', () => {
      fc.assert(
        fc.property(emptyImagesIntermediateModelEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as unknown as StreamEvent);

          // Assert - empty images events should be filtered out
          expect(result).toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * For any intermediate_model event, the filter result should be deterministic:
     * - If validation.success=true AND images.length > 0 -> return the event
     * - Otherwise -> return null
     */
    it('should deterministically filter based on validation success AND images presence', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as unknown as StreamEvent);

          // Assert - result depends on validation.success AND images presence
          const shouldPass = event.validation.success === true && event.images.length > 0;

          if (shouldPass) {
            expect(result).not.toBeNull();
            expect(result).toEqual(event);
          } else {
            expect(result).toBeNull();
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * The filter should preserve all fields of valid intermediate model events.
     */
    it('should preserve all fields of valid intermediate model events', () => {
      fc.assert(
        fc.property(validIntermediateModelEventArbitrary, (event) => {
          // Act - filter the event
          const result = filter.filter(event as unknown as StreamEvent) as IntermediateModelEvent;

          // Assert - all fields should be preserved
          expect(result).not.toBeNull();
          expect(result.type).toBe('intermediate_model');
          expect(result.iteration).toBe(event.iteration);
          expect(result.code).toBe(event.code);
          expect(result.images).toEqual(event.images);
          expect(result.validation).toEqual(event.validation);
          expect(result.visualScore).toBe(event.visualScore);
          expect(result.timestamp).toBe(event.timestamp);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Feature: intermediate-progress-display, Property 1: Intermediate Model Filtering
     *
     * **Validates: Requirements 1.6, 6.1, 6.2**
     *
     * The filter should be idempotent for valid intermediate model events:
     * filtering a valid event multiple times should always return the same event.
     */
    it('should be idempotent for valid intermediate model events', () => {
      fc.assert(
        fc.property(validIntermediateModelEventArbitrary, (event) => {
          // Act - filter the event multiple times
          const result1 = filter.filter(event as unknown as StreamEvent);
          const result2 = filter.filter(event as unknown as StreamEvent);

          // Assert - results should be identical
          expect(result1).toEqual(result2);
          expect(result1).toEqual(event);
        }),
        { numRuns: 5 }
      );
    });
  });
});
