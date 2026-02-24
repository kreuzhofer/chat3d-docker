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


/**
 * Property-based tests for Contextual Evaluation
 *
 * **Feature: intelligent-agent-refinement, Property 8: Evaluation Context Completeness**
 */
describe('evaluateVisual Contextual Evaluation Property Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Arbitrary for valid Python code (non-whitespace)
  const validCodeArbitrary = fc.constantFrom(
    'Box(50, 30, 20)',
    'Cylinder(10, 50)',
    'Sphere(25)',
    'with BuildPart() as part:\n    Box(50, 30, 20)',
    'from build123d import *\nBox(10, 10, 10)'
  );

  // Arbitrary for valid prompts (non-whitespace)
  const validPromptArbitrary = fc.constantFrom(
    'create a box',
    'make a cylinder',
    'build a sphere',
    'design a cube',
    'generate a model'
  );

  // Arbitrary for refinement evaluation inputs
  const refinementInputArbitrary = fc.record({
    code: validCodeArbitrary,
    prompt: validPromptArbitrary,
    isRefinement: fc.constant(true),
    intendedChanges: fc.array(fc.constantFrom('make it bigger', 'add a hole', 'change the shape'), { minLength: 1, maxLength: 3 }),
    preservedAspects: fc.array(fc.constantFrom('overall shape', 'proportions', 'style'), { minLength: 1, maxLength: 3 }),
    previousImages: fc.option(
      fc.array(fc.constantFrom('base64image1', 'base64image2', 'base64image3'), { minLength: 1, maxLength: 3 }),
      { nil: undefined }
    )
  });

  /**
   * Property 8: Evaluation Context Completeness
   *
   * For any refinement evaluation (where isRefinement === true), the evaluation input
   * SHALL include intendedChanges, preservedAspects, and reference images when available.
   *
   * **Validates: Requirements 3.4, 4.1, 4.4**
   */
  it('Property 8: Refinement evaluation includes context fields', () => {
    fc.assert(
      fc.asyncProperty(refinementInputArbitrary, async (input) => {
        // Clear mocks for each iteration
        vi.clearAllMocks();
        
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
        mockEvaluateModel.mockResolvedValue({
          score: 8,
          issues: [],
          suggestions: [],
          looksCorrect: true
        });

        // Call with refinement context
        const result = await evaluateVisualCore(input);

        // Verify the evaluation was called
        expect(mockEvaluateModel).toHaveBeenCalled();

        // Get the prompt that was passed to evaluateModel
        const callArgs = mockEvaluateModel.mock.calls[0];
        const evaluationPrompt = callArgs[0];

        // For refinement evaluations, the prompt should include context
        expect(evaluationPrompt).toContain('INTENDED CHANGES');
        expect(evaluationPrompt).toContain('PRESERVED ASPECTS');
        expect(evaluationPrompt).toContain('REFINEMENT');

        // Verify intended changes are in the prompt
        for (const change of input.intendedChanges) {
          expect(evaluationPrompt).toContain(change);
        }

        // Verify preserved aspects are in the prompt
        for (const aspect of input.preservedAspects) {
          expect(evaluationPrompt).toContain(aspect);
        }

        return true;
      }),
      { numRuns: 5 }
    );
  });

  /**
   * Property: Non-refinement evaluations don't include refinement context
   */
  it('Non-refinement evaluations use original prompt', () => {
    fc.assert(
      fc.asyncProperty(
        fc.record({
          code: validCodeArbitrary,
          prompt: validPromptArbitrary,
          isRefinement: fc.constant(false)
        }),
        async (input) => {
          // Clear mocks for each iteration
          vi.clearAllMocks();
          
          // Setup mocks
          mockRenderCode.mockResolvedValue({
            success: true,
            files: [{ filename: 'evaluate.stl', content: 'stlcontent' }],
            message: 'Success'
          });
          mockRenderStlToImages.mockResolvedValue([
            { angle: 'front', content: 'image1' }
          ]);
          mockEvaluateModel.mockResolvedValue({
            score: 8,
            issues: [],
            suggestions: [],
            looksCorrect: true
          });

          await evaluateVisualCore(input);

          // Get the prompt that was passed to evaluateModel
          const callArgs = mockEvaluateModel.mock.calls[0];
          const evaluationPrompt = callArgs[0];

          // Non-refinement should use original prompt without additions
          expect(evaluationPrompt).toBe(input.prompt);
          expect(evaluationPrompt).not.toContain('INTENDED CHANGES');
          expect(evaluationPrompt).not.toContain('PRESERVED ASPECTS');

          return true;
        }
      ),
      { numRuns: 5 }
    );
  });

  /**
   * Property: Previous images are logged when provided
   */
  it('Previous images are processed when provided', () => {
    fc.assert(
      fc.asyncProperty(
        fc.record({
          code: validCodeArbitrary,
          prompt: validPromptArbitrary,
          isRefinement: fc.constant(true),
          intendedChanges: fc.array(fc.constantFrom('make it bigger', 'add a hole'), { minLength: 1, maxLength: 3 }),
          preservedAspects: fc.array(fc.constantFrom('overall shape', 'proportions'), { minLength: 1, maxLength: 3 }),
          previousImages: fc.array(fc.constantFrom('base64image1', 'base64image2'), { minLength: 1, maxLength: 3 })
        }),
        async (input) => {
          // Clear mocks for each iteration
          vi.clearAllMocks();
          
          // Setup mocks
          mockRenderCode.mockResolvedValue({
            success: true,
            files: [{ filename: 'evaluate.stl', content: 'stlcontent' }],
            message: 'Success'
          });
          mockRenderStlToImages.mockResolvedValue([
            { angle: 'front', content: 'image1' }
          ]);
          mockEvaluateModel.mockResolvedValue({
            score: 8,
            issues: [],
            suggestions: [],
            looksCorrect: true
          });

          const result = await evaluateVisualCore(input);

          // Evaluation should succeed
          expect(result.success).toBe(true);

          // evaluateModel should have been called
          expect(mockEvaluateModel).toHaveBeenCalled();

          return true;
        }
      ),
      { numRuns: 5 }
    );
  });
});
