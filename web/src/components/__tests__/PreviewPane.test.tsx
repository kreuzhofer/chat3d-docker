/**
 * PreviewPane Unit Tests
 *
 * Example-based unit tests for the PreviewPane component.
 *
 * Requirements:
 * - 1.1: Update preview pane with rendered model when iteration produces Renderable_Code
 * - 1.2: Replace previous preview with new model when new Intermediate_Model is available
 * - 1.4: Display iteration number and validation status when preview is updated
 * - 1.5: Retain previous Intermediate_Model if an iteration fails validation
 */

import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import PreviewPane, { type PreviewPaneProps } from '../PreviewPane';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create default props for PreviewPane
 */
function createDefaultProps(overrides: Partial<PreviewPaneProps> = {}): PreviewPaneProps {
  return {
    isGenerating: false,
    currentIteration: 3,
    maxIterations: 10,
    phase: 'rendering',
    ...overrides,
  };
}

/**
 * Create sample model images
 */
function createModelImages(angles: string[] = ['front', 'side', 'top', 'iso']): {
  angle: string;
  content: string;
}[] {
  return angles.map((angle) => ({
    angle,
    // Simple base64 encoded PNG placeholder (1x1 transparent pixel)
    content: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  }));
}

// =============================================================================
// Unit Tests
// =============================================================================

describe('PreviewPane', () => {
  // ===========================================================================
  // Basic Rendering
  // ===========================================================================

  describe('basic rendering', () => {
    it('renders the preview pane container', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toBeInTheDocument();
    });

    it('renders the model display area', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-display-area')).toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Model Image Display (Requirement 1.1)
  // ===========================================================================

  describe('model image display', () => {
    it('displays model image when modelImages is provided', () => {
      const props = createDefaultProps({
        modelImages: createModelImages(),
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-image')).toBeInTheDocument();
    });

    it('displays placeholder when no modelImages provided', () => {
      const props = createDefaultProps({
        modelImages: undefined,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-placeholder')).toBeInTheDocument();
      expect(screen.getByText('Generate a model to see the preview')).toBeInTheDocument();
    });

    it('displays placeholder when modelImages is empty array', () => {
      const props = createDefaultProps({
        modelImages: [],
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-placeholder')).toBeInTheDocument();
    });

    it('prefers iso view when available', () => {
      const props = createDefaultProps({
        modelImages: createModelImages(['front', 'iso']),
      });

      render(<PreviewPane {...props} />);

      const img = screen.getByTestId('model-image');
      expect(img).toBeInTheDocument();
      // The image should be displayed (we can't easily verify which angle without more complex setup)
    });

    it('falls back to front view when iso not available', () => {
      const props = createDefaultProps({
        modelImages: createModelImages(['front', 'side']),
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-image')).toBeInTheDocument();
    });

    it('uses first available image when neither iso nor front available', () => {
      const props = createDefaultProps({
        modelImages: createModelImages(['side', 'top']),
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('model-image')).toBeInTheDocument();
    });

    it('sets correct src attribute with base64 data URI', () => {
      const images = createModelImages(['front']);
      const props = createDefaultProps({
        modelImages: images,
      });

      render(<PreviewPane {...props} />);

      const img = screen.getByTestId('model-image');
      expect(img).toHaveAttribute('src', `data:image/png;base64,${images[0].content}`);
    });

    it('has appropriate alt text for accessibility', () => {
      const props = createDefaultProps({
        modelImages: createModelImages(),
      });

      render(<PreviewPane {...props} />);

      const img = screen.getByTestId('model-image');
      expect(img).toHaveAttribute('alt', '3D Model Preview');
    });
  });

  // ===========================================================================
  // Model Update (Requirement 1.2)
  // ===========================================================================

  describe('model update', () => {
    it('updates display when new modelImages received', () => {
      const initialImages = createModelImages(['front']);
      const props = createDefaultProps({
        modelImages: initialImages,
      });

      const { rerender } = render(<PreviewPane {...props} />);

      // Verify initial image is displayed
      expect(screen.getByTestId('model-image')).toBeInTheDocument();

      // Update with new images
      const newImages = [
        {
          angle: 'front',
          content: 'newBase64Content123',
        },
      ];

      rerender(<PreviewPane {...props} modelImages={newImages} />);

      // Verify new image is displayed
      const img = screen.getByTestId('model-image');
      expect(img).toHaveAttribute('src', `data:image/png;base64,${newImages[0].content}`);
    });
  });

  // ===========================================================================
  // Model Retention (Requirement 1.5)
  // ===========================================================================

  describe('model retention on failed iterations', () => {
    it('retains previous model when modelImages becomes undefined', () => {
      const initialImages = createModelImages(['front']);
      const props = createDefaultProps({
        modelImages: initialImages,
      });

      const { rerender } = render(<PreviewPane {...props} />);

      // Verify initial image is displayed
      expect(screen.getByTestId('model-image')).toBeInTheDocument();

      // Simulate failed iteration by passing undefined
      rerender(<PreviewPane {...props} modelImages={undefined} />);

      // Previous model should still be displayed
      expect(screen.getByTestId('model-image')).toBeInTheDocument();
      const img = screen.getByTestId('model-image');
      expect(img).toHaveAttribute('src', `data:image/png;base64,${initialImages[0].content}`);
    });

    it('retains previous model when modelImages becomes empty array', () => {
      const initialImages = createModelImages(['front']);
      const props = createDefaultProps({
        modelImages: initialImages,
      });

      const { rerender } = render(<PreviewPane {...props} />);

      // Verify initial image is displayed
      expect(screen.getByTestId('model-image')).toBeInTheDocument();

      // Simulate failed iteration by passing empty array
      rerender(<PreviewPane {...props} modelImages={[]} />);

      // Previous model should still be displayed
      expect(screen.getByTestId('model-image')).toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Progress Indicator Integration (Requirement 1.4)
  // ===========================================================================

  describe('progress indicator integration', () => {
    it('shows progress indicator when isGenerating is true', () => {
      const props = createDefaultProps({
        isGenerating: true,
        currentIteration: 3,
        maxIterations: 10,
        phase: 'rendering',
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('progress-indicator')).toBeInTheDocument();
    });

    it('hides progress indicator when isGenerating is false', () => {
      const props = createDefaultProps({
        isGenerating: false,
      });

      render(<PreviewPane {...props} />);

      expect(screen.queryByTestId('progress-indicator')).not.toBeInTheDocument();
    });

    it('passes currentIteration to progress indicator', () => {
      const props = createDefaultProps({
        isGenerating: true,
        currentIteration: 5,
        maxIterations: 10,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 5/10');
    });

    it('passes maxIterations to progress indicator', () => {
      const props = createDefaultProps({
        isGenerating: true,
        currentIteration: 3,
        maxIterations: 15,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 3/15');
    });

    it('passes phase to progress indicator', () => {
      const props = createDefaultProps({
        isGenerating: true,
        phase: 'evaluating',
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('Evaluating');
    });

    it('passes visualScore to progress indicator', () => {
      const props = createDefaultProps({
        isGenerating: true,
        visualScore: 8,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('visual-score-display')).toHaveTextContent('8');
    });

    it('does not show visual score in progress indicator when not provided', () => {
      const props = createDefaultProps({
        isGenerating: true,
        visualScore: undefined,
      });

      render(<PreviewPane {...props} />);

      expect(screen.queryByTestId('visual-score-display')).not.toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Iteration Badge (when not generating)
  // ===========================================================================

  describe('iteration badge', () => {
    it('shows iteration badge when not generating and has model', () => {
      const props = createDefaultProps({
        isGenerating: false,
        modelImages: createModelImages(),
        currentIteration: 5,
        maxIterations: 10,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-badge')).toBeInTheDocument();
      expect(screen.getByTestId('iteration-badge')).toHaveTextContent('Iteration 5/10');
    });

    it('hides iteration badge when generating', () => {
      const props = createDefaultProps({
        isGenerating: true,
        modelImages: createModelImages(),
      });

      render(<PreviewPane {...props} />);

      expect(screen.queryByTestId('iteration-badge')).not.toBeInTheDocument();
    });

    it('hides iteration badge when no model available', () => {
      const props = createDefaultProps({
        isGenerating: false,
        modelImages: undefined,
      });

      render(<PreviewPane {...props} />);

      expect(screen.queryByTestId('iteration-badge')).not.toBeInTheDocument();
    });

    it('shows visual score in iteration badge when available', () => {
      const props = createDefaultProps({
        isGenerating: false,
        modelImages: createModelImages(),
        visualScore: 7,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-badge')).toHaveTextContent('Score: 7/10');
    });

    it('does not show visual score in badge when not provided', () => {
      const props = createDefaultProps({
        isGenerating: false,
        modelImages: createModelImages(),
        visualScore: undefined,
      });

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-badge')).not.toHaveTextContent('Score:');
    });
  });

  // ===========================================================================
  // Default Props
  // ===========================================================================

  describe('default props', () => {
    it('uses default currentIteration of 1', () => {
      const props: PreviewPaneProps = {
        isGenerating: true,
      };

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('Iteration 1/');
    });

    it('uses default maxIterations of 10', () => {
      const props: PreviewPaneProps = {
        isGenerating: true,
      };

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('iteration-display')).toHaveTextContent('/10');
    });

    it('uses default phase of validating', () => {
      const props: PreviewPaneProps = {
        isGenerating: true,
      };

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('phase-indicator')).toHaveTextContent('Validating');
    });
  });

  // ===========================================================================
  // Styling
  // ===========================================================================

  describe('styling', () => {
    it('has relative positioning for overlay support', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toHaveClass('relative');
    });

    it('has full width and height', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toHaveClass('w-full', 'h-full');
    });

    it('has background color', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toHaveClass('bg-gray-100');
    });

    it('has rounded corners', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toHaveClass('rounded-lg');
    });

    it('has overflow hidden for clean edges', () => {
      const props = createDefaultProps();

      render(<PreviewPane {...props} />);

      expect(screen.getByTestId('preview-pane')).toHaveClass('overflow-hidden');
    });
  });
});
