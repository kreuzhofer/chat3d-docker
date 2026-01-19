/**
 * Iteration Tracker
 *
 * Tracks iteration state for the agent's visual feedback loop.
 * Enforces limits and determines when to stop iterating.
 */

/**
 * Result of a visual evaluation
 */
export interface VisualResult {
  score: number;
  issues: string[];
  suggestions: string[];
  looksCorrect: boolean;
  images?: string[];
}

/**
 * A single iteration attempt
 */
export interface IterationAttempt {
  attemptNumber: number;
  timestamp: Date;
  code: string;
  validationResult: {
    success: boolean;
    error?: string;
  };
  visualResult?: VisualResult;
}

/**
 * Why generation stopped
 */
export type StopReason = 'quality_achieved' | 'max_iterations' | 'validation_failed' | 'in_progress';

/**
 * Current state of iteration tracking
 */
export interface IterationState {
  attempts: IterationAttempt[];
  bestAttempt: IterationAttempt | null;
  shouldStop: boolean;
  stopReason: StopReason;
}

/**
 * Input for recording an attempt (without auto-generated fields)
 */
export type AttemptInput = Omit<IterationAttempt, 'attemptNumber' | 'timestamp'>;

/**
 * Tracks iteration state and determines when to stop.
 * Counts both validation attempts and visual evaluation iterations toward the total.
 */
export class IterationTracker {
  private readonly maxIterations: number;
  private readonly qualityThreshold: number;
  private attempts: IterationAttempt[] = [];

  constructor(maxIterations: number = 10, qualityThreshold: number = 8) {
    this.maxIterations = maxIterations;
    this.qualityThreshold = qualityThreshold;
  }

  /**
   * Records an attempt with auto-incrementing number and timestamp.
   */
  recordAttempt(attempt: AttemptInput): void {
    const iterationAttempt: IterationAttempt = {
      ...attempt,
      attemptNumber: this.attempts.length + 1,
      timestamp: new Date()
    };
    this.attempts.push(iterationAttempt);
  }

  /**
   * Returns the current iteration state.
   */
  getState(): IterationState {
    return {
      attempts: [...this.attempts],
      bestAttempt: this.getBestAttempt(),
      shouldStop: !this.shouldContinue(),
      stopReason: this.getStopReason()
    };
  }

  /**
   * Returns the highest-scored validated attempt, or null if none passed validation.
   */
  getBestAttempt(): IterationAttempt | null {
    const validatedAttempts = this.attempts.filter(
      a => a.validationResult.success && a.visualResult
    );

    if (validatedAttempts.length === 0) {
      return null;
    }

    return validatedAttempts.reduce((best, current) => {
      const bestScore = best.visualResult?.score ?? 0;
      const currentScore = current.visualResult?.score ?? 0;
      return currentScore > bestScore ? current : best;
    });
  }

  /**
   * Returns true if iteration should continue.
   * Returns false if:
   * - Total iteration count reaches maxIterations (10)
   * - An attempt has score >= qualityThreshold (8) and looksCorrect is true
   */
  shouldContinue(): boolean {
    // Stop if max iterations reached
    if (this.attempts.length >= this.maxIterations) {
      return false;
    }

    // Stop if quality threshold met
    const qualityMet = this.attempts.some(
      a => a.visualResult &&
           a.visualResult.score >= this.qualityThreshold &&
           a.visualResult.looksCorrect
    );

    return !qualityMet;
  }

  /**
   * Returns the reason for stopping (or 'in_progress' if still iterating).
   */
  getStopReason(): StopReason {
    // Check if quality achieved
    const qualityMet = this.attempts.some(
      a => a.visualResult &&
           a.visualResult.score >= this.qualityThreshold &&
           a.visualResult.looksCorrect
    );

    if (qualityMet) {
      return 'quality_achieved';
    }

    // Check if max iterations reached
    if (this.attempts.length >= this.maxIterations) {
      return 'max_iterations';
    }

    return 'in_progress';
  }

  /**
   * Returns the total number of attempts.
   */
  getAttemptCount(): number {
    return this.attempts.length;
  }

  /**
   * Returns all attempts.
   */
  getAttempts(): IterationAttempt[] {
    return [...this.attempts];
  }
}
