import { describe, it, expect } from 'vitest';
import { parseEvaluationResponse } from '../visualEval';

describe('parseEvaluationResponse', () => {
  describe('valid JSON parsing', () => {
    it('parses valid JSON response with all fields', () => {
      const content = JSON.stringify({
        score: 8,
        issues: ['Handle is too thin', 'Missing ventilation holes'],
        suggestions: ['Increase handle_thickness to 8mm', 'Add fillet to edges']
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(8);
      expect(result.issues).toEqual(['Handle is too thin', 'Missing ventilation holes']);
      expect(result.suggestions).toEqual(['Increase handle_thickness to 8mm', 'Add fillet to edges']);
      expect(result.looksCorrect).toBe(true);
    });

    it('parses valid JSON with empty arrays', () => {
      const content = JSON.stringify({
        score: 9,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(9);
      expect(result.issues).toEqual([]);
      expect(result.suggestions).toEqual([]);
      expect(result.looksCorrect).toBe(true);
    });

    it('handles missing issues array by defaulting to empty', () => {
      const content = JSON.stringify({
        score: 7,
        suggestions: ['Add more detail']
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(7);
      expect(result.issues).toEqual([]);
      expect(result.suggestions).toEqual(['Add more detail']);
    });

    it('handles missing suggestions array by defaulting to empty', () => {
      const content = JSON.stringify({
        score: 6,
        issues: ['Shape is wrong']
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(6);
      expect(result.issues).toEqual(['Shape is wrong']);
      expect(result.suggestions).toEqual([]);
    });
  });

  describe('markdown code block extraction', () => {
    it('extracts JSON from ```json code block', () => {
      const content = `Here is my evaluation:
\`\`\`json
{
  "score": 7,
  "issues": ["Minor proportion issue"],
  "suggestions": ["Adjust width parameter"]
}
\`\`\`
That's my assessment.`;

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(7);
      expect(result.issues).toEqual(['Minor proportion issue']);
      expect(result.suggestions).toEqual(['Adjust width parameter']);
      expect(result.looksCorrect).toBe(true);
    });

    it('extracts JSON from ``` code block without language specifier', () => {
      const content = `\`\`\`
{
  "score": 5,
  "issues": ["Major shape issue"],
  "suggestions": ["Redesign base"]
}
\`\`\``;

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(5);
      expect(result.issues).toEqual(['Major shape issue']);
      expect(result.suggestions).toEqual(['Redesign base']);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('text extraction fallback', () => {
    it('extracts score from malformed text', () => {
      const content = `The model looks okay. score: 6
issues: ["Handle too short"]
suggestions: ["Extend handle length"]`;

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(6);
      expect(result.looksCorrect).toBe(false);
    });

    it('extracts score with different formats', () => {
      const content = `"score": 8, some other text`;

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(8);
      expect(result.looksCorrect).toBe(true);
    });
  });

  describe('error handling', () => {
    it('returns error result for empty string', () => {
      const result = parseEvaluationResponse('');

      expect(result.score).toBe(1);
      expect(result.issues).toContain('Evaluation failed: Empty response');
      expect(result.suggestions).toEqual([]);
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result for completely unparseable content', () => {
      const content = 'This is just random text with no structure at all.';

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(1);
      expect(result.issues).toContain('Failed to parse evaluation response');
      expect(result.suggestions).toEqual([]);
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result for null-like input', () => {
      const result = parseEvaluationResponse(null as unknown as string);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });

    it('returns error result for undefined input', () => {
      const result = parseEvaluationResponse(undefined as unknown as string);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('score clamping', () => {
    it('clamps score below 1 to 1', () => {
      const content = JSON.stringify({
        score: 0,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });

    it('clamps negative score to 1', () => {
      const content = JSON.stringify({
        score: -5,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });

    it('clamps score above 10 to 10', () => {
      const content = JSON.stringify({
        score: 15,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(10);
      expect(result.looksCorrect).toBe(true);
    });

    it('clamps very high score to 10', () => {
      const content = JSON.stringify({
        score: 100,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(10);
      expect(result.looksCorrect).toBe(true);
    });

    it('rounds decimal scores', () => {
      const content = JSON.stringify({
        score: 7.6,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(8);
      expect(result.looksCorrect).toBe(true);
    });

    it('handles NaN score by defaulting to 1', () => {
      const content = JSON.stringify({
        score: 'not a number',
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('looksCorrect derivation', () => {
    it('sets looksCorrect to true when score is 7', () => {
      const content = JSON.stringify({
        score: 7,
        issues: ['Minor issue'],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(7);
      expect(result.looksCorrect).toBe(true);
    });

    it('sets looksCorrect to true when score is 8', () => {
      const content = JSON.stringify({
        score: 8,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(8);
      expect(result.looksCorrect).toBe(true);
    });

    it('sets looksCorrect to true when score is 10', () => {
      const content = JSON.stringify({
        score: 10,
        issues: [],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(10);
      expect(result.looksCorrect).toBe(true);
    });

    it('sets looksCorrect to false when score is 6', () => {
      const content = JSON.stringify({
        score: 6,
        issues: ['Some issues'],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(6);
      expect(result.looksCorrect).toBe(false);
    });

    it('sets looksCorrect to false when score is 1', () => {
      const content = JSON.stringify({
        score: 1,
        issues: ['Major issues'],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.score).toBe(1);
      expect(result.looksCorrect).toBe(false);
    });
  });

  describe('array filtering', () => {
    it('filters out non-string items from issues array', () => {
      const content = JSON.stringify({
        score: 5,
        issues: ['Valid issue', 123, null, 'Another issue', { obj: true }],
        suggestions: []
      });

      const result = parseEvaluationResponse(content);

      expect(result.issues).toEqual(['Valid issue', 'Another issue']);
    });

    it('filters out non-string items from suggestions array', () => {
      const content = JSON.stringify({
        score: 5,
        issues: [],
        suggestions: ['Valid suggestion', 456, undefined, 'Another suggestion']
      });

      const result = parseEvaluationResponse(content);

      expect(result.suggestions).toEqual(['Valid suggestion', 'Another suggestion']);
    });
  });
});
