/**
 * ProgressIndicator Property Tests
 *
 * Property-based tests for the ProgressIndicator component that validates
 * progress state display during model generation.
 *
 * Feature: intermediate-progress-display, Property 3: Progress Indicator State Display
 * **Validates: Requirements 1.3, 5.1, 5.2, 5.3, 5.4**
 *
 * @see Requirements 1.3, 5.1, 5.2, 5.3, 5.4
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProgressIndicator from '../ProgressIndicator';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate random progress state
 * Per design document specification
 */
const progressStateArbitrary = fc.record({
  currentIteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.integer({ min: 1, max: 10 }),
  phase: fc.constantFrom('validating' as const, 'rendering' as const, 'evaluating' as const),
  visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
});

/**
 * Generate progress state where currentIteration <= maxIterations
 * This ensures valid iteration relationships
 */
const validProgressStateArbitrary = fc
  .record({
    maxIterations: fc.integer({ min: 1, max: 10 }),
    phase: fc.constantFrom('validating' as const, 'rendering' as const, 'evaluating' as const),
    visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  })
  .chain((state) =>
    fc.record({
      currentIteration: fc.integer({ min: 1, max: state.maxIterations }),
      maxIterations: fc.constant(state.maxIterations),
      phase: fc.constant(state.phase),
      visualScore: fc.constant(state.visualScore),
    })
  );

// =============================================================================
// Property Tests
// =============================================================================

describe('ProgressIndicator property tests', () => {
  describe('Property 3: Progress Indicator State Display', () => {
    /**
     * Feature: intermediate-progress-display, Property 3: Progress Indicator State Display
     * **Validates: Requirements 1.3, 5.1, 5.2, 5.3, 5.4**
     *
     * For any progress state with isGenerating=true (visible=true), the ProgressIndicator
     * component SHALL render with: the progress overlay visible, current iteration number
     * displayed, maximum iterations displayed, current phase displayed, and visual score
     * displayed if available.
     */

    it('renders progress overlay when visible=true (Requirement 5.1)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Progress overlay should be visible
          const indicator = screen.getByTestId('progress-indicator');
          expect(indicator).toBeInTheDocument();

          // Should have overlay positioning (absolute positioning for overlay)
          expect(indicator).toHaveClass('absolute');
          expect(indicator).toHaveClass('z-10');
        }),
        { numRuns: 5 }
      );
    });

    it('displays current iteration number (Requirement 5.2)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Current iteration should be displayed
          const iterationDisplay = screen.getByTestId('iteration-display');
          expect(iterationDisplay).toBeInTheDocument();
          expect(iterationDisplay.textContent).toContain(String(state.currentIteration));
        }),
        { numRuns: 5 }
      );
    });

    it('displays maximum iterations (Requirement 5.2)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Max iterations should be displayed
          const iterationDisplay = screen.getByTestId('iteration-display');
          expect(iterationDisplay).toBeInTheDocument();
          expect(iterationDisplay.textContent).toContain(String(state.maxIterations));
        }),
        { numRuns: 5 }
      );
    });

    it('displays iteration in correct format "Iteration X/Y" (Requirement 5.2)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Should display in format "Iteration X/Y"
          const iterationDisplay = screen.getByTestId('iteration-display');
          expect(iterationDisplay).toHaveTextContent(
            `Iteration ${state.currentIteration}/${state.maxIterations}`
          );
        }),
        { numRuns: 5 }
      );
    });

    it('displays current phase (Requirement 5.4)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Phase indicator should be displayed
          const phaseIndicator = screen.getByTestId('phase-indicator');
          expect(phaseIndicator).toBeInTheDocument();

          // Phase label should match the phase (capitalized)
          const expectedLabel =
            state.phase.charAt(0).toUpperCase() + state.phase.slice(1);
          expect(phaseIndicator.textContent).toContain(expectedLabel);
        }),
        { numRuns: 5 }
      );
    });

    it('displays visual score when provided (Requirement 5.3)', () => {
      // Generate states that always have a visual score
      const stateWithScoreArbitrary = fc
        .record({
          maxIterations: fc.integer({ min: 1, max: 10 }),
          phase: fc.constantFrom('validating' as const, 'rendering' as const, 'evaluating' as const),
          visualScore: fc.integer({ min: 1, max: 10 }),
        })
        .chain((state) =>
          fc.record({
            currentIteration: fc.integer({ min: 1, max: state.maxIterations }),
            maxIterations: fc.constant(state.maxIterations),
            phase: fc.constant(state.phase),
            visualScore: fc.constant(state.visualScore),
          })
        );

      fc.assert(
        fc.property(stateWithScoreArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Visual score display should be present
          const scoreDisplay = screen.getByTestId('visual-score-display');
          expect(scoreDisplay).toBeInTheDocument();

          // Should display the score value
          expect(scoreDisplay.textContent).toContain(String(state.visualScore));

          // Should display the "/10" suffix
          expect(scoreDisplay.textContent).toContain('/10');
        }),
        { numRuns: 5 }
      );
    });

    it('does not display visual score when not provided (Requirement 5.3)', () => {
      // Generate states without visual score
      const stateWithoutScoreArbitrary = fc
        .record({
          maxIterations: fc.integer({ min: 1, max: 10 }),
          phase: fc.constantFrom('validating' as const, 'rendering' as const, 'evaluating' as const),
        })
        .chain((state) =>
          fc.record({
            currentIteration: fc.integer({ min: 1, max: state.maxIterations }),
            maxIterations: fc.constant(state.maxIterations),
            phase: fc.constant(state.phase),
          })
        );

      fc.assert(
        fc.property(stateWithoutScoreArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={undefined}
              visible={true}
            />
          );

          // Visual score display should NOT be present
          expect(screen.queryByTestId('visual-score-display')).not.toBeInTheDocument();
        }),
        { numRuns: 5 }
      );
    });

    it('does not render when visible=false (Requirement 5.5)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          const { container } = render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={false}
            />
          );

          // Should not render anything
          expect(container.firstChild).toBeNull();
          expect(screen.queryByTestId('progress-indicator')).not.toBeInTheDocument();
        }),
        { numRuns: 5 }
      );
    });

    it('displays progress bar with correct aria attributes (Requirement 1.3)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // Progress bar should be present with correct aria attributes
          const progressBar = screen.getByTestId('progress-bar');
          expect(progressBar).toBeInTheDocument();
          expect(progressBar).toHaveAttribute('role', 'progressbar');
          expect(progressBar).toHaveAttribute('aria-valuenow', String(state.currentIteration));
          expect(progressBar).toHaveAttribute('aria-valuemax', String(state.maxIterations));
        }),
        { numRuns: 5 }
      );
    });

    it('all required elements are present when visible (combined property)', () => {
      fc.assert(
        fc.property(validProgressStateArbitrary, (state) => {
          cleanup();
          render(
            <ProgressIndicator
              currentIteration={state.currentIteration}
              maxIterations={state.maxIterations}
              phase={state.phase}
              visualScore={state.visualScore}
              visible={true}
            />
          );

          // All required elements should be present
          expect(screen.getByTestId('progress-indicator')).toBeInTheDocument();
          expect(screen.getByTestId('iteration-display')).toBeInTheDocument();
          expect(screen.getByTestId('phase-indicator')).toBeInTheDocument();
          expect(screen.getByTestId('progress-bar')).toBeInTheDocument();

          // Visual score should be present only if provided
          if (state.visualScore !== undefined) {
            expect(screen.getByTestId('visual-score-display')).toBeInTheDocument();
          } else {
            expect(screen.queryByTestId('visual-score-display')).not.toBeInTheDocument();
          }
        }),
        { numRuns: 5 }
      );
    });
  });
});
