import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IterationTracker, StopReason } from '../iterationTracker';
import { evaluateVisualCore, EvaluateVisualResult } from '../tools/evaluateVisual';

/**
 * Integration tests for the full iteration loop
 * 
 * These tests verify the interaction between components:
 * - IterationTracker
 * - evaluateVisual tool
 * - Agent workflow
 * 
 * External services (build123d, image renderer, visual evaluator) are mocked.
 */

// Mock the services
vi.mock('../../services/build123d', () => ({
  renderCode: vi.fn()
}));

vi.mock('../../services/imageRenderer', () => ({
  renderStlToImages: vi.fn()
}));

vi.mock('../../services/visualEval', () => ({
  evaluateModel: vi.fn()
}));

import { renderCode } from '../../services/build123d';
import { renderStlToImages } from '../../services/imageRenderer';
import { evaluateModel } from '../../services/visualEval';

const mockRenderCode = vi.mocked(renderCode);
const mockRenderStlToImages = vi.mocked(renderStlToImages);
const mockEvaluateModel = vi.mocked(evaluateModel);

describe('Iteration Loop Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('agent iterates on visual feedback', () => {
    it('simulates agent improving code based on visual feedback', async () => {
      const tracker = new IterationTracker();
      
      // Simulate first attempt - low score
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl1' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img1' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 4,
        issues: ['Box is too small', 'Missing fillets'],
        suggestions: ['Increase dimensions', 'Add fillet to edges'],
        looksCorrect: false
      });

      const result1 = await evaluateVisualCore({
        code: 'Box(10, 10, 10)',
        prompt: 'Create a large rounded box'
      });

      tracker.recordAttempt({
        code: 'Box(10, 10, 10)',
        validationResult: { success: true },
        visualResult: {
          score: result1.score,
          issues: result1.issues,
          suggestions: result1.suggestions,
          looksCorrect: result1.looksCorrect
        }
      });

      expect(result1.score).toBe(4);
      expect(result1.issues).toContain('Box is too small');
      expect(tracker.shouldContinue()).toBe(true);

      // Simulate second attempt - improved score
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl2' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img2' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 7,
        issues: ['Fillets could be larger'],
        suggestions: ['Increase fillet radius'],
        looksCorrect: true
      });

      const result2 = await evaluateVisualCore({
        code: 'Box(50, 50, 50); fillet(edges, 2)',
        prompt: 'Create a large rounded box'
      });

      tracker.recordAttempt({
        code: 'Box(50, 50, 50); fillet(edges, 2)',
        validationResult: { success: true },
        visualResult: {
          score: result2.score,
          issues: result2.issues,
          suggestions: result2.suggestions,
          looksCorrect: result2.looksCorrect
        }
      });

      expect(result2.score).toBe(7);
      expect(tracker.shouldContinue()).toBe(true); // Still below 8

      // Simulate third attempt - quality achieved
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl3' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img3' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 9,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      const result3 = await evaluateVisualCore({
        code: 'Box(50, 50, 50); fillet(edges, 5)',
        prompt: 'Create a large rounded box'
      });

      tracker.recordAttempt({
        code: 'Box(50, 50, 50); fillet(edges, 5)',
        validationResult: { success: true },
        visualResult: {
          score: result3.score,
          issues: result3.issues,
          suggestions: result3.suggestions,
          looksCorrect: result3.looksCorrect
        }
      });

      expect(result3.score).toBe(9);
      expect(tracker.shouldContinue()).toBe(false);
      expect(tracker.getStopReason()).toBe('quality_achieved');

      // Verify best attempt is the final one
      const best = tracker.getBestAttempt();
      expect(best?.visualResult?.score).toBe(9);
      expect(best?.code).toContain('fillet(edges, 5)');
    });
  });

  describe('iteration stops at quality threshold', () => {
    it('stops when score >= 8 and looksCorrect is true', async () => {
      const tracker = new IterationTracker();

      // Single attempt that meets quality threshold
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: 'img' }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 8,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      const result = await evaluateVisualCore({
        code: 'good code',
        prompt: 'test'
      });

      tracker.recordAttempt({
        code: 'good code',
        validationResult: { success: true },
        visualResult: {
          score: result.score,
          issues: result.issues,
          suggestions: result.suggestions,
          looksCorrect: result.looksCorrect
        }
      });

      expect(tracker.shouldContinue()).toBe(false);
      expect(tracker.getStopReason()).toBe('quality_achieved');
      expect(tracker.getAttemptCount()).toBe(1);
    });
  });

  describe('iteration stops at max iterations', () => {
    it('stops after 10 attempts without achieving quality', async () => {
      const tracker = new IterationTracker(10, 8);

      // Setup mocks for consistently low scores
      mockRenderCode.mockResolvedValue({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValue([
        { angle: 'front', content: 'img' }
      ]);
      mockEvaluateModel.mockResolvedValue({
        score: 5,
        issues: ['Still not right'],
        suggestions: ['Keep trying'],
        looksCorrect: false
      });

      // Simulate 10 iterations
      for (let i = 0; i < 10; i++) {
        const result = await evaluateVisualCore({
          code: `attempt ${i}`,
          prompt: 'test'
        });

        tracker.recordAttempt({
          code: `attempt ${i}`,
          validationResult: { success: true },
          visualResult: {
            score: result.score,
            issues: result.issues,
            suggestions: result.suggestions,
            looksCorrect: result.looksCorrect
          }
        });
      }

      expect(tracker.shouldContinue()).toBe(false);
      expect(tracker.getStopReason()).toBe('max_iterations');
      expect(tracker.getAttemptCount()).toBe(10);
    });
  });

  describe('quality improves across iterations', () => {
    it('tracks improving scores and returns best attempt', async () => {
      const tracker = new IterationTracker();
      const scores = [3, 5, 7, 6, 8]; // Scores improve but not monotonically

      for (let i = 0; i < scores.length; i++) {
        mockRenderCode.mockResolvedValueOnce({
          success: true,
          files: [{ filename: 'output.stl', content: `stl${i}` }],
          message: 'Success'
        });
        mockRenderStlToImages.mockResolvedValueOnce([
          { angle: 'front', content: `img${i}` }
        ]);
        mockEvaluateModel.mockResolvedValueOnce({
          score: scores[i],
          issues: scores[i] < 8 ? ['needs work'] : [],
          suggestions: [],
          looksCorrect: scores[i] >= 7
        });

        const result = await evaluateVisualCore({
          code: `code v${i}`,
          prompt: 'test'
        });

        tracker.recordAttempt({
          code: `code v${i}`,
          validationResult: { success: true },
          visualResult: {
            score: result.score,
            issues: result.issues,
            suggestions: result.suggestions,
            looksCorrect: result.looksCorrect
          }
        });

        if (!tracker.shouldContinue()) break;
      }

      // Best attempt should be the one with score 8
      const best = tracker.getBestAttempt();
      expect(best?.visualResult?.score).toBe(8);
      expect(best?.code).toBe('code v4');
      expect(tracker.getStopReason()).toBe('quality_achieved');
    });
  });

  describe('handles complex prompts needing multiple iterations', () => {
    it('iterates until complex model is correct', async () => {
      const tracker = new IterationTracker();
      
      // First attempt - missing features
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl1' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img1' },
        { angle: 'top', content: 'img2' },
        { angle: 'isometric', content: 'img3' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 3,
        issues: [
          'Missing handle',
          'Cup is too shallow',
          'No base'
        ],
        suggestions: [
          'Add a torus for the handle',
          'Increase cylinder height',
          'Add a base plate'
        ],
        looksCorrect: false
      });

      const result1 = await evaluateVisualCore({
        code: 'Cylinder(30, 50)',
        prompt: 'Create a coffee mug with handle'
      });

      tracker.recordAttempt({
        code: 'Cylinder(30, 50)',
        validationResult: { success: true },
        visualResult: {
          score: result1.score,
          issues: result1.issues,
          suggestions: result1.suggestions,
          looksCorrect: result1.looksCorrect
        }
      });

      expect(result1.issues.length).toBe(3);
      expect(tracker.shouldContinue()).toBe(true);

      // Second attempt - partial fix
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl2' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img4' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 6,
        issues: ['Handle position is off'],
        suggestions: ['Move handle to the side'],
        looksCorrect: false
      });

      const result2 = await evaluateVisualCore({
        code: 'Cylinder(30, 80) + Torus(10, 3)',
        prompt: 'Create a coffee mug with handle'
      });

      tracker.recordAttempt({
        code: 'Cylinder(30, 80) + Torus(10, 3)',
        validationResult: { success: true },
        visualResult: {
          score: result2.score,
          issues: result2.issues,
          suggestions: result2.suggestions,
          looksCorrect: result2.looksCorrect
        }
      });

      expect(result2.score).toBe(6);
      expect(tracker.shouldContinue()).toBe(true);

      // Third attempt - success
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl3' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img5' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 9,
        issues: [],
        suggestions: [],
        looksCorrect: true
      });

      const result3 = await evaluateVisualCore({
        code: 'Cylinder(30, 80) + Torus(10, 3).move(35, 0, 40)',
        prompt: 'Create a coffee mug with handle'
      });

      tracker.recordAttempt({
        code: 'Cylinder(30, 80) + Torus(10, 3).move(35, 0, 40)',
        validationResult: { success: true },
        visualResult: {
          score: result3.score,
          issues: result3.issues,
          suggestions: result3.suggestions,
          looksCorrect: result3.looksCorrect
        }
      });

      expect(tracker.shouldContinue()).toBe(false);
      expect(tracker.getStopReason()).toBe('quality_achieved');
      expect(tracker.getAttemptCount()).toBe(3);

      const best = tracker.getBestAttempt();
      expect(best?.visualResult?.score).toBe(9);
    });
  });

  describe('handles validation failures in iteration loop', () => {
    it('continues iterating after validation failure', async () => {
      const tracker = new IterationTracker();

      // First attempt - validation fails
      tracker.recordAttempt({
        code: 'invalid syntax',
        validationResult: { success: false, error: 'SyntaxError' }
      });

      expect(tracker.shouldContinue()).toBe(true);
      expect(tracker.getBestAttempt()).toBeNull();

      // Second attempt - validation succeeds but low score
      mockRenderCode.mockResolvedValueOnce({
        success: true,
        files: [{ filename: 'output.stl', content: 'stl' }],
        message: 'Success'
      });
      mockRenderStlToImages.mockResolvedValueOnce([
        { angle: 'front', content: 'img' }
      ]);
      mockEvaluateModel.mockResolvedValueOnce({
        score: 5,
        issues: ['needs work'],
        suggestions: [],
        looksCorrect: false
      });

      const result = await evaluateVisualCore({
        code: 'valid code',
        prompt: 'test'
      });

      tracker.recordAttempt({
        code: 'valid code',
        validationResult: { success: true },
        visualResult: {
          score: result.score,
          issues: result.issues,
          suggestions: result.suggestions,
          looksCorrect: result.looksCorrect
        }
      });

      expect(tracker.shouldContinue()).toBe(true);
      expect(tracker.getBestAttempt()?.code).toBe('valid code');
      expect(tracker.getAttemptCount()).toBe(2);
    });
  });
});
