import { describe, it, expect, beforeEach } from 'vitest';
import { IterationTracker, AttemptInput } from '../iterationTracker';

describe('IterationTracker', () => {
  let tracker: IterationTracker;

  beforeEach(() => {
    tracker = new IterationTracker();
  });

  describe('recordAttempt', () => {
    it('increments attempt number correctly', () => {
      const attempt1: AttemptInput = {
        code: 'code1',
        validationResult: { success: true }
      };
      const attempt2: AttemptInput = {
        code: 'code2',
        validationResult: { success: true }
      };

      tracker.recordAttempt(attempt1);
      tracker.recordAttempt(attempt2);

      const attempts = tracker.getAttempts();
      expect(attempts[0].attemptNumber).toBe(1);
      expect(attempts[1].attemptNumber).toBe(2);
    });

    it('adds timestamp to each attempt', () => {
      const attempt: AttemptInput = {
        code: 'code',
        validationResult: { success: true }
      };

      const before = new Date();
      tracker.recordAttempt(attempt);
      const after = new Date();

      const recorded = tracker.getAttempts()[0];
      expect(recorded.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(recorded.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
    });
  });

  describe('getAttemptCount', () => {
    it('returns 0 for new tracker', () => {
      expect(tracker.getAttemptCount()).toBe(0);
    });

    it('returns correct count after recording attempts', () => {
      tracker.recordAttempt({ code: 'a', validationResult: { success: true } });
      tracker.recordAttempt({ code: 'b', validationResult: { success: false } });
      tracker.recordAttempt({ code: 'c', validationResult: { success: true } });

      expect(tracker.getAttemptCount()).toBe(3);
    });
  });

  describe('shouldContinue', () => {
    it('returns true for new tracker', () => {
      expect(tracker.shouldContinue()).toBe(true);
    });

    it('returns false when max iterations (10) reached', () => {
      for (let i = 0; i < 10; i++) {
        tracker.recordAttempt({
          code: `code${i}`,
          validationResult: { success: false }
        });
      }

      expect(tracker.shouldContinue()).toBe(false);
    });

    it('returns false when score >= 8 and looksCorrect is true', () => {
      tracker.recordAttempt({
        code: 'good code',
        validationResult: { success: true },
        visualResult: {
          score: 8,
          issues: [],
          suggestions: [],
          looksCorrect: true
        }
      });

      expect(tracker.shouldContinue()).toBe(false);
    });

    it('returns true when score >= 8 but looksCorrect is false', () => {
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: {
          score: 8,
          issues: ['some issue'],
          suggestions: [],
          looksCorrect: false
        }
      });

      expect(tracker.shouldContinue()).toBe(true);
    });

    it('returns true when score < 8 even if looksCorrect is true', () => {
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: {
          score: 7,
          issues: [],
          suggestions: [],
          looksCorrect: true
        }
      });

      expect(tracker.shouldContinue()).toBe(true);
    });
  });

  describe('getBestAttempt', () => {
    it('returns null when no attempts recorded', () => {
      expect(tracker.getBestAttempt()).toBeNull();
    });

    it('returns null when all attempts failed validation', () => {
      tracker.recordAttempt({
        code: 'bad1',
        validationResult: { success: false, error: 'error1' }
      });
      tracker.recordAttempt({
        code: 'bad2',
        validationResult: { success: false, error: 'error2' }
      });

      expect(tracker.getBestAttempt()).toBeNull();
    });

    it('returns null when validated but no visual result', () => {
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true }
      });

      expect(tracker.getBestAttempt()).toBeNull();
    });

    it('returns highest scored validated attempt', () => {
      tracker.recordAttempt({
        code: 'low',
        validationResult: { success: true },
        visualResult: { score: 5, issues: [], suggestions: [], looksCorrect: false }
      });
      tracker.recordAttempt({
        code: 'high',
        validationResult: { success: true },
        visualResult: { score: 9, issues: [], suggestions: [], looksCorrect: true }
      });
      tracker.recordAttempt({
        code: 'medium',
        validationResult: { success: true },
        visualResult: { score: 7, issues: [], suggestions: [], looksCorrect: true }
      });

      const best = tracker.getBestAttempt();
      expect(best?.code).toBe('high');
      expect(best?.visualResult?.score).toBe(9);
    });

    it('ignores failed validation attempts even with high scores', () => {
      tracker.recordAttempt({
        code: 'failed',
        validationResult: { success: false },
        visualResult: { score: 10, issues: [], suggestions: [], looksCorrect: true }
      });
      tracker.recordAttempt({
        code: 'passed',
        validationResult: { success: true },
        visualResult: { score: 6, issues: [], suggestions: [], looksCorrect: false }
      });

      const best = tracker.getBestAttempt();
      expect(best?.code).toBe('passed');
    });
  });

  describe('getStopReason', () => {
    it('returns in_progress for new tracker', () => {
      expect(tracker.getStopReason()).toBe('in_progress');
    });

    it('returns quality_achieved when score >= 8 and looksCorrect', () => {
      tracker.recordAttempt({
        code: 'good',
        validationResult: { success: true },
        visualResult: { score: 9, issues: [], suggestions: [], looksCorrect: true }
      });

      expect(tracker.getStopReason()).toBe('quality_achieved');
    });

    it('returns max_iterations when 10 attempts made without quality', () => {
      for (let i = 0; i < 10; i++) {
        tracker.recordAttempt({
          code: `code${i}`,
          validationResult: { success: true },
          visualResult: { score: 5, issues: [], suggestions: [], looksCorrect: false }
        });
      }

      expect(tracker.getStopReason()).toBe('max_iterations');
    });

    it('returns in_progress when under 10 attempts and no quality achieved', () => {
      for (let i = 0; i < 5; i++) {
        tracker.recordAttempt({
          code: `code${i}`,
          validationResult: { success: true },
          visualResult: { score: 6, issues: [], suggestions: [], looksCorrect: false }
        });
      }

      expect(tracker.getStopReason()).toBe('in_progress');
    });
  });

  describe('getState', () => {
    it('returns complete state object', () => {
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: { score: 7, issues: [], suggestions: [], looksCorrect: true }
      });

      const state = tracker.getState();

      expect(state.attempts).toHaveLength(1);
      expect(state.bestAttempt).not.toBeNull();
      expect(state.shouldStop).toBe(false);
      expect(state.stopReason).toBe('in_progress');
    });

    it('returns shouldStop true when quality achieved', () => {
      tracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: { score: 8, issues: [], suggestions: [], looksCorrect: true }
      });

      const state = tracker.getState();
      expect(state.shouldStop).toBe(true);
      expect(state.stopReason).toBe('quality_achieved');
    });
  });

  describe('custom thresholds', () => {
    it('respects custom maxIterations', () => {
      const customTracker = new IterationTracker(5, 8);

      for (let i = 0; i < 5; i++) {
        customTracker.recordAttempt({
          code: `code${i}`,
          validationResult: { success: false }
        });
      }

      expect(customTracker.shouldContinue()).toBe(false);
      expect(customTracker.getStopReason()).toBe('max_iterations');
    });

    it('respects custom qualityThreshold', () => {
      const customTracker = new IterationTracker(10, 6);

      customTracker.recordAttempt({
        code: 'code',
        validationResult: { success: true },
        visualResult: { score: 6, issues: [], suggestions: [], looksCorrect: true }
      });

      expect(customTracker.shouldContinue()).toBe(false);
      expect(customTracker.getStopReason()).toBe('quality_achieved');
    });
  });
});
