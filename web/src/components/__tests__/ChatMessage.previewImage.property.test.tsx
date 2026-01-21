/**
 * ChatMessage Preview Image Property Tests
 *
 * Property-based tests for the ChatMessage component rendering agent-preview-image
 * messages during generation.
 *
 * Feature: intermediate-progress-display, Property 7: Preview Image Metadata Display
 * **Validates: Requirements 2.4, 2.5**
 *
 * @see Requirements 2.4, 2.5
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, screen } from '@testing-library/react';
import ChatMessage from '../ChatMessage';
import type { PreviewImageMessage } from '../../types/chat';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate a valid timestamp as Date object
 */
const timestampArbitrary = fc.date({
  min: new Date('2020-01-01'),
  max: new Date('2030-12-31'),
});

/**
 * Generate a minimal valid base64 PNG string (1x1 transparent pixel)
 */
const base64ImageArbitrary = fc.constant(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
);

/**
 * Generate a preview image message with iteration number
 */
const previewImageWithIterationArbitrary: fc.Arbitrary<PreviewImageMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-preview-image' as const),
  timestamp: timestampArbitrary,
  content: base64ImageArbitrary,
  context: fc.option(fc.stringMatching(/^[a-zA-Z0-9 ]{1,50}$/), { nil: undefined }),
  iteration: fc.integer({ min: 1, max: 10 }),
});

/**
 * Generate a preview image message without iteration number
 */
const previewImageWithoutIterationArbitrary: fc.Arbitrary<PreviewImageMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-preview-image' as const),
  timestamp: timestampArbitrary,
  content: base64ImageArbitrary,
  context: fc.option(fc.stringMatching(/^[a-zA-Z0-9 ]{1,50}$/), { nil: undefined }),
  iteration: fc.constant(undefined),
});

/**
 * Generate any preview image message (with or without iteration)
 */
const previewImageArbitrary: fc.Arbitrary<PreviewImageMessage> = fc.oneof(
  previewImageWithIterationArbitrary,
  previewImageWithoutIterationArbitrary
);

// =============================================================================
// Property Tests
// =============================================================================

describe('ChatMessage preview image property tests', () => {
  describe('Property 7: Preview Image Metadata Display', () => {
    /**
     * Feature: intermediate-progress-display, Property 7: Preview Image Metadata Display
     * **Validates: Requirements 2.4, 2.5**
     *
     * For any preview image message, the rendered output SHALL include:
     * the timestamp, and if an iteration number is present, the iteration context.
     */

    it('preview image messages always display timestamp', () => {
      fc.assert(
        fc.property(previewImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should contain a timestamp element
          const timestampElement = container.querySelector('[data-testid="preview-image-timestamp"]');
          expect(timestampElement).not.toBeNull();

          // Timestamp should contain time format (HH:MM)
          const timestampText = timestampElement?.textContent || '';
          expect(timestampText).toMatch(/\d{1,2}:\d{2}/);
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages with iteration show iteration context', () => {
      fc.assert(
        fc.property(previewImageWithIterationArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should display iteration number in the header
          const headerText = container.textContent || '';
          expect(headerText).toContain(`Iteration ${message.iteration}`);
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages without iteration do not show iteration context', () => {
      fc.assert(
        fc.property(previewImageWithoutIterationArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should NOT contain "Iteration" text
          const headerText = container.textContent || '';
          expect(headerText).not.toContain('Iteration');
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages render the image element', () => {
      fc.assert(
        fc.property(previewImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should contain an img element
          const imgElement = container.querySelector('img[data-testid="preview-image"]');
          expect(imgElement).not.toBeNull();

          // Image src should be a data URL with the base64 content
          const src = imgElement?.getAttribute('src');
          expect(src).toBe(`data:image/png;base64,${message.content}`);
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages with context display the context text', () => {
      // Generate messages that always have context
      const withContextArbitrary = fc.record({
        id: fc.uuid(),
        type: fc.constant('agent-preview-image' as const),
        timestamp: timestampArbitrary,
        content: base64ImageArbitrary,
        context: fc.stringMatching(/^[a-zA-Z0-9 ]{5,30}$/),
        iteration: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
      });

      fc.assert(
        fc.property(withContextArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should display the context text
          expect(container.textContent).toContain(message.context);
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages have left-aligned styling', () => {
      fc.assert(
        fc.property(previewImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should have left-aligned styling (justify-start)
          const leftAlignedElement = container.querySelector('.justify-start');
          expect(leftAlignedElement).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('preview image messages have purple accent styling', () => {
      fc.assert(
        fc.property(previewImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should have purple border styling
          const purpleBorder = container.querySelector('.border-purple-200');
          expect(purpleBorder).not.toBeNull();

          // Should have purple header background
          const purpleHeader = container.querySelector('.bg-purple-50');
          expect(purpleHeader).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });
  });
});
