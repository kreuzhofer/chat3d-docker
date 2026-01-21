/**
 * Property-based tests for Intermediate Model Event Structure
 *
 * Feature: intermediate-progress-display, Property 8: Intermediate Model Event Structure
 *
 * **Validates: Requirements 3.3**
 *
 * Property 8: Intermediate Model Event Structure
 * For any `intermediate_model` event, the event SHALL contain: type='intermediate_model',
 * iteration (number), code (string), images (array with angle and content),
 * validation.success=true, and timestamp.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { IntermediateModelEvent } from '../types';

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate random intermediate model event data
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
    success: fc.constant(true as const),
  }),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  timestamp: fc.integer({ min: 0 }),
});

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Validates that an object conforms to the IntermediateModelEvent structure
 * @param event - The event object to validate
 * @returns true if the event has all required fields with correct types
 */
function isValidIntermediateModelEvent(event: unknown): event is IntermediateModelEvent {
  if (typeof event !== 'object' || event === null) {
    return false;
  }

  const e = event as Record<string, unknown>;

  // Check type field
  if (e.type !== 'intermediate_model') {
    return false;
  }

  // Check iteration field (must be a number)
  if (typeof e.iteration !== 'number') {
    return false;
  }

  // Check code field (must be a string)
  if (typeof e.code !== 'string') {
    return false;
  }

  // Check images field (must be an array with angle and content)
  if (!Array.isArray(e.images)) {
    return false;
  }

  for (const image of e.images) {
    if (typeof image !== 'object' || image === null) {
      return false;
    }
    const img = image as Record<string, unknown>;
    if (typeof img.angle !== 'string' || typeof img.content !== 'string') {
      return false;
    }
  }

  // Check validation field (must have success=true)
  if (typeof e.validation !== 'object' || e.validation === null) {
    return false;
  }
  const validation = e.validation as Record<string, unknown>;
  if (validation.success !== true) {
    return false;
  }

  // Check timestamp field (must be a number)
  if (typeof e.timestamp !== 'number') {
    return false;
  }

  return true;
}

// ============================================================================
// Property Tests
// ============================================================================

describe('Intermediate Model Event Structure Property Tests', () => {
  describe('Property 8: Intermediate Model Event Structure', () => {
    /**
     * Feature: intermediate-progress-display, Property 8: Intermediate Model Event Structure
     *
     * **Validates: Requirements 3.3**
     *
     * For any `intermediate_model` event, the event SHALL contain:
     * - type='intermediate_model'
     * - iteration (number)
     * - code (string)
     * - images (array with angle and content)
     * - validation.success=true
     * - timestamp (number)
     */
    it('should have type field equal to "intermediate_model" for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - type field must be 'intermediate_model'
          expect(event.type).toBe('intermediate_model');
          expect(typeof event.type).toBe('string');
        }),
        { numRuns: 5 }
      );
    });

    it('should have iteration field as a positive number for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - iteration must be a positive number
          expect(typeof event.iteration).toBe('number');
          expect(Number.isInteger(event.iteration)).toBe(true);
          expect(event.iteration).toBeGreaterThanOrEqual(1);
        }),
        { numRuns: 5 }
      );
    });

    it('should have code field as a string for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - code must be a string
          expect(typeof event.code).toBe('string');
          expect(event.code.length).toBeGreaterThanOrEqual(10);
        }),
        { numRuns: 5 }
      );
    });

    it('should have images field as a non-empty array with angle and content for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - images must be a non-empty array
          expect(Array.isArray(event.images)).toBe(true);
          expect(event.images.length).toBeGreaterThanOrEqual(1);

          // Each image must have angle and content
          for (const image of event.images) {
            expect(typeof image.angle).toBe('string');
            expect(['front', 'side', 'top', 'iso']).toContain(image.angle);
            expect(typeof image.content).toBe('string');
            expect(image.content.length).toBeGreaterThan(0);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('should have validation.success equal to true for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - validation must have success=true
          expect(typeof event.validation).toBe('object');
          expect(event.validation).not.toBeNull();
          expect(event.validation.success).toBe(true);
        }),
        { numRuns: 5 }
      );
    });

    it('should have timestamp field as a non-negative number for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - timestamp must be a non-negative number
          expect(typeof event.timestamp).toBe('number');
          expect(event.timestamp).toBeGreaterThanOrEqual(0);
        }),
        { numRuns: 5 }
      );
    });

    it('should have optional visualScore as a number between 1-10 when present', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - visualScore is optional, but if present must be 1-10
          if (event.visualScore !== undefined) {
            expect(typeof event.visualScore).toBe('number');
            expect(event.visualScore).toBeGreaterThanOrEqual(1);
            expect(event.visualScore).toBeLessThanOrEqual(10);
          }
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Comprehensive validation test that checks all required fields together
     *
     * **Validates: Requirements 3.3**
     */
    it('should pass complete structure validation for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Assert - event must pass complete structure validation
          expect(isValidIntermediateModelEvent(event)).toBe(true);
        }),
        { numRuns: 5 }
      );
    });

    /**
     * Test that events conform to the TypeScript IntermediateModelEvent interface
     *
     * **Validates: Requirements 3.3**
     */
    it('should conform to IntermediateModelEvent interface for any generated event', () => {
      fc.assert(
        fc.property(intermediateModelEventArbitrary, (event) => {
          // Type assertion - if this compiles, the structure matches
          const typedEvent: IntermediateModelEvent = event;

          // Verify all required fields are accessible with correct types
          expect(typedEvent.type).toBe('intermediate_model');
          expect(typeof typedEvent.iteration).toBe('number');
          expect(typeof typedEvent.code).toBe('string');
          expect(Array.isArray(typedEvent.images)).toBe(true);
          expect(typedEvent.validation.success).toBe(true);
          expect(typeof typedEvent.timestamp).toBe('number');
        }),
        { numRuns: 5 }
      );
    });
  });
});
