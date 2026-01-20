/**
 * Chat Persistence Property Tests
 *
 * Property-based tests for the chat persistence utilities that save and load
 * chat history to/from localStorage.
 *
 * Feature: chat-based-ui, Property 5: localStorage Round-Trip Preserves Messages
 * **Validates: Requirements 6.4**
 *
 * @see Requirements 6.4
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import {
  saveChatHistory,
  loadChatHistory,
  clearChatHistory,
} from '../chatPersistence';
import type {
  ChatMessage,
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

// =============================================================================
// Test Setup
// =============================================================================

beforeEach(() => {
  // Clear localStorage before each test
  localStorage.clear();
});

afterEach(() => {
  // Clean up after each test
  localStorage.clear();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate a valid timestamp as Date object
 * Using a fixed range to avoid edge cases with Date parsing
 */
const timestampArbitrary = fc.integer({
  min: new Date('2020-01-01').getTime(),
  max: new Date('2030-12-31').getTime(),
}).map(ts => new Date(ts));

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
 */
const userMessageArbitrary: fc.Arbitrary<UserMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('user' as const),
  timestamp: timestampArbitrary,
  content: fc.string({ minLength: 1, maxLength: 500 }),
  status: fc.constantFrom('sending' as const, 'sent' as const, 'error' as const, undefined),
});

/**
 * Generate a random thinking message
 */
const thinkingMessageArbitrary: fc.Arbitrary<ThinkingMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-thinking' as const),
  timestamp: timestampArbitrary,
  content: fc.string({ minLength: 1, maxLength: 1000 }),
});

/**
 * Generate a random tool call message
 */
const toolCallMessageArbitrary: fc.Arbitrary<ToolCallMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-tool' as const),
  timestamp: timestampArbitrary,
  tool: fc.string({ minLength: 1, maxLength: 100 }),
  input: fc.dictionary(
    fc.string({ minLength: 1, maxLength: 50 }),
    fc.oneof(fc.string(), fc.integer(), fc.boolean())
  ),
});

/**
 * Generate a random iteration message
 */
const iterationMessageArbitrary: fc.Arbitrary<IterationMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-iteration' as const),
  timestamp: timestampArbitrary,
  iteration: fc.integer({ min: 1, max: 10 }),
  maxIterations: fc.integer({ min: 1, max: 10 }),
  score: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  validation: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string({ minLength: 1, maxLength: 200 }), { nil: undefined }),
  }),
  code: fc.string({ minLength: 10, maxLength: 500 }),
});

/**
 * Generate a random image message
 */
const imageMessageArbitrary: fc.Arbitrary<ImageMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-image' as const),
  timestamp: timestampArbitrary,
  angle: fc.constantFrom('front', 'side', 'top', 'iso'),
  content: fc.base64String({ minLength: 10, maxLength: 200 }),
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
 */
const errorMessageArbitrary: fc.Arbitrary<ErrorMessage> = fc.record({
  id: fc.uuid(),
  type: fc.constant('agent-error' as const),
  timestamp: timestampArbitrary,
  message: fc.string({ minLength: 1, maxLength: 500 }),
  code: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
});

/**
 * Generate any chat message
 */
const chatMessageArbitrary: fc.Arbitrary<ChatMessage> = fc.oneof(
  userMessageArbitrary,
  thinkingMessageArbitrary,
  toolCallMessageArbitrary,
  iterationMessageArbitrary,
  imageMessageArbitrary,
  codeMessageArbitrary,
  completeMessageArbitrary,
  errorMessageArbitrary
);

/**
 * Generate an array of chat messages
 */
const messagesArbitrary: fc.Arbitrary<ChatMessage[]> = fc.array(chatMessageArbitrary, {
  minLength: 0,
  maxLength: 10,
});

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Compare two messages for equality, accounting for Date serialization
 */
function messagesAreEqual(original: ChatMessage, loaded: ChatMessage): boolean {
  // Check type
  if (original.type !== loaded.type) {
    return false;
  }

  // Check id
  if (original.id !== loaded.id) {
    return false;
  }

  // Check timestamp (compare as ISO strings since Date objects won't be strictly equal)
  if (original.timestamp.toISOString() !== loaded.timestamp.toISOString()) {
    return false;
  }

  // Type-specific comparisons
  switch (original.type) {
    case 'user':
      if (loaded.type !== 'user') return false;
      return original.content === loaded.content && original.status === loaded.status;

    case 'agent-thinking':
      if (loaded.type !== 'agent-thinking') return false;
      return original.content === loaded.content;

    case 'agent-tool':
      if (loaded.type !== 'agent-tool') return false;
      return (
        original.tool === loaded.tool &&
        JSON.stringify(original.input) === JSON.stringify(loaded.input)
      );

    case 'agent-iteration':
      if (loaded.type !== 'agent-iteration') return false;
      return (
        original.iteration === loaded.iteration &&
        original.maxIterations === loaded.maxIterations &&
        original.score === loaded.score &&
        original.validation.success === loaded.validation.success &&
        original.validation.error === loaded.validation.error &&
        original.code === loaded.code
      );

    case 'agent-image':
      if (loaded.type !== 'agent-image') return false;
      return original.angle === loaded.angle && original.content === loaded.content;

    case 'agent-code':
      if (loaded.type !== 'agent-code') return false;
      return original.code === loaded.code && original.language === loaded.language;

    case 'agent-complete':
      if (loaded.type !== 'agent-complete') return false;
      return (
        original.code === loaded.code &&
        JSON.stringify(original.parameters) === JSON.stringify(loaded.parameters) &&
        original.totalIterations === loaded.totalIterations &&
        original.finalScore === loaded.finalScore
      );

    case 'agent-error':
      if (loaded.type !== 'agent-error') return false;
      return original.message === loaded.message && original.code === loaded.code;

    default:
      return false;
  }
}

// =============================================================================
// Property Tests
// =============================================================================

describe('chatPersistence property tests', () => {
  describe('Property 5: localStorage Round-Trip Preserves Messages', () => {
    /**
     * Feature: chat-based-ui, Property 5: localStorage Round-Trip Preserves Messages
     * **Validates: Requirements 6.4**
     *
     * For any array of ChatMessages, serializing to localStorage and deserializing
     * SHALL produce an equivalent array with all message properties preserved
     * (accounting for Date serialization as ISO strings).
     */

    it('round-trip preserves user messages', () => {
      fc.assert(
        fc.property(fc.array(userMessageArbitrary, { minLength: 1, maxLength: 5 }), (messages) => {
          // Save to localStorage
          const saveResult = saveChatHistory(messages);
          expect(saveResult).toBe(true);

          // Load from localStorage
          const loaded = loadChatHistory();
          expect(loaded).not.toBeNull();
          expect(loaded!.messages).toHaveLength(messages.length);

          // Verify each message is preserved
          for (let i = 0; i < messages.length; i++) {
            expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves thinking messages', () => {
      fc.assert(
        fc.property(
          fc.array(thinkingMessageArbitrary, { minLength: 1, maxLength: 5 }),
          (messages) => {
            const saveResult = saveChatHistory(messages);
            expect(saveResult).toBe(true);

            const loaded = loadChatHistory();
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(messages.length);

            for (let i = 0; i < messages.length; i++) {
              expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves tool call messages', () => {
      fc.assert(
        fc.property(
          fc.array(toolCallMessageArbitrary, { minLength: 1, maxLength: 5 }),
          (messages) => {
            const saveResult = saveChatHistory(messages);
            expect(saveResult).toBe(true);

            const loaded = loadChatHistory();
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(messages.length);

            for (let i = 0; i < messages.length; i++) {
              expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves iteration messages', () => {
      fc.assert(
        fc.property(
          fc.array(iterationMessageArbitrary, { minLength: 1, maxLength: 5 }),
          (messages) => {
            const saveResult = saveChatHistory(messages);
            expect(saveResult).toBe(true);

            const loaded = loadChatHistory();
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(messages.length);

            for (let i = 0; i < messages.length; i++) {
              expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves image messages', () => {
      fc.assert(
        fc.property(fc.array(imageMessageArbitrary, { minLength: 1, maxLength: 5 }), (messages) => {
          const saveResult = saveChatHistory(messages);
          expect(saveResult).toBe(true);

          const loaded = loadChatHistory();
          expect(loaded).not.toBeNull();
          expect(loaded!.messages).toHaveLength(messages.length);

          for (let i = 0; i < messages.length; i++) {
            expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves code messages', () => {
      fc.assert(
        fc.property(fc.array(codeMessageArbitrary, { minLength: 1, maxLength: 5 }), (messages) => {
          const saveResult = saveChatHistory(messages);
          expect(saveResult).toBe(true);

          const loaded = loadChatHistory();
          expect(loaded).not.toBeNull();
          expect(loaded!.messages).toHaveLength(messages.length);

          for (let i = 0; i < messages.length; i++) {
            expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves complete messages', () => {
      fc.assert(
        fc.property(
          fc.array(completeMessageArbitrary, { minLength: 1, maxLength: 5 }),
          (messages) => {
            const saveResult = saveChatHistory(messages);
            expect(saveResult).toBe(true);

            const loaded = loadChatHistory();
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(messages.length);

            for (let i = 0; i < messages.length; i++) {
              expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves error messages', () => {
      fc.assert(
        fc.property(fc.array(errorMessageArbitrary, { minLength: 1, maxLength: 5 }), (messages) => {
          const saveResult = saveChatHistory(messages);
          expect(saveResult).toBe(true);

          const loaded = loadChatHistory();
          expect(loaded).not.toBeNull();
          expect(loaded!.messages).toHaveLength(messages.length);

          for (let i = 0; i < messages.length; i++) {
            expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves mixed message arrays', () => {
      fc.assert(
        fc.property(messagesArbitrary, (messages) => {
          const saveResult = saveChatHistory(messages);
          expect(saveResult).toBe(true);

          const loaded = loadChatHistory();

          if (messages.length === 0) {
            // Empty arrays should still be loadable
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(0);
          } else {
            expect(loaded).not.toBeNull();
            expect(loaded!.messages).toHaveLength(messages.length);

            for (let i = 0; i < messages.length; i++) {
              expect(messagesAreEqual(messages[i], loaded!.messages[i])).toBe(true);
            }
          }
        }),
        { numRuns: 5 }
      );
    });

    it('round-trip preserves sessionId', () => {
      fc.assert(
        fc.property(
          messagesArbitrary,
          fc.option(fc.uuid(), { nil: null }),
          (messages, sessionId) => {
            const saveResult = saveChatHistory(messages, sessionId);
            expect(saveResult).toBe(true);

            const loaded = loadChatHistory();
            expect(loaded).not.toBeNull();
            expect(loaded!.sessionId).toBe(sessionId);
          }
        ),
        { numRuns: 5 }
      );
    });

    it('clearChatHistory removes persisted data', () => {
      fc.assert(
        fc.property(messagesArbitrary.filter((m) => m.length > 0), (messages) => {
          // Save messages
          saveChatHistory(messages);

          // Verify they're saved
          const beforeClear = loadChatHistory();
          expect(beforeClear).not.toBeNull();

          // Clear
          clearChatHistory();

          // Verify they're gone
          const afterClear = loadChatHistory();
          expect(afterClear).toBeNull();
        }),
        { numRuns: 5 }
      );
    });
  });
});
