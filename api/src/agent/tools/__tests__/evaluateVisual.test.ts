import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { evaluateVisual, evaluateVisualCore, EvaluateVisualResult } from '../evaluateVisual';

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

describe('evaluateVisual tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const validCode = `
with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part
`;

  const mockStlContent = 'base64stlcontent';
  const mockImages = ['base64image1', 'base64image2', 'base64image3'];

  describe('successful evaluation', () => {
    it('calls image renderer with correct code', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] },
        { angle: 'top', content: mockImages[1] },
        { angle: 'isometric', content: mockImages[2] }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 8,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(mockRenderCode).toHaveBeenCalledWith(validCode, 'evaluate');
    });

    it('calls visual evaluator with images and prompt', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] },
        { angle: 'top', content: mockImages[1] },
        { angle: 'isometric', content: mockImages[2] }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 8,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(mockEvaluateModel).toHaveBeenCalledWith(
        'Create a box',
        mockImages,
        undefined
      );
    });

    it('returns correct structure on success', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] },
        { angle: 'top', content: mockImages[1] },
        { angle: 'isometric', content: mockImages[2] }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 9,
        issues: ['minor issue'],
        suggestions: ['try this'],
        looksCorrect: true
      });

      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(result.success).toBe(true);
      expect(result.score).toBe(9);
      expect(result.issues).toEqual(['minor issue']);
      expect(result.suggestions).toEqual(['try this']);
      expect(result.looksCorrect).toBe(true);
      expect(result.images).toEqual(mockImages);
      expect(result.error).toBeUndefined();
    });
  });

  describe('reference image handling', () => {
    it('includes reference image when URL provided and fetchable', async () => {
      const mockRefImage = 'base64refimage';
      
      // Mock fetch for reference image
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('reference')) {
          return Promise.resolve({
            ok: true,
            headers: {
              get: () => 'image/png'
            },
            arrayBuffer: () => Promise.resolve(Buffer.from(mockRefImage))
          });
        }
        return Promise.reject(new Error('Unknown URL'));
      });

      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 8,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box',
        referenceUrl: 'https://example.com/reference.png'
      });

      // Should have called evaluateModel with a reference image
      expect(mockEvaluateModel).toHaveBeenCalledWith(
        'Create a box',
        expect.any(Array),
        expect.any(String)
      );
    });

    it('continues without reference image if fetch fails', async () => {
      // Mock fetch to fail
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 7,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box',
        referenceUrl: 'https://example.com/reference.png'
      });

      // Should still succeed, just without reference
      expect(result.success).toBe(true);
      expect(mockEvaluateModel).toHaveBeenCalledWith(
        'Create a box',
        expect.any(Array),
        undefined
      );
    });
  });

  describe('error handling', () => {
    it('returns error result when code rendering fails', async () => {
      mockRenderCode.mockResolvedValue({
        success: false,
        files: [],
        message: 'Syntax error in code'
      });

      const result = await evaluateVisualCore({
        code: 'invalid code',
        prompt: 'Create a box'
      });

      expect(result.success).toBe(false);
      expect(result.score).toBe(1);
      expect(result.error).toContain('Code render failed');
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result when no STL file generated', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'output.step', content: 'stepcontent' }],
        message: 'Success'
      });

      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(result.success).toBe(false);
      expect(result.score).toBe(1);
      expect(result.error).toContain('No STL file');
    });

    it('returns error result when image rendering fails', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockRejectedValue(new Error('Puppeteer crashed'));

      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(result.success).toBe(false);
      expect(result.score).toBe(1);
      expect(result.error).toContain('Render failed');
    });

    it('returns error result when visual evaluation fails', async () => {
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'evaluate.stl', content: mockStlContent }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: mockImages[0] }
      ]);
      mockEvaluateModel.mockRejectedValue(new Error('OpenAI API error'));

      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Create a box'
      });

      expect(result.success).toBe(false);
      expect(result.score).toBe(1);
      expect(result.error).toContain('Evaluation failed');
    });
  });

  describe('tool metadata', () => {
    it('has correct name', () => {
      expect(evaluateVisual.name).toBe('evaluate_visual');
    });

    it('has description mentioning score thresholds', () => {
      expect(evaluateVisual.description).toContain('score < 7');
      expect(evaluateVisual.description).toContain('score >= 8');
    });

    it('has description mentioning iteration limit', () => {
      expect(evaluateVisual.description).toContain('10 total iterations');
    });
  });
});


describe('contextual evaluation', () => {
  const validCode = `
with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part
`;

  const mockStlContent = 'base64stlcontent';
  const mockImages = ['base64image1', 'base64image2', 'base64image3'];

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Setup default successful mocks
    mockRenderCode.mockResolvedValue({
      success: true,
      files: [{ filename: 'evaluate.stl', content: mockStlContent }],
      message: 'Success'
    });
    mockRenderStlToImages.mockResolvedValue([
      { angle: 'front', content: mockImages[0] },
      { angle: 'top', content: mockImages[1] },
      { angle: 'isometric', content: mockImages[2] }
    ]);
    mockEvaluateModel.mockResolvedValue({
      score: 8,
      issues: [],
      suggestions: [],
      looksCorrect: true
    });
  });

  describe('refinement context', () => {
    it('includes intended changes in evaluation prompt when isRefinement=true', async () => {
      await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size', 'maintain proportions'],
        preservedAspects: ['overall shape']
      });

      expect(mockEvaluateModel).toHaveBeenCalled();
      const evaluationPrompt = mockEvaluateModel.mock.calls[0][0];
      
      expect(evaluationPrompt).toContain('INTENDED CHANGES');
      expect(evaluationPrompt).toContain('increase size');
      expect(evaluationPrompt).toContain('maintain proportions');
    });

    it('includes preserved aspects in evaluation prompt when isRefinement=true', async () => {
      await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size'],
        preservedAspects: ['overall shape', 'material appearance']
      });

      expect(mockEvaluateModel).toHaveBeenCalled();
      const evaluationPrompt = mockEvaluateModel.mock.calls[0][0];
      
      expect(evaluationPrompt).toContain('PRESERVED ASPECTS');
      expect(evaluationPrompt).toContain('overall shape');
      expect(evaluationPrompt).toContain('material appearance');
    });

    it('includes REFINEMENT keyword in evaluation prompt', async () => {
      await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size'],
        preservedAspects: ['shape']
      });

      const evaluationPrompt = mockEvaluateModel.mock.calls[0][0];
      expect(evaluationPrompt).toContain('REFINEMENT');
    });

    it('uses original prompt when isRefinement=false', async () => {
      const originalPrompt = 'Create a simple box';
      
      await evaluateVisualCore({
        code: validCode,
        prompt: originalPrompt,
        isRefinement: false
      });

      const evaluationPrompt = mockEvaluateModel.mock.calls[0][0];
      expect(evaluationPrompt).toBe(originalPrompt);
      expect(evaluationPrompt).not.toContain('INTENDED CHANGES');
      expect(evaluationPrompt).not.toContain('PRESERVED ASPECTS');
    });

    it('uses original prompt when isRefinement is undefined', async () => {
      const originalPrompt = 'Create a simple box';
      
      await evaluateVisualCore({
        code: validCode,
        prompt: originalPrompt
      });

      const evaluationPrompt = mockEvaluateModel.mock.calls[0][0];
      expect(evaluationPrompt).toBe(originalPrompt);
    });
  });

  describe('previous images handling', () => {
    it('logs when previous images are provided', async () => {
      const consoleSpy = vi.spyOn(console, 'log');
      
      await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size'],
        preservedAspects: ['shape'],
        previousImages: ['prevImage1', 'prevImage2']
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Including 2 previous images')
      );
      
      consoleSpy.mockRestore();
    });

    it('succeeds when previousImages is empty array', async () => {
      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size'],
        preservedAspects: ['shape'],
        previousImages: []
      });

      expect(result.success).toBe(true);
    });

    it('succeeds when previousImages is undefined', async () => {
      const result = await evaluateVisualCore({
        code: validCode,
        prompt: 'Make it bigger',
        isRefinement: true,
        intendedChanges: ['increase size'],
        preservedAspects: ['shape']
      });

      expect(result.success).toBe(true);
    });
  });

  describe('tool schema', () => {
    it('has isRefinement in description', () => {
      expect(evaluateVisual.description).toContain('isRefinement');
    });

    it('has intendedChanges in description', () => {
      expect(evaluateVisual.description).toContain('intendedChanges');
    });

    it('has preservedAspects in description', () => {
      expect(evaluateVisual.description).toContain('preservedAspects');
    });
  });
});
