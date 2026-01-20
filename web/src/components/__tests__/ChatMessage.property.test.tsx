/**
 * ChatMessage Property Tests
 *
 * Property-based tests for the ChatMessage component that renders different
 * message types appropriately based on the message type discriminator.
 *
 * Feature: chat-based-ui, Property 1: ChatMessage Renders Correct Elements for Message Type
 * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**
 *
 * @see Requirements 1.1-1.7
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup } from '@testing-library/react';
import ChatMessage from '../ChatMessage';
import type {
  UserMessage,
  ThinkingMessage,
  ToolCallMessage,
  IterationMessage,
  ImageMessage,
  CodeMessage,
  CompleteMessage,
  ErrorMessage,
} from '../../types/chat';
import type { Parameter } from '../../api/types';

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
 * Generate a valid Parameter for CompleteMessage
 */
const parameterArbitrary: fc.Arbitrary<Parameter> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 50 }),
  value: fc.float({ min: Math.fround(0), max: Math.fround(1000), noNaN: true }),
  unit: fc.constantFrom('mm', 'cm', 'm', 'deg', 'rad'),
  min: fc.float({ min: Math.fround(0), max: Math.fround(100), noNaN: true }),
  max: fc.float({ min: Math.fround(100), max: Math.fround(1000), noNaN: true }),
  step: fc.float({ min: Math.fround(0.01), max: Math.fround(10), noNaN: true }),
});

/**
 * Generate a random user message
 * Use alphanumeric content to avoid whitespace-only strings that cause test issues
 */
const userMessageArbitrary: fc.Arbitrary<UserMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('user' as const),
  timestamp: timestampArbitrary,
  content: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
  status: fc.constantFrom('sending' as const, 'sent' as const, 'error' as const, undefined),
});

/**
 * Generate a random thinking message
 * Use alphanumeric content to avoid whitespace-only strings
 */
const thinkingMessageArbitrary: fc.Arbitrary<ThinkingMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-thinking' as const),
  timestamp: timestampArbitrary,
  content: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
});

/**
 * Generate a random tool call message
 * Use alphanumeric tool names to avoid whitespace-only strings
 */
const toolCallMessageArbitrary: fc.Arbitrary<ToolCallMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-tool' as const),
  timestamp: timestampArbitrary,
  tool: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/),
  input: fc.dictionary(
    fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/),
    fc.oneof(fc.string(), fc.integer(), fc.boolean())
  ),
});

/**
 * Generate a random iteration message with valid iteration/maxIterations relationship
 */
const iterationMessageArbitrary: fc.Arbitrary<IterationMessage> = fc
  .record({
    id: fc.uuid(),
    type: fc.constant('agent-iteration' as const),
    timestamp: timestampArbitrary,
    maxIterations: fc.integer({ min: 1, max: 10 }),
    score: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
    validation: fc.record({
      success: fc.boolean(),
      error: fc.option(fc.string({ minLength: 1, maxLength: 200 }), { nil: undefined }),
    }),
    code: fc.string({ minLength: 10, maxLength: 500 }),
  })
  .chain((msg) =>
    fc.record({
      ...Object.fromEntries(Object.entries(msg).map(([k, v]) => [k, fc.constant(v)])) as {
        id: fc.Arbitrary<string>;
        type: fc.Arbitrary<'agent-iteration'>;
        timestamp: fc.Arbitrary<Date>;
        maxIterations: fc.Arbitrary<number>;
        score: fc.Arbitrary<number | undefined>;
        validation: fc.Arbitrary<{ success: boolean; error?: string }>;
        code: fc.Arbitrary<string>;
      },
      iteration: fc.integer({ min: 1, max: msg.maxIterations }),
    })
  );

/**
 * Generate a random image message with valid base64 content
 */
const imageMessageArbitrary: fc.Arbitrary<ImageMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-image' as const),
  timestamp: timestampArbitrary,
  angle: fc.constantFrom('front', 'side', 'top', 'iso'),
  // Use a minimal valid base64 PNG header for testing
  content: fc.constant('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
});

/**
 * Generate a random code message
 */
const codeMessageArbitrary: fc.Arbitrary<CodeMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-code' as const),
  timestamp: timestampArbitrary,
  code: fc.string({ minLength: 10, maxLength: 500 }),
  language: fc.constantFrom('python', 'javascript', 'typescript'),
});

/**
 * Generate a random complete message
 */
const completeMessageArbitrary: fc.Arbitrary<CompleteMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-complete' as const),
  timestamp: timestampArbitrary,
  code: fc.string({ minLength: 10, maxLength: 500 }),
  parameters: fc.array(parameterArbitrary, { minLength: 0, maxLength: 5 }),
  totalIterations: fc.integer({ min: 1, max: 100 }),
  finalScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
});

/**
 * Generate a random error message
 * Use alphanumeric content to avoid whitespace-only strings
 */
const errorMessageArbitrary: fc.Arbitrary<ErrorMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-error' as const),
  timestamp: timestampArbitrary,
  message: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
  code: fc.option(fc.stringMatching(/^[A-Z_]{1,20}$/), { nil: undefined }),
});

// =============================================================================
// Property Tests
// =============================================================================

describe('ChatMessage property tests', () => {
  describe('Property 1: ChatMessage Renders Correct Elements for Message Type', () => {
    /**
     * Feature: chat-based-ui, Property 1: ChatMessage Renders Correct Elements for Message Type
     * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**
     *
     * For any ChatMessage of any type, the rendered output SHALL contain the expected
     * structural elements for that type: user messages have right-aligned styling,
     * thinking messages have left-aligned styling with content text, image messages
     * contain an img element with src, code messages contain syntax-highlighted code,
     * iteration messages contain progress information, and complete messages contain
     * summary information.
     */

    it('user messages render with right-aligned styling (justify-end class)', () => {
      fc.assert(
        fc.property(userMessageArbitrary, (message) => {
          cleanup(); // Clean up before each property iteration
          const { container } = render(<ChatMessage message={message} />);

          // User messages should have justify-end class for right alignment
          const rightAlignedElement = container.querySelector('.justify-end');
          expect(rightAlignedElement).not.toBeNull();

          // Should display the message content
          expect(container.textContent).toContain(message.content);

          // Should have blue background styling
          const blueBubble = container.querySelector('.bg-blue-600');
          expect(blueBubble).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('thinking messages render with left-aligned styling and content text', () => {
      fc.assert(
        fc.property(thinkingMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Thinking messages should have justify-start class for left alignment
          const leftAlignedElement = container.querySelector('.justify-start');
          expect(leftAlignedElement).not.toBeNull();

          // Should display the message content
          expect(container.textContent).toContain(message.content);

          // Should have gray background styling
          const grayBubble = container.querySelector('.bg-gray-100');
          expect(grayBubble).not.toBeNull();

          // Content should be italic
          const italicElement = container.querySelector('.italic');
          expect(italicElement).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('image messages contain an img element with src attribute', () => {
      fc.assert(
        fc.property(imageMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should contain an img element
          const imgElement = container.querySelector('img');
          expect(imgElement).not.toBeNull();

          // img should have src attribute with base64 data
          expect(imgElement?.getAttribute('src')).toContain('data:image/png;base64,');
          expect(imgElement?.getAttribute('src')).toContain(message.content);

          // Should display the angle view label
          expect(container.textContent).toContain(`${message.angle} view`);
        }),
        { numRuns: 5 }
      );
    });

    it('code messages contain code element with syntax highlighting', () => {
      fc.assert(
        fc.property(codeMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should contain a code element
          const codeElement = container.querySelector('code');
          expect(codeElement).not.toBeNull();

          // Should display the code content
          expect(codeElement?.textContent).toContain(message.code);

          // Should display the language label
          expect(container.textContent).toContain(message.language);

          // Should have dark background for code block
          const darkBg = container.querySelector('.bg-gray-900');
          expect(darkBg).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('iteration messages contain progress bar and iteration number', () => {
      fc.assert(
        fc.property(iterationMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should display iteration progress text
          expect(container.textContent).toContain(
            `Iteration ${message.iteration}/${message.maxIterations}`
          );

          // Should contain a progress bar with role="progressbar"
          const progressBar = container.querySelector('[role="progressbar"]');
          expect(progressBar).not.toBeNull();

          // Progress bar should have correct aria attributes
          expect(progressBar?.getAttribute('aria-valuenow')).toBe(String(message.iteration));
          expect(progressBar?.getAttribute('aria-valuemax')).toBe(String(message.maxIterations));

          // Should display validation status
          if (message.validation.success) {
            expect(container.textContent).toContain('Validation passed');
          } else {
            const errorText = message.validation.error || 'Validation failed';
            expect(container.textContent).toContain(errorText);
          }

          // Should display score if present
          if (message.score !== undefined) {
            expect(container.textContent).toContain(`Score: ${message.score}/10`);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('complete messages contain success styling and summary information', () => {
      fc.assert(
        fc.property(completeMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should have green/success styling
          const greenBg = container.querySelector('.bg-green-50');
          expect(greenBg).not.toBeNull();

          // Should display "Generation Complete" header
          expect(container.textContent).toContain('Generation Complete');

          // Should display total iterations
          expect(container.textContent).toContain(String(message.totalIterations));

          // Should display parameters count
          expect(container.textContent).toContain(`${message.parameters.length} extracted`);

          // Should display final score if present
          if (message.finalScore !== undefined) {
            expect(container.textContent).toContain(`${message.finalScore}/10`);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('error messages contain error styling', () => {
      fc.assert(
        fc.property(errorMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should have red/error styling
          const redBg = container.querySelector('.bg-red-50');
          expect(redBg).not.toBeNull();

          // Should display "Error" header
          expect(container.textContent).toContain('Error');

          // Should display the error message
          expect(container.textContent).toContain(message.message);

          // Should display error code if present
          if (message.code !== undefined) {
            expect(container.textContent).toContain(message.code);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('tool call messages display tool name and formatted input', () => {
      fc.assert(
        fc.property(toolCallMessageArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Should display the tool name
          expect(container.textContent).toContain(message.tool);

          // Should contain a pre element for formatted input
          const preElement = container.querySelector('pre');
          expect(preElement).not.toBeNull();

          // Should contain a code element inside pre
          const codeElement = preElement?.querySelector('code');
          expect(codeElement).not.toBeNull();
        }),
        { numRuns: 5 }
      );
    });

    it('all message types display a timestamp', () => {
      // Test all message types for timestamp display
      const allMessagesArbitrary = fc.oneof(
        userMessageArbitrary,
        thinkingMessageArbitrary,
        toolCallMessageArbitrary,
        iterationMessageArbitrary,
        imageMessageArbitrary,
        codeMessageArbitrary,
        completeMessageArbitrary,
        errorMessageArbitrary
      );

      fc.assert(
        fc.property(allMessagesArbitrary, (message) => {
          cleanup();
          const { container } = render(<ChatMessage message={message} />);

          // Format the expected timestamp
          const expectedTime = message.timestamp.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          // Should display the formatted timestamp
          expect(container.textContent).toContain(expectedTime);
        }),
        { numRuns: 5 }
      );
    });
  });
});
