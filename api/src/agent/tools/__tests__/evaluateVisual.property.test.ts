import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { evaluateVisualCore, EvaluateVisualResult } from '../evaluateVisual';

// Mock the services
vi.mock('../../../services/build123d', () => ({
  renderCode: vi.fn()
}));

vi.mock('../../../services/imageRenderer', () => ({
  renderStlToImages: vi.fn()
}));

vi.mock('../../../services/visualEval', () => ({
  evaluateModel: vi.fn()
}));

// Import mocked modules
import { renderCode } from '../../../services/build123d';
import { renderStlToImages } from '../../../services/imageRenderer';
import { evaluateModel } from '../../../services/visualEval';

const mockRenderCode = vi.mocked(renderCode);
const mockRenderStlToImages = vi.mocked(renderStlToImages);
const mockEvaluateModel = vi.mocked(evaluateModel);

/**
 * Property-based tests for evaluateVisual tool
 * 
 * Feature: iterative-generation-loop
 */

describe('evaluateVisual Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Property 2: Tool Response Structure
   * 
   * For any successful evaluation from the evaluateVisual tool, the result SHALL
   * contain all four required fields: score (number 1-10), issues (array),
   * suggestions (array), and looksCorrect (boolean).
   * 
   * **Validates: Requirements 1.4**
   */
  it('Property 2: Tool Response Structure - successful evaluation contains all required fields', () => {
    fc.assert(
      fc.asyncProperty(
        fc.record({
          score: fc.integer({ min: 1, max: 10 }),
          issues: fc.array(fc.string(), { maxLength: 5 }),
          suggestions: fc.array(fc.string(), { maxLength: 5 }),
          looksCorrect: fc.boolean()
        }),
        async (evalResult) => {
          // Setup mocks for successful evaluation
          mockRenderCode.mockResolvedValue({
            success: true,
            files: [{ filename: 'evaluate.stl', content: 'stlcontent' }],
            message: 'Success'
          });
          mockRenderStlToImages.mockResolvedValue([
            { angle: 'front', content: 'image1' },
            { angle: 'top', content: 'image2' },
            { angle: 'isometric', content: 'image3' }
          ]);
          mockEvaluateModel.mockResolvedValue(evalResult);

          const result = await evaluateVisualCore({
            code: 'valid code',
            prompt: 'test prompt'
          });

          // Verify all required fields are present
          expect(result.success).toBe(true);
          expect(typeof result.score).toBe('number');
          expect(result.score).toBeGreaterThanOrEqual(1);
          expect(result.score).toBeLessThanOrEqual(10);
          expect(Array.isArray(result.issues)).toBe(true);
          expect(Array.isArray(result.suggestions)).toBe(true);
          expect(typeof result.looksCorrect).toBe('boolean');

          // Verify values match what was returned by evaluateModel
          expect(result.score).toBe(evalResult.score);
          expect(result.issues).toEqual(evalResult.issues);
          expect(result.suggestions).toEqual(evalResult.suggestions);
          expect(result.looksCorrect).toBe(evalResult.looksCorrect);
        }
      ),
      { numRuns: 5 }
    );
  });

  /**
   * Property: Error results have consistent structure
   * 
   * For any failed evaluation, the result SHALL have success=false,
   * score=1, looksCorrect=false, and an error message.
   */
  it('Error results have consistent structure', () => {
    fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 100 }),
        async (errorMessage) => {
          // Setup mocks for failed render
          mockRenderCode.mockResolvedValue({
            success: false,
            files: [],
            message: errorMessage
          });

          const result = await evaluateVisualCore({
            code: 'code',
            prompt: 'prompt'
          });

          // Verify error result structure
          expect(result.success).toBe(false);
          expect(result.score).toBe(1);
          expect(result.looksCorrect).toBe(false);
          expect(result.error).toBeDefined();
          expect(typeof result.error).toBe('string');
          expect(Array.isArray(result.issues)).toBe(true);
          expect(result.issues.length).toBeGreaterThan(0);
        }
      ),
      { numRuns: 5 }
    );
  });

  /**
   * Property: Images are included in successful results
   * 
   * For any successful evaluation, the images array SHALL be present
   * and contain the rendered images.
   */
  it('Successful results include rendered images', () => {
    fc.assert(
      fc.asyncProperty(
        fc.array(fc.string({ minLength: 10, maxLength: 100 }), { minLength: 1, maxLength: 3 }),
        async (imageContents) => {
          // Setup mocks
          mockRenderCode.mockResolvedValue({
            success: true,
            files: [{ filename: 'evaluate.stl', content: 'stlcontent' }],
            message: 'Success'
          });
          
          const renderedImages = imageContents.map((content, i) => ({
            angle: ['front', 'top', 'isometric'][i % 3] as 'front' | 'top' | 'isometric',
            content
          }));
          mockRenderStlToImages.mockResolvedValue(renderedImages);
          
          mockEvaluateModel.mockResolvedValue({
            score: 8,
            issues: [],
            suggestions: [],
            looksCorrect: true
          });

          const result = await evaluateVisualCore({
            code: 'code',
            prompt: 'prompt'
          });

          // Verify images are included
          expect(result.success).toBe(true);
          expect(result.images).toBeDefined();
          expect(Array.isArray(result.images)).toBe(true);
          expect(result.images!.length).toBe(imageContents.length);
          expect(result.images).toEqual(imageContents);
        }
      ),
      { numRuns: 5 }
    );
  });
});
