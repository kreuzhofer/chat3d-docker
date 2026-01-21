/**
 * ChatMessage Image Property Tests
 *
 * Property-based tests for the ChatMessage component rendering user messages
 * with attached reference images.
 *
 * Feature: image-upload, Property 7: User Message with Image Renders Correctly
 * **Validates: Requirements 3.3**
 *
 * @see Requirements 3.3
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, screen } from '@testing-library/react';
import ChatMessage from '../ChatMessage';
import type { UserMessage } from '../../types/chat';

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
 * Generate a valid image URL (simulating uploaded image URLs)
 * Uses realistic URL patterns that would come from the upload endpoint
 */
const imageUrlArbitrary = fc.uuid().map((uuid) => `/api/upload/image/${uuid}`);

/**
 * Generate a random user message with an imageUrl
 * Use alphanumeric content to avoid whitespace-only strings that cause test issues
 */
const userMessageWithImageArbitrary: fc.Arbitrary<UserMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('user' as const),
  timestamp: timestampArbitrary,
  content: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
  imageUrl: imageUrlArbitrary,
  status: fc.constantFrom('sending' as const, 'sent' as const, 'error' as const, undefined),
});

// =============================================================================
// Property Tests
// =============================================================================

describe('ChatMessage image property tests', () => {
  describe('Property 7: User Message with Image Renders Correctly', () => {
    /**
     * Feature: image-upload, Property 7: User Message with Image Renders Correctly
     * **Validates: Requirements 3.3**
     *
     * For any user message that includes an imageUrl, the ChatMessage component
     * SHALL render the message content along with a visible image element
     * displaying the referenced image.
     */

    it('user messages with imageUrl render both message content and image element', () => {
      fc.assert(
        fc.property(userMessageWithImageArbitrary, (message) => {
          cleanup(); // Clean up before each property iteration
          const { container } = render(<ChatMessage message={message} />);

          // Should display the message content
          expect(container.textContent).toContain(message.content);

          // Should contain an img element for the reference image
          const imgElement = container.querySelector('img[data-testid="user-message-image"]');
          expect(imgElement).not.toBeNull();

          // The image src should match the imageUrl
          expect(imgElement?.getAttribute('src')).toBe(message.imageUrl);

          // Image should have appropriate alt text
          expect(imgElement?.getAttribute('alt')).toBe('Reference image');

          // User message should still have right-aligned styling
          const rightAlignedElement = container.querySelector('.justify-end');
          expect(rightAlignedElement).not.toBeNull();

          // Should have blue background styling for the text bubble
          const blueBubble = container.querySelector('.bg-blue-600');
          expect(blueBubble).not.toBeNull();
        }),
        { numRuns: 3 }
      );
    });

    it('image element has proper styling for display', () => {
      fc.assert(
        fc.property(userMessageWithImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          const imgElement = container.querySelector('img[data-testid="user-message-image"]');
          expect(imgElement).not.toBeNull();

          // Image should have max-width and max-height constraints
          expect(imgElement?.classList.contains('max-w-[200px]')).toBe(true);
          expect(imgElement?.classList.contains('max-h-[200px]')).toBe(true);

          // Image should have rounded corners
          expect(imgElement?.classList.contains('rounded-lg')).toBe(true);

          // Image should have object-cover for proper aspect ratio
          expect(imgElement?.classList.contains('object-cover')).toBe(true);
        }),
        { numRuns: 3 }
      );
    });

    it('image appears before the message text bubble', () => {
      fc.assert(
        fc.property(userMessageWithImageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Get the parent container of the message
          const messageContainer = container.querySelector('.max-w-\\[80\\%\\]');
          expect(messageContainer).not.toBeNull();

          // Get all child elements
          const children = messageContainer?.children;
          expect(children).toBeDefined();
          expect(children!.length).toBeGreaterThanOrEqual(2);

          // First child should contain the image
          const firstChild = children![0];
          const imgInFirstChild = firstChild.querySelector('img[data-testid="user-message-image"]');
          expect(imgInFirstChild).not.toBeNull();

          // Second child should be the text bubble with blue background
          const secondChild = children![1];
          expect(secondChild.classList.contains('bg-blue-600')).toBe(true);
        }),
        { numRuns: 3 }
      );
    });
  });
});
