import { describe, it, expect } from 'vitest';
import { buildEvaluationPrompt } from '../visualEval';

describe('buildEvaluationPrompt', () => {
  describe('user request inclusion', () => {
    /**
     * Validates: Requirements 2.1
     * THE Evaluation_Prompt SHALL include the original user request for context
     */
    it('contains the user request text verbatim', () => {
      const userPrompt = 'Create a 3D model of a coffee mug with a handle';
      const result = buildEvaluationPrompt(userPrompt, false);

      expect(result).toContain(userPrompt);
    });

    it('contains user request with special characters', () => {
      const userPrompt = 'Create a box with dimensions 10mm x 20mm x 30mm (with rounded edges)';
      const result = buildEvaluationPrompt(userPrompt, false);

      expect(result).toContain(userPrompt);
    });

    it('contains user request with multiline text', () => {
      const userPrompt = 'Create a phone stand\nwith adjustable angle\nand cable management';
      const result = buildEvaluationPrompt(userPrompt, false);

      expect(result).toContain(userPrompt);
    });
  });

  describe('scoring instructions', () => {
    /**
     * Validates: Requirements 2.2
     * THE Evaluation_Prompt SHALL instruct the vision model to score from 1-10
     */
    it('includes 1-10 scoring instructions', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      // Should mention the scoring scale
      expect(result).toContain('1-10');
      expect(result).toMatch(/score/i);
    });

    it('includes scoring criteria descriptions', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      // Should include descriptions for different score ranges
      expect(result).toContain('1-3');
      expect(result).toContain('4-6');
      expect(result).toContain('7-8');
      expect(result).toContain('9-10');
    });

    it('includes instructions for evaluating shape, proportions, and features', () => {
      /**
       * Validates: Requirements 2.3
       * THE Evaluation_Prompt SHALL instruct the vision model to list specific issues
       * with shape, proportions, and features
       */
      const result = buildEvaluationPrompt('test prompt', false);

      expect(result.toLowerCase()).toContain('shape');
      expect(result.toLowerCase()).toContain('proportion');
      expect(result.toLowerCase()).toContain('feature');
    });

    it('includes instructions for code-level fix suggestions', () => {
      /**
       * Validates: Requirements 2.4
       * THE Evaluation_Prompt SHALL instruct the vision model to suggest code-level fixes
       */
      const result = buildEvaluationPrompt('test prompt', false);

      expect(result.toLowerCase()).toContain('suggestion');
      // Should mention code-level or parameter adjustments
      expect(result).toMatch(/code|parameter|build123d/i);
    });
  });

  describe('JSON output format', () => {
    /**
     * Validates: Requirements 2.5
     * THE Evaluation_Prompt SHALL request output in a structured JSON format
     */
    it('requests JSON output format', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      expect(result).toContain('JSON');
    });

    it('includes JSON structure example with required fields', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      // Should show the expected JSON structure
      expect(result).toContain('"score"');
      expect(result).toContain('"issues"');
      expect(result).toContain('"suggestions"');
    });

    it('includes json code block marker', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      expect(result).toContain('```json');
    });
  });

  describe('reference image comparison instructions', () => {
    /**
     * Validates: Requirements 3.2
     * WHEN a Reference_Image is provided, THE Evaluation_Prompt SHALL instruct
     * the vision model to compare the generated model to the reference
     */
    it('includes reference comparison instructions when hasReferenceImage is true', () => {
      const result = buildEvaluationPrompt('test prompt', true);

      expect(result.toLowerCase()).toContain('reference');
      expect(result).toMatch(/compare|comparison|similarity/i);
    });

    it('includes instructions to weight reference in scoring when hasReferenceImage is true', () => {
      const result = buildEvaluationPrompt('test prompt', true);

      // Should mention weighting the reference image in evaluation
      expect(result.toLowerCase()).toContain('reference');
      expect(result).toMatch(/weight|significant|heavily/i);
    });

    /**
     * Validates: Requirements 3.4
     * IF no Reference_Image is provided, THEN THE Visual_Evaluator SHALL evaluate
     * based solely on the prompt description
     */
    it('does NOT include reference comparison instructions when hasReferenceImage is false', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      // Should not contain reference comparison specific text
      expect(result).not.toMatch(/reference image comparison/i);
      expect(result).not.toMatch(/compare to reference/i);
      expect(result).not.toMatch(/reference similarity/i);
    });

    it('prompt differs based on hasReferenceImage flag', () => {
      const withReference = buildEvaluationPrompt('test prompt', true);
      const withoutReference = buildEvaluationPrompt('test prompt', false);

      // The prompts should be different
      expect(withReference).not.toEqual(withoutReference);
      // The one with reference should be longer (has additional instructions)
      expect(withReference.length).toBeGreaterThan(withoutReference.length);
    });
  });

  describe('prompt structure', () => {
    it('returns a non-empty string', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });

    it('handles empty user prompt', () => {
      const result = buildEvaluationPrompt('', false);

      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });

    it('includes evaluation context section', () => {
      const result = buildEvaluationPrompt('test prompt', false);

      // Should have clear sections for evaluation
      expect(result).toMatch(/user.*request|original.*request/i);
      expect(result).toMatch(/evaluation|evaluate/i);
    });
  });
});
