import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IterationTracker, StopReason } from '../iterationTracker';

/**
 * Tests for generateWithAgent iteration support
 * 
 * Since the agent module creates the Agent instance at module load time,
 * we test the helper functions and iteration tracking logic separately.
 */

describe('generateWithAgent iteration support', () => {
  describe('GenerateResult structure', () => {
    it('IterationTracker provides all required fields for GenerateResult', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'test code',
        validationResult: { success: true },
        visualResult: {
          score: 8,
          issues: [],
          suggestions: [],
          looksCorrect: true
        }
      });
      
      const state = tracker.getState();
      
      // Verify all fields needed for GenerateResult are available
      expect(state.attempts).toBeDefined();
      expect(Array.isArray(state.attempts)).toBe(true);
      expect(state.stopReason).toBeDefined();
      expect(state.bestAttempt).toBeDefined();
      expect(state.shouldStop).toBeDefined();
    });

    it('iteration history includes attempt details', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'test code',
        validationResult: { success: true },
        visualResult: {
          score: 7,
          issues: ['minor issue'],
          suggestions: ['try this'],
          looksCorrect: true
        }
      });
      
      const attempts = tracker.getAttempts();
      expect(attempts.length).toBe(1);
      
      const attempt = attempts[0];
      expect(attempt).toHaveProperty('attemptNumber');
      expect(attempt).toHaveProperty('timestamp');
      expect(attempt).toHaveProperty('code');
      expect(attempt).toHaveProperty('validationResult');
      expect(attempt).toHaveProperty('visualResult');
      
      expect(attempt.attemptNumber).toBe(1);
      expect(attempt.code).toBe('test code');
      expect(attempt.validationResult.success).toBe(true);
      expect(attempt.visualResult?.score).toBe(7);
    });
  });

  describe('stopReason', () => {
    it('returns quality_achieved when score >= 8 and looksCorrect', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'good code',
        validationResult: { success: true },
        visualResult: {
          score: 9,
          issues: [],
          suggestions: [],
          looksCorrect: true
        }
      });
      
      expect(tracker.getStopReason()).toBe('quality_achieved');
    });

    it('returns max_iterations when limit reached', () => {
      const tracker = new IterationTracker(3, 8); // max 3 iterations
      
      for (let i = 0; i < 3; i++) {
        tracker.recordAttempt({
          code: `code ${i}`,
          validationResult: { success: true },
          visualResult: {
            score: 5,
            issues: [],
            suggestions: [],
            looksCorrect: false
          }
        });
      }
      
      expect(tracker.getStopReason()).toBe('max_iterations');
    });

    it('returns in_progress when still iterating', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: {
          score: 6,
          issues: ['needs work'],
          suggestions: [],
          looksCorrect: false
        }
      });
      
      expect(tracker.getStopReason()).toBe('in_progress');
    });
  });

  describe('visual score tracking', () => {
    it('tracks visual score from attempts', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: {
          score: 8,
          issues: [],
          suggestions: [],
          looksCorrect: true
        }
      });
      
      const best = tracker.getBestAttempt();
      expect(best?.visualResult?.score).toBe(8);
    });

    it('returns null for best attempt when no visual evaluation', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: false, error: 'syntax error' }
      });
      
      const best = tracker.getBestAttempt();
      expect(best).toBeNull();
    });
  });

  describe('error handling', () => {
    it('tracks failed validation attempts', () => {
      const tracker = new IterationTracker();
      
      tracker.recordAttempt({
        code: 'bad code',
        validationResult: { success: false, error: 'syntax error' }
      });
      
      const state = tracker.getState();
      expect(state.attempts.length).toBe(1);
      expect(state.attempts[0].validationResult.success).toBe(false);
      expect(state.attempts[0].validationResult.error).toBe('syntax error');
    });

    it('returns empty iteration history when no attempts made', () => {
      const tracker = new IterationTracker();
      const state = tracker.getState();
      
      expect(state.attempts).toEqual([]);
      expect(state.bestAttempt).toBeNull();
    });
  });

  describe('code extraction helper', () => {
    // Test the extractCode function logic
    function extractCode(content: string): string {
      const codeBlockMatch = content.match(/```python\n([\s\S]*?)```/);
      if (codeBlockMatch) {
        return codeBlockMatch[1].trim();
      }
      return content.trim();
    }

    it('extracts code from python code blocks', () => {
      const content = `Here's the code:
\`\`\`python
with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part
\`\`\`
Done!`;

      const code = extractCode(content);
      expect(code).toBe(`with BuildPart() as part:
    Box(50, 30, 20)
root_part = part.part`);
    });

    it('returns trimmed content when no code block', () => {
      const content = '  some text  ';
      expect(extractCode(content)).toBe('some text');
    });
  });

  describe('validation result extraction helper', () => {
    function extractValidationResult(text: string): { success: boolean; error?: string } {
      const hasError = text.toLowerCase().includes('validation failed') || 
                       text.toLowerCase().includes('could not fix');
      return {
        success: !hasError,
        error: hasError ? 'Code validation failed' : undefined
      };
    }

    it('detects validation failure', () => {
      const result = extractValidationResult('Validation failed: syntax error');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('detects successful validation', () => {
      const result = extractValidationResult('Code validated successfully');
      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  describe('visual result extraction helper', () => {
    function extractVisualResult(text: string) {
      const scoreMatch = text.match(/score[:\s]*(\d+)/i);
      if (!scoreMatch) {
        return undefined;
      }

      const score = parseInt(scoreMatch[1], 10);
      const looksCorrect = score >= 7;

      return { score, issues: [], suggestions: [], looksCorrect };
    }

    it('extracts score from text', () => {
      const result = extractVisualResult('Visual evaluation score: 8');
      expect(result?.score).toBe(8);
      expect(result?.looksCorrect).toBe(true);
    });

    it('returns undefined when no score found', () => {
      const result = extractVisualResult('No score here');
      expect(result).toBeUndefined();
    });

    it('sets looksCorrect based on score threshold', () => {
      expect(extractVisualResult('score: 6')?.looksCorrect).toBe(false);
      expect(extractVisualResult('score: 7')?.looksCorrect).toBe(true);
      expect(extractVisualResult('score: 8')?.looksCorrect).toBe(true);
    });
  });
});
