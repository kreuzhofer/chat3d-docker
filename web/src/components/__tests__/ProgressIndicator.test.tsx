/**
 * ProgressIndicator Unit Tests
 *
 * Example-based unit tests for the ProgressIndicator component.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProgressIndicator, { type ProgressIndicatorProps } from '../ProgressIndicator';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create default props for ProgressIndicator
 */
function createDefaultProps(overrides: Partial<ProgressIndicatorProps> = {}): ProgressIndicatorProps {
  return {
    currentIteration: 3,
    maxIterations: 10,
    phase: 'rendering',
    visible: true,
    ...overrides,
  };
}

// =============================================================================
// Unit Tests
// =============================================================================

describe('ProgressIndicator', () => {
  // ===========================================================================
  // Visibility Control (Requirement 5.5)
  // ===========================================================================

  describe('visibility control', () => {
    it('renders when visible is true', () => {
      const props = createDefaultProps({ visible: true });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('progress-indicator')).toBeInTheDocument();
    });

    it('does not render when visible is false', () => {
      const props = createDefaultProps({ visible: false });

      render(<ProgressIndicator {...props} />);

      expect(screen.queryByTestId('progress-indicator')).not.toBeInTheDocument();
    });

    it('returns null when not visible', () => {
      const props = createDefaultProps({ visible: false });

      const { container } = render(<ProgressIndicator {...props} />);

      expect(container.firstChild).toBeNull();
    });
  });

  // ===========================================================================
  // Iteration Display (Requirement 5.2)
  // ===========================================================================

  describe('iteration display', () => {
    it('displays current iteration and max iterations', () => {
      const props = createDefaultProps({
        currentIteration: 5,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 5/10');
    });

    it('displays iteration 1 of 10', () => {
      const props = createDefaultProps({
        currentIteration: 1,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 1/10');
    });

    it('displays iteration 10 of 10', () => {
      const props = createDefaultProps({
        currentIteration: 10,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 10/10');
    });

    it('handles different max iteration values', () => {
      const props = createDefaultProps({
        currentIteration: 3,
        maxIterations: 5,
      });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 3/5');
    });
  });

  // ===========================================================================
  // Phase Indicator (Requirement 5.4)
  // ===========================================================================

  describe('phase indicator', () => {
    it('displays validating phase', () => {
      const props = createDefaultProps({ phase: 'validating' });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('Validating');
    });

    it('displays rendering phase', () => {
      const props = createDefaultProps({ phase: 'rendering' });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('Rendering');
    });

    it('displays evaluating phase', () => {
      const props = createDefaultProps({ phase: 'evaluating' });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('Evaluating');
    });

    it('has animated pulse indicator for validating phase', () => {
      const props = createDefaultProps({ phase: 'validating' });

      const { container } = render(<ProgressIndicator {...props} />);

      const pulseIndicator = container.querySelector('.animate-pulse');
      expect(pulseIndicator).toBeInTheDocument();
      expect(pulseIndicator).toHaveClass('bg-yellow-500');
    });

    it('has animated pulse indicator for rendering phase', () => {
      const props = createDefaultProps({ phase: 'rendering' });

      const { container } = render(<ProgressIndicator {...props} />);

      const pulseIndicator = container.querySelector('.animate-pulse');
      expect(pulseIndicator).toBeInTheDocument();
      expect(pulseIndicator).toHaveClass('bg-blue-500');
    });

    it('has animated pulse indicator for evaluating phase', () => {
      const props = createDefaultProps({ phase: 'evaluating' });

      const { container } = render(<ProgressIndicator {...props} />);

      const pulseIndicator = container.querySelector('.animate-pulse');
      expect(pulseIndicator).toBeInTheDocument();
      expect(pulseIndicator).toHaveClass('bg-purple-500');
    });
  });

  // ===========================================================================
  // Visual Score Display (Requirement 5.3)
  // ===========================================================================

  describe('visual score display', () => {
    it('displays visual score when provided', () => {
      const props = createDefaultProps({ visualScore: 7 });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('visual-score-display')).toBeInTheDocument();
      expect(screen.getByTestId('visual-score-display')).toHaveTextContent('7');
      expect(screen.getByTestId('visual-score-display')).toHaveTextContent('/10');
    });

    it('does not display visual score when not provided', () => {
      const props = createDefaultProps({ visualScore: undefined });

      render(<ProgressIndicator {...props} />);

      expect(screen.queryByTestId('visual-score-display')).not.toBeInTheDocument();
    });

    it('displays visual score of 1', () => {
      const props = createDefaultProps({ visualScore: 1 });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('visual-score-display')).toHaveTextContent('1');
    });

    it('displays visual score of 10', () => {
      const props = createDefaultProps({ visualScore: 10 });

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('visual-score-display')).toHaveTextContent('10');
    });

    it('displays visual score of 0', () => {
      const props = createDefaultProps({ visualScore: 0 });

      render(<ProgressIndicator {...props} />);

      // 0 is a valid score and should be displayed
      expect(screen.getByTestId('visual-score-display')).toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Progress Bar (Requirement 5.1)
  // ===========================================================================

  describe('progress bar', () => {
    it('renders progress bar element', () => {
      const props = createDefaultProps();

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('progress-bar')).toBeInTheDocument();
    });

    it('has correct aria attributes', () => {
      const props = createDefaultProps({
        currentIteration: 5,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      const progressBar = screen.getByTestId('progress-bar');
      expect(progressBar).toHaveAttribute('role', 'progressbar');
      expect(progressBar).toHaveAttribute('aria-valuenow', '5');
      expect(progressBar).toHaveAttribute('aria-valuemin', '1');
      expect(progressBar).toHaveAttribute('aria-valuemax', '10');
    });

    it('calculates correct progress percentage at 50%', () => {
      const props = createDefaultProps({
        currentIteration: 5,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      const progressBar = screen.getByTestId('progress-bar');
      expect(progressBar).toHaveStyle({ width: '50%' });
    });

    it('calculates correct progress percentage at 30%', () => {
      const props = createDefaultProps({
        currentIteration: 3,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      const progressBar = screen.getByTestId('progress-bar');
      expect(progressBar).toHaveStyle({ width: '30%' });
    });

    it('calculates correct progress percentage at 100%', () => {
      const props = createDefaultProps({
        currentIteration: 10,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      const progressBar = screen.getByTestId('progress-bar');
      expect(progressBar).toHaveStyle({ width: '100%' });
    });

    it('calculates correct progress percentage at 10%', () => {
      const props = createDefaultProps({
        currentIteration: 1,
        maxIterations: 10,
      });

      render(<ProgressIndicator {...props} />);

      const progressBar = screen.getByTestId('progress-bar');
      expect(progressBar).toHaveStyle({ width: '10%' });
    });
  });

  // ===========================================================================
  // Accessibility (Requirement 5.1)
  // ===========================================================================

  describe('accessibility', () => {
    it('has role="status" for screen readers', () => {
      const props = createDefaultProps();

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('progress-indicator')).toHaveAttribute('role', 'status');
    });

    it('has aria-live="polite" for announcements', () => {
      const props = createDefaultProps();

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('progress-indicator')).toHaveAttribute('aria-live', 'polite');
    });

    it('has aria-label for context', () => {
      const props = createDefaultProps();

      render(<ProgressIndicator {...props} />);

      expect(screen.getByTestId('progress-indicator')).toHaveAttribute(
        'aria-label',
        'Generation progress'
      );
    });
  });

  // ===========================================================================
  // Styling (Requirement 5.1)
  // ===========================================================================

  describe('styling', () => {
    it('has overlay positioning classes', () => {
      const props = createDefaultProps();

      render(<ProgressIndicator {...props} />);

      const indicator = screen.getByTestId('progress-indicator');
      expect(indicator).toHaveClass('absolute');
      expect(indicator).toHaveClass('z-10');
    });

    it('has backdrop blur for readability', () => {
      const props = createDefaultProps();

      const { container } = render(<ProgressIndicator {...props} />);

      const card = container.querySelector('.backdrop-blur-sm');
      expect(card).toBeInTheDocument();
    });

    it('has rounded corners and shadow', () => {
      const props = createDefaultProps();

      const { container } = render(<ProgressIndicator {...props} />);

      const card = container.querySelector('.rounded-lg.shadow-lg');
      expect(card).toBeInTheDocument();
    });

    it('has loading animation dots', () => {
      const props = createDefaultProps();

      const { container } = render(<ProgressIndicator {...props} />);

      const bouncingDots = container.querySelectorAll('.animate-bounce');
      expect(bouncingDots.length).toBe(3);
    });
  });
});
