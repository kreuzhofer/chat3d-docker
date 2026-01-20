/**
 * ChatPanel Property Tests
 *
 * Property-based tests for the ChatPanel component that verifies UI state
 * correctly reflects the connection status.
 *
 * Feature: chat-based-ui, Property 2: ChatPanel UI State Reflects Connection Status
 * **Validates: Requirements 2.6, 2.7, 5.1**
 *
 * @see Requirements 2.6, 2.7, 5.1
 */

import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, screen } from '@testing-library/react';
import ChatPanel from '../ChatPanel';
import type { StreamStatus, ChatMessage } from '../../types/chat';

// Mock scrollIntoView which is not available in JSDOM
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate random stream status
 */
const streamStatusArbitrary = fc.constantFrom<StreamStatus>(
  'idle',
  'connecting',
  'streaming',
  'complete',
  'error'
);

/**
 * Generate a valid timestamp as Date object
 */
const timestampArbitrary = fc.date({
  min: new Date('2020-01-01'),
  max: new Date('2030-12-31'),
});

/**
 * Generate a random user message for testing
 */
const userMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('user' as const),
  timestamp: timestampArbitrary,
  content: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
  status: fc.constantFrom('sending' as const, 'sent' as const, 'error' as const, undefined),
});

/**
 * Generate a random thinking message for testing
 */
const thinkingMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-thinking' as const),
  timestamp: timestampArbitrary,
  content: fc.stringMatching(/^[a-zA-Z0-9 ]{1,100}$/).filter((s) => s.trim().length > 0),
});

/**
 * Generate a random array of chat messages
 */
const messagesArbitrary: fc.Arbitrary<ChatMessage[]> = fc.array(
  fc.oneof(userMessageArbitrary, thinkingMessageArbitrary),
  { minLength: 0, maxLength: 5 }
);

// =============================================================================
// Mock Functions
// =============================================================================

const createMockHandlers = () => ({
  onSendMessage: vi.fn(),
  onStartGeneration: vi.fn(),
  onNewChat: vi.fn(),
});

// =============================================================================
// Property Tests
// =============================================================================

describe('ChatPanel property tests', () => {
  describe('Property 2: ChatPanel UI State Reflects Connection Status', () => {
    /**
     * Feature: chat-based-ui, Property 2: ChatPanel UI State Reflects Connection Status
     * **Validates: Requirements 2.6, 2.7, 5.1**
     *
     * For any StreamStatus value, the ChatPanel SHALL display the correct UI state:
     * - when status is 'idle' or 'complete', the action button shows "Generate" and
     *   input placeholder is for prompts
     * - when status is 'streaming', the action button shows "Send" and input is
     *   enabled for steering
     * - when status is 'connecting', the action button shows "Connecting..."
     */

    it('when status is "idle", action button shows "Generate" and placeholder is for prompts', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status="idle"
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          // Action button should show "Generate"
          const actionButton = screen.getByRole('button', { name: /start generation/i });
          expect(actionButton).toHaveTextContent('Generate');

          // Input placeholder should be for prompts (describing 3D model)
          const input = screen.getByRole('textbox');
          expect(input).toHaveAttribute(
            'placeholder',
            'Describe the 3D model you want to create...'
          );

          // Input should have aria-label for prompt input
          expect(input).toHaveAttribute('aria-label', 'Prompt input');
        }),
        { numRuns: 5 }
      );
    });

    it('when status is "complete", action button shows "Generate" and placeholder is for prompts', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status="complete"
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          // Action button should show "Generate"
          const actionButton = screen.getByRole('button', { name: /start generation/i });
          expect(actionButton).toHaveTextContent('Generate');

          // Input placeholder should be for prompts (describing 3D model)
          const input = screen.getByRole('textbox');
          expect(input).toHaveAttribute(
            'placeholder',
            'Describe the 3D model you want to create...'
          );

          // Input should have aria-label for prompt input
          expect(input).toHaveAttribute('aria-label', 'Prompt input');
        }),
        { numRuns: 5 }
      );
    });

    it('when status is "streaming", action button shows "Send" and input is for steering', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status="streaming"
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          // Action button should show "Send"
          const actionButton = screen.getByRole('button', { name: /send steering message/i });
          expect(actionButton).toHaveTextContent('Send');

          // Input placeholder should be for steering (guiding the AI)
          const input = screen.getByRole('textbox');
          expect(input).toHaveAttribute('placeholder', 'Add a comment to guide the AI...');

          // Input should have aria-label for steering message input
          expect(input).toHaveAttribute('aria-label', 'Steering message input');

          // Input should be enabled for steering
          expect(input).not.toBeDisabled();
        }),
        { numRuns: 5 }
      );
    });

    it('when status is "connecting", action button shows "Connecting..."', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status="connecting"
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          // Action button should show "Connecting..."
          const actionButton = screen.getByRole('button', { name: /send steering message/i });
          expect(actionButton).toHaveTextContent('Connecting...');

          // Button should be disabled while connecting
          expect(actionButton).toBeDisabled();
        }),
        { numRuns: 5 }
      );
    });

    it('when status is "error", action button shows "Generate" (can start new generation)', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status="error"
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          // Action button should show "Generate" (user can start new generation after error)
          const actionButton = screen.getByRole('button', { name: /start generation/i });
          expect(actionButton).toHaveTextContent('Generate');

          // Input placeholder should be for prompts
          const input = screen.getByRole('textbox');
          expect(input).toHaveAttribute(
            'placeholder',
            'Describe the 3D model you want to create...'
          );
        }),
        { numRuns: 5 }
      );
    });

    it('for any StreamStatus, the UI state is consistent with the status', () => {
      fc.assert(
        fc.property(streamStatusArbitrary, messagesArbitrary, (status, messages) => {
          cleanup();
          const handlers = createMockHandlers();

          render(
            <ChatPanel
              messages={messages}
              status={status}
              onSendMessage={handlers.onSendMessage}
              onStartGeneration={handlers.onStartGeneration}
              onNewChat={handlers.onNewChat}
            />
          );

          const isGenerating = status === 'streaming' || status === 'connecting';

          // Find the action button
          const actionButton = screen.getByRole('button', {
            name: isGenerating ? /send steering message/i : /start generation/i,
          });

          // Verify button text based on status
          if (status === 'connecting') {
            expect(actionButton).toHaveTextContent('Connecting...');
          } else if (status === 'streaming') {
            expect(actionButton).toHaveTextContent('Send');
          } else {
            // idle, complete, or error
            expect(actionButton).toHaveTextContent('Generate');
          }

          // Verify input placeholder based on status
          const input = screen.getByRole('textbox');
          if (isGenerating) {
            expect(input).toHaveAttribute('placeholder', 'Add a comment to guide the AI...');
          } else {
            expect(input).toHaveAttribute(
              'placeholder',
              'Describe the 3D model you want to create...'
            );
          }

          // Verify aria-label based on status
          if (isGenerating) {
            expect(input).toHaveAttribute('aria-label', 'Steering message input');
          } else {
            expect(input).toHaveAttribute('aria-label', 'Prompt input');
          }
        }),
        { numRuns: 5 }
      );
    });
  });
});
