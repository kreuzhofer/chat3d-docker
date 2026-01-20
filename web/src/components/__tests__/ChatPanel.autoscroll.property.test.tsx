/**
 * ChatPanel Auto-Scroll Property Tests
 *
 * Property-based tests for the ChatPanel component that verifies auto-scroll
 * behavior when new messages are added.
 *
 * Feature: chat-based-ui, Property 4: Auto-Scroll on New Messages
 * **Validates: Requirements 2.2**
 *
 * @see Requirements 2.2
 */

import { describe, it, expect, afterEach, beforeEach, vi, Mock } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup } from '@testing-library/react';
import ChatPanel from '../ChatPanel';
import type { ChatMessage, StreamStatus } from '../../types/chat';

// =============================================================================
// Mock Setup
// =============================================================================

let scrollIntoViewMock: Mock;

beforeEach(() => {
  // Create a fresh mock for each test
  scrollIntoViewMock = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoViewMock;
});

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
 * Generate a random iteration message for testing
 */
const iterationMessageArbitrary = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-iteration' as const),
  timestamp: timestampArbitrary,
  iteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.constant(10),
  score: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  validation: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
  }),
  code: fc.constant('# sample code'),
});

/**
 * Generate a random array of chat messages (non-empty for initial state)
 */
const initialMessagesArbitrary: fc.Arbitrary<ChatMessage[]> = fc.array(
  fc.oneof(userMessageArbitrary, thinkingMessageArbitrary),
  { minLength: 1, maxLength: 3 }
);

/**
 * Generate a random array of new messages to add
 */
const newMessagesArbitrary: fc.Arbitrary<ChatMessage[]> = fc.array(
  fc.oneof(userMessageArbitrary, thinkingMessageArbitrary, iterationMessageArbitrary),
  { minLength: 1, maxLength: 3 }
);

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

describe('ChatPanel auto-scroll property tests', () => {
  describe('Property 4: Auto-Scroll on New Messages', () => {
    /**
     * Feature: chat-based-ui, Property 4: Auto-Scroll on New Messages
     * **Validates: Requirements 2.2**
     *
     * For any ChatPanel with messages, when a new message is added to the messages
     * array, the scroll container SHALL scroll to show the new message
     * (scrollIntoView is called when messages change).
     *
     * Note: Since JSDOM doesn't support actual scrolling, we verify that
     * scrollIntoView is called when messages change.
     */

    it('scrollIntoView is called on initial render with messages', () => {
      fc.assert(
        fc.property(initialMessagesArbitrary, streamStatusArbitrary, (messages, status) => {
          cleanup();
          scrollIntoViewMock.mockClear();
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

          // scrollIntoView should be called on initial render when there are messages
          expect(scrollIntoViewMock).toHaveBeenCalled();
        }),
        { numRuns: 5 }
      );
    });

    it('scrollIntoView is called when new messages are added', () => {
      fc.assert(
        fc.property(
          initialMessagesArbitrary,
          newMessagesArbitrary,
          streamStatusArbitrary,
          (initialMessages, newMessages, status) => {
            cleanup();
            scrollIntoViewMock.mockClear();
            const handlers = createMockHandlers();

            // Initial render with initial messages
            const { rerender } = render(
              <ChatPanel
                messages={initialMessages}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            // Record call count after initial render
            const initialCallCount = scrollIntoViewMock.mock.calls.length;

            // Add new messages by re-rendering with combined messages
            const updatedMessages = [...initialMessages, ...newMessages];
            rerender(
              <ChatPanel
                messages={updatedMessages}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            // scrollIntoView should be called again when messages change
            expect(scrollIntoViewMock.mock.calls.length).toBeGreaterThan(initialCallCount);
          }
        ),
        { numRuns: 5 }
      );
    });

    it('scrollIntoView is called with smooth behavior option', () => {
      fc.assert(
        fc.property(initialMessagesArbitrary, streamStatusArbitrary, (messages, status) => {
          cleanup();
          scrollIntoViewMock.mockClear();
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

          // Verify scrollIntoView was called with smooth behavior
          expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth' });
        }),
        { numRuns: 5 }
      );
    });

    it('auto-scroll works regardless of stream status', () => {
      fc.assert(
        fc.property(
          initialMessagesArbitrary,
          newMessagesArbitrary,
          streamStatusArbitrary,
          (initialMessages, newMessages, status) => {
            cleanup();
            scrollIntoViewMock.mockClear();
            const handlers = createMockHandlers();

            // Initial render
            const { rerender } = render(
              <ChatPanel
                messages={initialMessages}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            const initialCallCount = scrollIntoViewMock.mock.calls.length;

            // Add new messages
            const updatedMessages = [...initialMessages, ...newMessages];
            rerender(
              <ChatPanel
                messages={updatedMessages}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            // Auto-scroll should work for any status
            expect(scrollIntoViewMock.mock.calls.length).toBeGreaterThan(initialCallCount);
          }
        ),
        { numRuns: 5 }
      );
    });

    it('auto-scroll is triggered for each message array change', () => {
      fc.assert(
        fc.property(
          initialMessagesArbitrary,
          userMessageArbitrary,
          userMessageArbitrary,
          streamStatusArbitrary,
          (initialMessages, newMessage1, newMessage2, status) => {
            cleanup();
            scrollIntoViewMock.mockClear();
            const handlers = createMockHandlers();

            // Initial render
            const { rerender } = render(
              <ChatPanel
                messages={initialMessages}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            const callCountAfterInitial = scrollIntoViewMock.mock.calls.length;

            // Add first new message
            const messagesWithFirst = [...initialMessages, newMessage1];
            rerender(
              <ChatPanel
                messages={messagesWithFirst}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            const callCountAfterFirst = scrollIntoViewMock.mock.calls.length;
            expect(callCountAfterFirst).toBeGreaterThan(callCountAfterInitial);

            // Add second new message
            const messagesWithBoth = [...messagesWithFirst, newMessage2];
            rerender(
              <ChatPanel
                messages={messagesWithBoth}
                status={status}
                onSendMessage={handlers.onSendMessage}
                onStartGeneration={handlers.onStartGeneration}
                onNewChat={handlers.onNewChat}
              />
            );

            const callCountAfterSecond = scrollIntoViewMock.mock.calls.length;
            expect(callCountAfterSecond).toBeGreaterThan(callCountAfterFirst);
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
