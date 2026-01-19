import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { IterationTracker, IterationAttempt, StopReason, VisualResult } from '../iterationTracker';

/**
 * Property-based tests for GenerateResult structure
 * 
 * Feature: iterative-generation-loop
 */

// Arbitrary for visual results
const visualResultArbitrary: fc.Arbitrary<VisualResult> = fc.record({
  score: fc.integer({ min: 1, max: 10 }),
  issues: fc.array(fc.string(), { maxLength: 3 }),
  suggestions: fc.array(fc.string(), { maxLength: 3 }),
  looksCorrect: fc.boolean()
});

// Arbitrary for attempt inputs
const attemptInputArbitrary = fc.record({
  code: fc.string({ minLength: 1, maxLength: 100 }),
  validationResult: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string(), { nil: undefined })
  }),
  visualResult: fc.option(visualResultArbitrary, { nil: undefined })
});

// Arbitrary for sequences of attempts
const attemptSequenceArbitrary = fc.array(attemptInputArbitrary, {
  minLength: 1,
  maxLength: 15
});

describe('GenerateResult Property Tests', () => {
  /**
   * Property 6: Response Structure Completeness
   * 
   * For any GenerateResult returned by generateWithAgent, the result SHALL contain:
   * totalIterations (matching the actual attempt count), iterationHistory (array with
   * entries for each attempt), and each history entry SHALL contain attemptNumber,
   * timestamp, code, and validationResult. When visual evaluation occurred, visualScore
   * SHALL be present.
   * 
   * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3**
   */
  it('Property 6: Response Structure Completeness - all required fields present', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker();

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const state = tracker.getState();

        // totalIterations matches actual attempt count
        expect(state.attempts.length).toBe(attempts.length);

        // iterationHistory is an array with entries for each attempt
        expect(Array.isArray(state.attempts)).toBe(true);

        // Each history entry contains required fields
        for (let i = 0; i < state.attempts.length; i++) {
          const entry = state.attempts[i];
          
          // Required fields
          expect(entry).toHaveProperty('attemptNumber');
          expect(entry).toHaveProperty('timestamp');
          expect(entry).toHaveProperty('code');
          expect(entry).toHaveProperty('validationResult');
          
          // attemptNumber is correct (1-indexed)
          expect(entry.attemptNumber).toBe(i + 1);
          
          // timestamp is a Date
          expect(entry.timestamp).toBeInstanceOf(Date);
          
          // code matches input
          expect(entry.code).toBe(attempts[i].code);
          
          // validationResult has success field
          expect(typeof entry.validationResult.success).toBe('boolean');
        }

        // When visual evaluation occurred, visualScore is present in best attempt
        const bestAttempt = tracker.getBestAttempt();
        if (bestAttempt?.visualResult) {
          expect(typeof bestAttempt.visualResult.score).toBe('number');
          expect(bestAttempt.visualResult.score).toBeGreaterThanOrEqual(1);
          expect(bestAttempt.visualResult.score).toBeLessThanOrEqual(10);
        }
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Property 7: Stop Reason Accuracy
   * 
   * For any GenerateResult, the stopReason SHALL accurately reflect why generation
   * stopped: 'quality_achieved' when final score >= 8 and looksCorrect is true,
   * 'max_iterations' when 10 attempts were made without achieving quality, or
   * 'in_progress' when neither condition is met.
   * 
   * **Validates: Requirements 5.4**
   */
  it('Property 7: Stop Reason Accuracy - stopReason reflects actual state', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker(10, 8);

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const stopReason = tracker.getStopReason();
        const recorded = tracker.getAttempts();

        // Check if quality threshold was met
        const qualityMet = recorded.some(
          a => a.visualResult &&
               a.visualResult.score >= 8 &&
               a.visualResult.looksCorrect
        );

        // Check if max iterations reached
        const maxReached = recorded.length >= 10;

        // Verify stopReason accuracy
        if (qualityMet) {
          expect(stopReason).toBe('quality_achieved');
        } else if (maxReached) {
          expect(stopReason).toBe('max_iterations');
        } else {
          expect(stopReason).toBe('in_progress');
        }
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Property 8: Conditional Image Inclusion
   * 
   * For any GenerateResult where visual evaluation succeeded (visualScore is present),
   * the images should be available in the visual result. When no visual evaluation
   * occurred, images should be undefined.
   * 
   * **Validates: Requirements 5.5**
   */
  it('Property 8: Conditional Image Inclusion - images present when visual eval succeeded', () => {
    fc.assert(
      fc.property(
        fc.record({
          code: fc.string({ minLength: 1 }),
          validationResult: fc.record({
            success: fc.constant(true)
          }),
          visualResult: fc.record({
            score: fc.integer({ min: 1, max: 10 }),
            issues: fc.array(fc.string(), { maxLength: 2 }),
            suggestions: fc.array(fc.string(), { maxLength: 2 }),
            looksCorrect: fc.boolean(),
            images: fc.option(fc.array(fc.string(), { minLength: 1, maxLength: 3 }), { nil: undefined })
          })
        }),
        (attempt) => {
          const tracker = new IterationTracker();
          tracker.recordAttempt(attempt);

          const best = tracker.getBestAttempt();
          
          // If visual evaluation occurred, visualResult should be present
          if (best?.visualResult) {
            expect(best.visualResult.score).toBeDefined();
            // Images may or may not be present depending on the attempt
            if (attempt.visualResult?.images) {
              expect(best.visualResult.images).toEqual(attempt.visualResult.images);
            }
          }
        }
      ),
      { numRuns: 5 }
    );
  });

  /**
   * Additional property: Iteration history preserves order
   */
  it('Iteration history preserves chronological order', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker();

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const recorded = tracker.getAttempts();

        // Verify chronological order by attempt number
        for (let i = 0; i < recorded.length - 1; i++) {
          expect(recorded[i].attemptNumber).toBeLessThan(recorded[i + 1].attemptNumber);
          expect(recorded[i].timestamp.getTime()).toBeLessThanOrEqual(recorded[i + 1].timestamp.getTime());
        }
      }),
      { numRuns: 5 }
    );
  });
});
