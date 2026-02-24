import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { IterationTracker, AttemptInput, VisualResult, ModelIteration } from '../iterationTracker';

/**
 * Property-based tests for IterationTracker
 * 
 * Feature: iterative-generation-loop
 * Feature: intelligent-agent-refinement
 */

// Arbitrary for visual results
const visualResultArbitrary = fc.record({
  score: fc.integer({ min: 1, max: 10 }),
  issues: fc.array(fc.string(), { maxLength: 3 }),
  suggestions: fc.array(fc.string(), { maxLength: 3 }),
  looksCorrect: fc.boolean()
});

// Arbitrary for attempt inputs
const attemptInputArbitrary: fc.Arbitrary<AttemptInput> = fc.record({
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

describe('IterationTracker Property Tests', () => {
  /**
   * Property 3: Iteration Counting
   * 
   * For any sequence of recorded attempts, the IterationTracker's total count
   * SHALL equal the number of attempts recorded, counting each attempt exactly once.
   * 
   * **Validates: Requirements 3.1**
   */
  it('Property 3: Iteration Counting - count equals number of recorded attempts', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker();

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        // Count should equal the number of attempts recorded
        expect(tracker.getAttemptCount()).toBe(attempts.length);

        // Each attempt should have correct attempt number
        const recorded = tracker.getAttempts();
        for (let i = 0; i < recorded.length; i++) {
          expect(recorded[i].attemptNumber).toBe(i + 1);
        }
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Property 4: Stopping Conditions
   * 
   * For any IterationTracker state, shouldContinue() SHALL return false when either:
   * (a) the total iteration count reaches 10, or
   * (b) an attempt has score >= 8 and looksCorrect is true.
   * In all other cases with fewer than 10 iterations and no quality threshold met,
   * shouldContinue() SHALL return true.
   * 
   * **Validates: Requirements 3.2, 3.3**
   */
  it('Property 4: Stopping Conditions - stops at max iterations or quality threshold', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker(10, 8);

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const count = tracker.getAttemptCount();
        const recorded = tracker.getAttempts();

        // Check if quality threshold was met
        const qualityMet = recorded.some(
          a => a.visualResult &&
               a.visualResult.score >= 8 &&
               a.visualResult.looksCorrect
        );

        // Check if max iterations reached
        const maxReached = count >= 10;

        // shouldContinue should be false if either condition is met
        if (qualityMet || maxReached) {
          expect(tracker.shouldContinue()).toBe(false);
        } else {
          expect(tracker.shouldContinue()).toBe(true);
        }
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Property 5: Best Attempt Tracking
   * 
   * For any sequence of attempts recorded in the IterationTracker, getBestAttempt()
   * SHALL return the attempt with the highest visual score among all attempts that
   * passed validation. If no attempts passed validation, it SHALL return null.
   * 
   * **Validates: Requirements 3.4**
   */
  it('Property 5: Best Attempt Tracking - returns highest scored validated attempt', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker();

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const best = tracker.getBestAttempt();
        const recorded = tracker.getAttempts();

        // Find validated attempts with visual results
        const validatedWithVisual = recorded.filter(
          a => a.validationResult.success && a.visualResult
        );

        if (validatedWithVisual.length === 0) {
          // No validated attempts with visual results -> null
          expect(best).toBeNull();
        } else {
          // Should return the one with highest score
          expect(best).not.toBeNull();

          const maxScore = Math.max(
            ...validatedWithVisual.map(a => a.visualResult!.score)
          );

          expect(best!.visualResult!.score).toBe(maxScore);

          // Verify it's actually a validated attempt
          expect(best!.validationResult.success).toBe(true);
        }
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Additional property: Stop reason accuracy
   * 
   * The stop reason should accurately reflect the state.
   */
  it('Stop reason matches actual state', () => {
    fc.assert(
      fc.property(attemptSequenceArbitrary, (attempts) => {
        const tracker = new IterationTracker(10, 8);

        for (const attempt of attempts) {
          tracker.recordAttempt(attempt);
        }

        const stopReason = tracker.getStopReason();
        const recorded = tracker.getAttempts();

        const qualityMet = recorded.some(
          a => a.visualResult &&
               a.visualResult.score >= 8 &&
               a.visualResult.looksCorrect
        );

        if (qualityMet) {
          expect(stopReason).toBe('quality_achieved');
        } else if (recorded.length >= 10) {
          expect(stopReason).toBe('max_iterations');
        } else {
          expect(stopReason).toBe('in_progress');
        }
      }),
      { numRuns: 5 }
    );
  });
});


/**
 * Property-based tests for Model Evolution Tracking
 * 
 * **Feature: intelligent-agent-refinement, Property 3: Model Evolution Tracking**
 */
describe('IterationTracker Model Evolution Property Tests', () => {
  // Arbitrary for model iteration inputs
  const modelIterationInputArbitrary = fc.record({
    code: fc.string({ minLength: 1, maxLength: 200 }),
    prompt: fc.string({ minLength: 1, maxLength: 100 }),
    changes: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 5 }), { nil: undefined }),
    visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined })
  });

  // Arbitrary for sequences of iterations
  const iterationSequenceArbitrary = fc.array(modelIterationInputArbitrary, {
    minLength: 1,
    maxLength: 20
  });

  /**
   * Property 3: Model Evolution Tracking
   * 
   * For any conversation with N iterations, the model evolution tracker SHALL contain
   * exactly N entries, each with code, prompt, and timestamp.
   * 
   * **Validates: Requirements 1.5**
   */
  it('Property 3: Model Evolution Tracking - tracker contains exactly N entries for N iterations', () => {
    fc.assert(
      fc.property(iterationSequenceArbitrary, (iterations) => {
        const tracker = new IterationTracker();

        // Add all iterations
        for (const iter of iterations) {
          tracker.addIteration(iter.code, iter.prompt, iter.changes, iter.visualScore);
        }

        // Evolution count should equal number of iterations added
        expect(tracker.getEvolutionCount()).toBe(iterations.length);

        // Get the evolution history
        const history = tracker.getEvolutionHistory();
        expect(history.length).toBe(iterations.length);

        // Each entry should have code, prompt, and timestamp
        for (let i = 0; i < history.length; i++) {
          const entry = history[i];
          const input = iterations[i];

          // Required fields must be present
          expect(entry.code).toBe(input.code);
          expect(entry.prompt).toBe(input.prompt);
          expect(entry.timestamp).toBeInstanceOf(Date);

          // Iteration number should be sequential
          expect(entry.iterationNumber).toBe(i + 1);

          // Optional fields should match if provided
          if (input.changes !== undefined) {
            expect(entry.changes).toEqual(input.changes);
          }
          if (input.visualScore !== undefined) {
            expect(entry.visualScore).toBe(input.visualScore);
          }
        }
      }),
      { numRuns: 10 }
    );
  });

  /**
   * Additional property: Evolution history is immutable copy
   * 
   * getEvolutionHistory() should return a copy, not the internal array.
   */
  it('Evolution history returns immutable copy', () => {
    fc.assert(
      fc.property(iterationSequenceArbitrary, (iterations) => {
        const tracker = new IterationTracker();

        for (const iter of iterations) {
          tracker.addIteration(iter.code, iter.prompt, iter.changes, iter.visualScore);
        }

        const history1 = tracker.getEvolutionHistory();
        const history2 = tracker.getEvolutionHistory();

        // Should be equal but not the same reference
        expect(history1).toEqual(history2);
        expect(history1).not.toBe(history2);

        // Modifying returned array should not affect tracker
        history1.push({
          iterationNumber: 999,
          code: 'modified',
          prompt: 'modified',
          timestamp: new Date()
        });

        expect(tracker.getEvolutionCount()).toBe(iterations.length);
      }),
      { numRuns: 10 }
    );
  });

  /**
   * Additional property: Latest iteration is always the most recent
   */
  it('Latest iteration is always the most recently added', () => {
    fc.assert(
      fc.property(iterationSequenceArbitrary, (iterations) => {
        const tracker = new IterationTracker();

        for (const iter of iterations) {
          tracker.addIteration(iter.code, iter.prompt, iter.changes, iter.visualScore);
        }

        const latest = tracker.getLatestIteration();
        const lastInput = iterations[iterations.length - 1];

        expect(latest).toBeDefined();
        expect(latest!.code).toBe(lastInput.code);
        expect(latest!.prompt).toBe(lastInput.prompt);
        expect(latest!.iterationNumber).toBe(iterations.length);
      }),
      { numRuns: 10 }
    );
  });

  /**
   * Additional property: Conversation context includes evolution
   */
  it('Conversation context includes complete evolution history', () => {
    fc.assert(
      fc.property(iterationSequenceArbitrary, (iterations) => {
        const tracker = new IterationTracker();

        for (const iter of iterations) {
          tracker.addIteration(iter.code, iter.prompt, iter.changes, iter.visualScore);
        }

        const context = tracker.getConversationContext();

        // Context should have conversation ID
        expect(context.conversationId).toBeDefined();
        expect(typeof context.conversationId).toBe('string');

        // Context should include full evolution history
        expect(context.modelEvolution.length).toBe(iterations.length);

        // Current code should be from latest iteration
        const lastInput = iterations[iterations.length - 1];
        expect(context.currentCode).toBe(lastInput.code);
      }),
      { numRuns: 10 }
    );
  });

  /**
   * Additional property: Reset preserves evolution history
   */
  it('Reset for new cycle preserves evolution history', () => {
    fc.assert(
      fc.property(
        iterationSequenceArbitrary,
        attemptSequenceArbitrary,
        (iterations, attempts) => {
          const tracker = new IterationTracker();

          // Add iterations
          for (const iter of iterations) {
            tracker.addIteration(iter.code, iter.prompt, iter.changes, iter.visualScore);
          }

          // Add some attempts
          for (const attempt of attempts) {
            tracker.recordAttempt(attempt);
          }

          // Reset for new cycle
          tracker.resetForNewCycle();

          // Attempts should be cleared
          expect(tracker.getAttemptCount()).toBe(0);

          // Evolution history should be preserved
          expect(tracker.getEvolutionCount()).toBe(iterations.length);
        }
      ),
      { numRuns: 5 }
    );
  });
});
