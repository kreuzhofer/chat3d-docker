/**
 * Iteration Tracker
 *
 * Tracks iteration state for the agent's visual feedback loop.
 * Enforces limits and determines when to stop iterating.
 * Also tracks model evolution across conversation turns.
 *
 * @see Requirements 1.5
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
 * Represents a single iteration in the model's evolution
 * Tracks code, prompt, changes, and timestamp for each iteration
 *
 * @see Requirements 1.5
 */
export interface ModelIteration {
  iterationNumber: number;
  code: string;
  prompt: string;
  visualScore?: number;
  changes?: string[];      // What changed from previous iteration
  timestamp: Date;
}

/**
 * Full conversation context including model evolution history
 *
 * @see Requirements 1.5
 */
export interface ConversationContext {
  conversationId: string;
  currentCode?: string;
  currentImages?: string[];
  modelEvolution: ModelIteration[];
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
 * Also tracks model evolution across conversation turns.
 *
 * @see Requirements 1.5
 */
export class IterationTracker {
  private readonly maxIterations: number;
  private readonly qualityThreshold: number;
  private attempts: IterationAttempt[] = [];
  private modelEvolution: ModelIteration[] = [];
  private conversationId: string;

  constructor(maxIterations: number = 10, qualityThreshold: number = 8, conversationId?: string) {
    this.maxIterations = maxIterations;
    this.qualityThreshold = qualityThreshold;
    this.conversationId = conversationId || this.generateConversationId();
  }

  /**
   * Generates a unique conversation ID
   */
  private generateConversationId(): string {
    return `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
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

  /**
   * Adds a new iteration to the model evolution history.
   * Each iteration represents a complete model generation with its prompt and code.
   *
   * @param code - The generated code for this iteration
   * @param prompt - The user prompt that triggered this iteration
   * @param changes - Optional list of changes from the previous iteration
   * @param visualScore - Optional visual evaluation score
   *
   * @see Requirements 1.5 - Track model evolution across iterations
   */
  addIteration(
    code: string,
    prompt: string,
    changes?: string[],
    visualScore?: number
  ): ModelIteration {
    const iteration: ModelIteration = {
      iterationNumber: this.modelEvolution.length + 1,
      code,
      prompt,
      changes,
      visualScore,
      timestamp: new Date()
    };
    this.modelEvolution.push(iteration);
    return iteration;
  }

  /**
   * Returns the complete model evolution history.
   *
   * @see Requirements 1.5 - Query evolution history
   */
  getEvolutionHistory(): ModelIteration[] {
    return [...this.modelEvolution];
  }

  /**
   * Returns the number of iterations in the evolution history.
   *
   * @see Requirements 1.5 - Track N iterations
   */
  getEvolutionCount(): number {
    return this.modelEvolution.length;
  }

  /**
   * Returns the most recent iteration, or undefined if none exist.
   */
  getLatestIteration(): ModelIteration | undefined {
    return this.modelEvolution.length > 0
      ? this.modelEvolution[this.modelEvolution.length - 1]
      : undefined;
  }

  /**
   * Returns the full conversation context including evolution history.
   *
   * @see Requirements 1.5
   */
  getConversationContext(): ConversationContext {
    const latestIteration = this.getLatestIteration();
    const bestAttempt = this.getBestAttempt();

    return {
      conversationId: this.conversationId,
      currentCode: latestIteration?.code,
      currentImages: bestAttempt?.visualResult?.images,
      modelEvolution: this.getEvolutionHistory()
    };
  }

  /**
   * Returns the conversation ID.
   */
  getConversationId(): string {
    return this.conversationId;
  }

  /**
   * Resets the tracker for a new generation cycle while preserving evolution history.
   * Use this when starting a new refinement iteration.
   */
  resetForNewCycle(): void {
    this.attempts = [];
  }
}
