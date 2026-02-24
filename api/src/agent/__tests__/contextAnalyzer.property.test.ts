import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as fc from 'fast-check';

/**
 * Property-based tests for Context Analyzer
 * 
 * **Feature: intelligent-agent-refinement, Property 1: Request Type Classification**
 */

// Mock OpenAI before importing the module
vi.mock('openai', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{
              message: {
                content: JSON.stringify({
                  requestType: 'new',
                  searchSuggestions: []
                })
              }
            }]
          })
        }
      }
    }))
  };
});

// Import after mocking
import { ContextAnalyzer, ChatMessage } from '../contextAnalyzer';
import type OpenAI from 'openai';

// Mock OpenAI client factory for tests
const createMockOpenAI = (responseType: 'new' | 'refinement' | 'ambiguous' = 'new') => {
  return {
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{
            message: {
              content: JSON.stringify({
                requestType: responseType,
                intendedChanges: responseType === 'refinement' ? ['some change'] : undefined,
                preservedAspects: responseType === 'refinement' ? ['some aspect'] : undefined,
                ambiguityReasons: responseType === 'ambiguous' ? ['unclear request'] : undefined,
                suggestedQuestions: responseType === 'ambiguous' ? ['What do you mean?'] : undefined,
                searchSuggestions: []
              })
            }
          }]
        })
      }
    }
  } as unknown as OpenAI;
};

// Arbitrary for generating random chat messages
const chatMessageArbitrary: fc.Arbitrary<ChatMessage> = fc.record({
  role: fc.constantFrom('user', 'assistant') as fc.Arbitrary<'user' | 'assistant'>,
  content: fc.string({ minLength: 1, maxLength: 200 }),
  code: fc.option(fc.string({ minLength: 10, maxLength: 100 }), { nil: undefined }),
  timestamp: fc.date()
});

// Arbitrary for generating chat history (array of messages)
const chatHistoryArbitrary = fc.array(chatMessageArbitrary, {
  minLength: 0,
  maxLength: 10
});

// Arbitrary for generating current user messages
const currentMessageArbitrary = fc.string({ minLength: 1, maxLength: 200 });

// Valid request types
const validRequestTypes = ['new', 'refinement', 'ambiguous'] as const;

describe('ContextAnalyzer Property Tests', () => {
  /**
   * Property 1: Request Type Classification
   * 
   * For any chat history and current message, the Context Analyzer SHALL classify
   * the request as either 'new', 'refinement', or 'ambiguous', and the classification
   * SHALL be consistent when given the same inputs.
   * 
   * **Validates: Requirements 1.1**
   */
  describe('Property 1: Request Type Classification', () => {
    it('analyze() always returns a valid requestType for any input', async () => {
      // Test with mocked LLM returning each valid type
      for (const expectedType of validRequestTypes) {
        const mockOpenAI = createMockOpenAI(expectedType);
        const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

        await fc.assert(
          fc.asyncProperty(
            currentMessageArbitrary,
            chatHistoryArbitrary,
            async (currentMessage, chatHistory) => {
              const result = await analyzer.analyze(currentMessage, chatHistory);

              // Result must have a requestType
              expect(result).toHaveProperty('requestType');

              // requestType must be one of the valid types
              expect(validRequestTypes).toContain(result.requestType);

              // Result must be a valid ContextAnalysis object
              expect(typeof result.requestType).toBe('string');
            }
          ),
          { numRuns: 10 }
        );
      }
    });

    it('analyze() returns consistent results for the same inputs', async () => {
      const mockOpenAI = createMockOpenAI('refinement');
      const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

      await fc.assert(
        fc.asyncProperty(
          currentMessageArbitrary,
          chatHistoryArbitrary,
          async (currentMessage, chatHistory) => {
            // Call analyze twice with the same inputs
            const result1 = await analyzer.analyze(currentMessage, chatHistory);
            const result2 = await analyzer.analyze(currentMessage, chatHistory);

            // Results should be consistent (same requestType)
            expect(result1.requestType).toBe(result2.requestType);
          }
        ),
        { numRuns: 10 }
      );
    });

    it('analyze() returns "new" for empty chat history', async () => {
      const mockOpenAI = createMockOpenAI('new');
      const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

      await fc.assert(
        fc.asyncProperty(
          currentMessageArbitrary,
          async (currentMessage) => {
            const result = await analyzer.analyze(currentMessage, []);

            // Empty chat history should always result in 'new' request type
            expect(result.requestType).toBe('new');
          }
        ),
        { numRuns: 10 }
      );
    });

    it('analyze() handles LLM failure gracefully with keyword fallback', async () => {
      // Create a mock that throws an error to trigger fallback
      const failingMockOpenAI = {
        chat: {
          completions: {
            create: vi.fn().mockRejectedValue(new Error('LLM API Error'))
          }
        }
      } as unknown as OpenAI;

      const analyzer = new ContextAnalyzer(failingMockOpenAI, 'gpt-4o');

      await fc.assert(
        fc.asyncProperty(
          currentMessageArbitrary,
          chatHistoryArbitrary,
          async (currentMessage, chatHistory) => {
            // Should not throw, should fall back to keyword-based analysis
            const result = await analyzer.analyze(currentMessage, chatHistory);

            // Result must still have a valid requestType
            expect(result).toHaveProperty('requestType');
            expect(validRequestTypes).toContain(result.requestType);
          }
        ),
        { numRuns: 10 }
      );
    });

    it('analyze() result structure is always valid ContextAnalysis', async () => {
      const mockOpenAI = createMockOpenAI('refinement');
      const analyzer = new ContextAnalyzer(mockOpenAI, 'gpt-4o');

      await fc.assert(
        fc.asyncProperty(
          currentMessageArbitrary,
          chatHistoryArbitrary,
          async (currentMessage, chatHistory) => {
            const result = await analyzer.analyze(currentMessage, chatHistory);

            // Validate the structure of ContextAnalysis
            expect(result).toHaveProperty('requestType');
            expect(['new', 'refinement', 'ambiguous']).toContain(result.requestType);

            // Optional fields should be undefined or arrays
            if (result.intendedChanges !== undefined) {
              expect(Array.isArray(result.intendedChanges)).toBe(true);
            }
            if (result.preservedAspects !== undefined) {
              expect(Array.isArray(result.preservedAspects)).toBe(true);
            }
            if (result.ambiguityReasons !== undefined) {
              expect(Array.isArray(result.ambiguityReasons)).toBe(true);
            }
            if (result.suggestedQuestions !== undefined) {
              expect(Array.isArray(result.suggestedQuestions)).toBe(true);
            }
            if (result.searchSuggestions !== undefined) {
              expect(Array.isArray(result.searchSuggestions)).toBe(true);
            }
            if (result.previousCode !== undefined) {
              expect(typeof result.previousCode).toBe('string');
            }
          }
        ),
        { numRuns: 10 }
      );
    });
  });
});
