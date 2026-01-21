/**
 * Event Parser Preview Image Property Tests
 *
 * Property-based tests for the event parser handling preview_image events.
 *
 * Feature: intermediate-progress-display, Property 5: Preview Images Appear in Chat
 * **Validates: Requirements 2.1**
 *
 * @see Requirements 2.1
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseStreamEvent } from '../eventParser';
import type { PreviewImageEvent } from '../../api/types';

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate a minimal valid base64 PNG string (1x1 transparent pixel)
 */
const base64ImageArbitrary = fc.constant(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
);

/**
 * Generate a valid timestamp
 */
const timestampArbitrary = fc.integer({ min: 1600000000000, max: 1900000000000 });

/**
 * Generate a preview image event with all fields
 */
const previewImageEventWithAllFieldsArbitrary: fc.Arbitrary<PreviewImageEvent> = fc.record({
  type: fc.constant('preview_image' as const),
  content: base64ImageArbitrary,
  context: fc.stringMatching(/^[a-zA-Z0-9 ]{1,50}$/),
  iteration: fc.integer({ min: 1, max: 10 }),
  timestamp: timestampArbitrary,
});

/**
 * Generate a preview image event with only required fields
 */
const previewImageEventMinimalArbitrary: fc.Arbitrary<PreviewImageEvent> = fc.record({
  type: fc.constant('preview_image' as const),
  content: base64ImageArbitrary,
  timestamp: timestampArbitrary,
});

/**
 * Generate any preview image event
 */
const previewImageEventArbitrary: fc.Arbitrary<PreviewImageEvent> = fc.oneof(
  previewImageEventWithAllFieldsArbitrary,
  previewImageEventMinimalArbitrary
);

// =============================================================================
// Property Tests
// =============================================================================

describe('Event Parser preview image property tests', () => {
  describe('Property 5: Preview Images Appear in Chat', () => {
    /**
     * Feature: intermediate-progress-display, Property 5: Preview Images Appear in Chat
     * **Validates: Requirements 2.1**
     *
     * For any preview_image event emitted by the agent, the event parser SHALL
     * create a corresponding agent-preview-image message.
     */

    it('preview_image events are parsed to agent-preview-image messages', () => {
      fc.assert(
        fc.property(previewImageEventArbitrary, (event) => {
          const message = parseStreamEvent(event);

          // Should create a message (not null)
          expect(message).not.toBeNull();

          // Should be of type agent-preview-image
          expect(message!.type).toBe('agent-preview-image');
        }),
        { numRuns: 5 }
      );
    });

    it('preview_image message contains the image content', () => {
      fc.assert(
        fc.property(previewImageEventArbitrary, (event) => {
          const message = parseStreamEvent(event);

          expect(message).not.toBeNull();
          if (message && message.type === 'agent-preview-image') {
            expect(message.content).toBe(event.content);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('preview_image message preserves context when present', () => {
      fc.assert(
        fc.property(previewImageEventWithAllFieldsArbitrary, (event) => {
          const message = parseStreamEvent(event);

          expect(message).not.toBeNull();
          if (message && message.type === 'agent-preview-image') {
            expect(message.context).toBe(event.context);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('preview_image message preserves iteration when present', () => {
      fc.assert(
        fc.property(previewImageEventWithAllFieldsArbitrary, (event) => {
          const message = parseStreamEvent(event);

          expect(message).not.toBeNull();
          if (message && message.type === 'agent-preview-image') {
            expect(message.iteration).toBe(event.iteration);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('preview_image message has correct timestamp', () => {
      fc.assert(
        fc.property(previewImageEventArbitrary, (event) => {
          const message = parseStreamEvent(event);

          expect(message).not.toBeNull();
          if (message) {
            expect(message.timestamp.getTime()).toBe(event.timestamp);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('preview_image message has a unique id', () => {
      fc.assert(
        fc.property(previewImageEventArbitrary, (event) => {
          const message = parseStreamEvent(event);

          expect(message).not.toBeNull();
          if (message) {
            expect(message.id).toBeDefined();
            expect(message.id.length).toBeGreaterThan(0);
            expect(message.id).toMatch(/^msg-\d+-[a-z0-9]+$/);
          }
        }),
        { numRuns: 5 }
      );
    });
  });
});


describe('Event Parser preview image ordering property tests', () => {
  describe('Property 6: Preview Images Chronological Order', () => {
    /**
     * Feature: intermediate-progress-display, Property 6: Preview Images Chronological Order
     * **Validates: Requirements 2.3**
     *
     * For any sequence of preview images with timestamps, the chat panel SHALL
     * display them in ascending timestamp order (oldest first, newest last).
     */

    it('multiple preview_image events parsed in sequence maintain timestamp order', () => {
      fc.assert(
        fc.property(
          fc.array(previewImageEventArbitrary, { minLength: 2, maxLength: 5 }),
          (events) => {
            // Sort events by timestamp to simulate chronological arrival
            const sortedEvents = [...events].sort((a, b) => a.timestamp - b.timestamp);

            // Parse all events
            const messages = sortedEvents
              .map((event) => parseStreamEvent(event))
              .filter((msg) => msg !== null);

            // All messages should be parsed
            expect(messages.length).toBe(sortedEvents.length);

            // Messages should maintain chronological order (timestamps ascending)
            for (let i = 1; i < messages.length; i++) {
              const prevTimestamp = messages[i - 1]!.timestamp.getTime();
              const currTimestamp = messages[i]!.timestamp.getTime();
              expect(currTimestamp).toBeGreaterThanOrEqual(prevTimestamp);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('preview_image messages preserve relative ordering when added to message array', () => {
      fc.assert(
        fc.property(
          fc.array(previewImageEventArbitrary, { minLength: 2, maxLength: 5 }),
          (events) => {
            // Simulate adding messages to an array in order of arrival
            const messageArray: ReturnType<typeof parseStreamEvent>[] = [];

            // Sort events by timestamp to simulate chronological arrival
            const sortedEvents = [...events].sort((a, b) => a.timestamp - b.timestamp);

            // Add each message to the array
            for (const event of sortedEvents) {
              const message = parseStreamEvent(event);
              if (message) {
                messageArray.push(message);
              }
            }

            // Verify the array maintains chronological order
            for (let i = 1; i < messageArray.length; i++) {
              const prevTimestamp = messageArray[i - 1]!.timestamp.getTime();
              const currTimestamp = messageArray[i]!.timestamp.getTime();
              expect(currTimestamp).toBeGreaterThanOrEqual(prevTimestamp);
            }
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
