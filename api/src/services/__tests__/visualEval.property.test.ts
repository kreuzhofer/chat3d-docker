/**
 * Property-Based Tests for Visual Evaluation Service
 *
 * These tests verify parsing logic and score derivation across randomized inputs.
 * No OpenAI API calls are made - these test pure functions only.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { parseEvaluationResponse } from '../visualEval';

describe('parseEvaluationResponse - Property Tests', () => {
  /**
   * Property 6: Valid JSON Parsing
   * For any valid JSON string containing score, issues, and suggestions fields,
   * parseEvaluationResponse SHALL return an EvaluationResult with those values correctly extracted.
   *
   * **Validates: Requirements 4.1**
   */
  describe('Property 6: Valid JSON Parsing', () => {
    it('correctly extracts all fields from valid JSON', () => {
      const validEvaluationJson = fc.record({
        score: fc.integer({ min: 1, max: 10 }),
        issues: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { maxLength: 5 }),
        suggestions: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { maxLength: 5 })
      });

      fc.assert(
        fc.property(validEvaluationJson, (input) => {
          const jsonStr = JSON.stringify(input);
          const result = parseEvaluationResponse(jsonStr);

          // Score should match (within valid range)
          expect(result.score).toBe(input.score);
          // Issues should match
          expect(result.issues).toEqual(input.issues);
          // Suggestions should match
          expect(result.suggestions).toEqual(input.suggestions);
          // looksCorrect should be derived from score
          expect(result.looksCorrect).toBe(input.score >= 7);
        }),
        { numRuns: 10 }
      );
    });

    it('correctly extracts JSON from code blocks', () => {
      const validEvaluationJson = fc.record({
        score: fc.integer({ min: 1, max: 10 }),
        issues: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 }),
        suggestions: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { maxLength: 3 })
      });

      fc.assert(
        fc.property(validEvaluationJson, (input) => {
          const jsonStr = '```json\n' + JSON.stringify(input) + '\n```';
          const result = parseEvaluationResponse(jsonStr);

          expect(result.score).toBe(input.score);
          expect(result.issues).toEqual(input.issues);
          expect(result.suggestions).toEqual(input.suggestions);
        }),
        { numRuns: 10 }
      );
    });

    it('result always has all required fields', () => {
      const validEvaluationJson = fc.record({
        score: fc.integer({ min: 1, max: 10 }),
        issues: fc.array(fc.string(), { maxLength: 5 }),
        suggestions: fc.array(fc.string(), { maxLength: 5 })
      });

      fc.assert(
        fc.property(validEvaluationJson, (input) => {
          const result = parseEvaluationResponse(JSON.stringify(input));

          // All four required fields must exist
          expect(result).toHaveProperty('score');
          expect(result).toHaveProperty('issues');
          expect(result).toHaveProperty('suggestions');
          expect(result).toHaveProperty('looksCorrect');

          // Types must be correct
          expect(typeof result.score).toBe('number');
          expect(Array.isArray(result.issues)).toBe(true);
          expect(Array.isArray(result.suggestions)).toBe(true);
          expect(typeof result.looksCorrect).toBe('boolean');
        }),
        { numRuns: 10 }
      );
    });
  });

  /**
   * Property 7: Score Clamping
   * For any parsed score value, the resulting EvaluationResult.score SHALL be
   * clamped to the range [1, 10]. Scores below 1 become 1, scores above 10 become 10.
   *
   * **Validates: Requirements 4.4**
   */
  describe('Property 7: Score Clamping', () => {
    it('clamps scores below 1 to 1', () => {
      const lowScores = fc.integer({ min: -1000, max: 0 });

      fc.assert(
        fc.property(lowScores, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.score).toBe(1);
        }),
        { numRuns: 10 }
      );
    });

    it('clamps scores above 10 to 10', () => {
      const highScores = fc.integer({ min: 11, max: 1000 });

      fc.assert(
        fc.property(highScores, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.score).toBe(10);
        }),
        { numRuns: 10 }
      );
    });

    it('preserves valid scores in range 1-10', () => {
      const validScores = fc.integer({ min: 1, max: 10 });

      fc.assert(
        fc.property(validScores, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.score).toBe(score);
        }),
        { numRuns: 10 }
      );
    });

    it('score is always within 1-10 range regardless of input', () => {
      const anyScore = fc.oneof(
        fc.integer({ min: -1000, max: 0 }),
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 11, max: 1000 })
      );

      fc.assert(
        fc.property(anyScore, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.score).toBeGreaterThanOrEqual(1);
          expect(result.score).toBeLessThanOrEqual(10);
        }),
        { numRuns: 10 }
      );
    });
  });

  /**
   * Property 2: looksCorrect Derivation Logic
   * For any EvaluationResult, looksCorrect SHALL be true if and only if score >= 7.
   * Conversely, looksCorrect SHALL be false when score < 7.
   *
   * **Validates: Requirements 1.3, 1.4**
   */
  describe('Property 2: looksCorrect Derivation Logic', () => {
    it('looksCorrect is true when score >= 7', () => {
      const highScores = fc.integer({ min: 7, max: 10 });

      fc.assert(
        fc.property(highScores, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.looksCorrect).toBe(true);
        }),
        { numRuns: 10 }
      );
    });

    it('looksCorrect is false when score < 7', () => {
      const lowScores = fc.integer({ min: 1, max: 6 });

      fc.assert(
        fc.property(lowScores, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.looksCorrect).toBe(false);
        }),
        { numRuns: 10 }
      );
    });

    it('looksCorrect derivation is consistent: (score >= 7) === looksCorrect', () => {
      const anyValidScore = fc.integer({ min: 1, max: 10 });

      fc.assert(
        fc.property(anyValidScore, (score) => {
          const input = { score, issues: [], suggestions: [] };
          const result = parseEvaluationResponse(JSON.stringify(input));

          expect(result.looksCorrect).toBe(score >= 7);
        }),
        { numRuns: 10 }
      );
    });
  });
});


// Additional property tests for evaluateModel

// Create mock before importing the module
const mockCreate = vi.fn();

vi.mock('openai', () => {
  return {
    default: class MockOpenAI {
      chat = {
        completions: {
          create: mockCreate
        }
      };
    }
  };
});

// Import after mocking
import { evaluateModel } from '../visualEval';

describe('evaluateModel - Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Property 8: No Exceptions Thrown
   * For any input to evaluateModel (valid or invalid prompts, images, or API responses),
   * the function SHALL return an EvaluationResult without throwing an exception.
   *
   * **Validates: Requirements 5.1, 5.4**
   */
  describe('Property 8: No Exceptions Thrown', () => {
    it('never throws for random valid inputs', async () => {
      // Mock successful API response
      mockCreate.mockResolvedValue({
        choices: [{
          message: {
            content: JSON.stringify({ score: 7, issues: [], suggestions: [] })
          }
        }]
      });

      const validInputs = fc.record({
        prompt: fc.string({ minLength: 1, maxLength: 200 }),
        images: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { minLength: 1, maxLength: 3 })
      });

      await fc.assert(
        fc.asyncProperty(validInputs, async ({ prompt, images }) => {
          // Should not throw
          const result = await evaluateModel(prompt, images);
          
          // Should always return a valid result structure
          expect(result).toHaveProperty('score');
          expect(result).toHaveProperty('issues');
          expect(result).toHaveProperty('suggestions');
          expect(result).toHaveProperty('looksCorrect');
        }),
        { numRuns: 5 }
      );
    });

    it('never throws for invalid inputs', async () => {
      const invalidInputs = fc.oneof(
        // Empty prompt
        fc.record({
          prompt: fc.constant(''),
          images: fc.array(fc.string(), { minLength: 1, maxLength: 3 })
        }),
        // Empty images
        fc.record({
          prompt: fc.string({ minLength: 1 }),
          images: fc.constant([] as string[])
        }),
        // Both empty
        fc.record({
          prompt: fc.constant(''),
          images: fc.constant([] as string[])
        })
      );

      await fc.assert(
        fc.asyncProperty(invalidInputs, async ({ prompt, images }) => {
          // Should not throw
          const result = await evaluateModel(prompt, images as string[]);
          
          // Should always return a valid result structure
          expect(result).toHaveProperty('score');
          expect(result).toHaveProperty('issues');
          expect(result).toHaveProperty('suggestions');
          expect(result).toHaveProperty('looksCorrect');
          
          // Invalid inputs should result in looksCorrect = false
          expect(result.looksCorrect).toBe(false);
        }),
        { numRuns: 5 }
      );
    });

    it('never throws when API returns errors', async () => {
      const errorTypes = fc.oneof(
        fc.constant(new Error('API rate limit')),
        fc.constant(new Error('Network error')),
        fc.constant(new Error('Invalid API key')),
        fc.constant((() => { const e = new Error('Aborted'); e.name = 'AbortError'; return e; })())
      );

      await fc.assert(
        fc.asyncProperty(errorTypes, async (error) => {
          mockCreate.mockRejectedValueOnce(error);
          
          // Should not throw
          const result = await evaluateModel('test prompt', ['imageData']);
          
          // Should always return a valid result structure
          expect(result).toHaveProperty('score');
          expect(result).toHaveProperty('issues');
          expect(result).toHaveProperty('suggestions');
          expect(result).toHaveProperty('looksCorrect');
          
          // Errors should result in looksCorrect = false
          expect(result.looksCorrect).toBe(false);
        }),
        { numRuns: 5 }
      );
    });

    it('never throws when API returns malformed responses', async () => {
      const malformedResponses = fc.oneof(
        // Empty choices
        fc.constant({ choices: [] }),
        // Null content
        fc.constant({ choices: [{ message: { content: null } }] }),
        // Invalid JSON content
        fc.constant({ choices: [{ message: { content: 'not json' } }] }),
        // Missing message
        fc.constant({ choices: [{}] }),
        // Undefined response
        fc.constant(undefined)
      );

      await fc.assert(
        fc.asyncProperty(malformedResponses, async (response) => {
          mockCreate.mockResolvedValueOnce(response);
          
          // Should not throw
          const result = await evaluateModel('test prompt', ['imageData']);
          
          // Should always return a valid result structure
          expect(result).toHaveProperty('score');
          expect(result).toHaveProperty('issues');
          expect(result).toHaveProperty('suggestions');
          expect(result).toHaveProperty('looksCorrect');
        }),
        { numRuns: 5 }
      );
    });
  });
});
