/**
 * ProgressIndicator Component
 *
 * Displays generation progress as an overlay on the preview pane.
 * Shows current iteration, phase, and visual score when available.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

// =============================================================================
// Props Interface
// =============================================================================

export interface ProgressIndicatorProps {
  currentIteration: number;
  maxIterations: number;
  phase: 'validating' | 'rendering' | 'evaluating';
  visualScore?: number;
  visible: boolean;
}

// =============================================================================
// Constants
// =============================================================================

const PHASE_LABELS: Record<ProgressIndicatorProps['phase'], string> = {
  validating: 'Validating',
  rendering: 'Rendering',
  evaluating: 'Evaluating',
};

const PHASE_COLORS: Record<ProgressIndicatorProps['phase'], string> = {
  validating: 'bg-yellow-500',
  rendering: 'bg-blue-500',
  evaluating: 'bg-purple-500',
};

// =============================================================================
// ProgressIndicator Component
// =============================================================================

/**
 * ProgressIndicator provides visual feedback during model generation.
 *
 * Features:
 * - Shows current iteration out of maximum iterations (Requirement 5.2)
 * - Displays current phase with color-coded indicator (Requirement 5.4)
 * - Shows visual score when available (Requirement 5.3)
 * - Supports visibility toggle for show/hide (Requirement 5.5)
 * - Renders as an overlay for the preview pane (Requirement 5.1)
 */
export default function ProgressIndicator({
  currentIteration,
  maxIterations,
  phase,
  visualScore,
  visible,
}: ProgressIndicatorProps): JSX.Element | null {
  // Don't render if not visible (Requirement 5.5)
  if (!visible) {
    return null;
  }

  const progressPercent = (currentIteration / maxIterations) * 100;
  const phaseLabel = PHASE_LABELS[phase];
  const phaseColor = PHASE_COLORS[phase];

  return (
    <div
      className="absolute top-4 left-4 right-4 z-10"
      role="status"
      aria-live="polite"
      aria-label="Generation progress"
      data-testid="progress-indicator"
    >
      <div className="bg-white/95 backdrop-blur-sm rounded-lg shadow-lg border border-gray-200 p-4">
        {/* Header with iteration count and phase */}
        <div className="flex items-center justify-between mb-3">
          {/* Iteration counter (Requirement 5.2) */}
          <div className="flex items-center gap-2">
            <span
              className="text-sm font-medium text-gray-700"
              data-testid="iteration-display"
            >
              Iteration {currentIteration}/{maxIterations}
            </span>
          </div>

          {/* Phase indicator (Requirement 5.4) */}
          <div className="flex items-center gap-2" data-testid="phase-indicator">
            <span
              className={`w-2 h-2 rounded-full ${phaseColor} animate-pulse`}
              aria-hidden="true"
            />
            <span className="text-sm text-gray-600">{phaseLabel}</span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="w-full bg-gray-200 rounded-full h-2 mb-3">
          <div
            className="bg-blue-600 h-2 rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
            role="progressbar"
            aria-valuenow={currentIteration}
            aria-valuemin={1}
            aria-valuemax={maxIterations}
            data-testid="progress-bar"
          />
        </div>

        {/* Visual score display (Requirement 5.3) */}
        {visualScore !== undefined && (
          <div
            className="flex items-center justify-between"
            data-testid="visual-score-display"
          >
            <span className="text-xs text-gray-500">Visual Score</span>
            <div className="flex items-center gap-1">
              <span className="text-sm font-semibold text-blue-600">
                {visualScore}
              </span>
              <span className="text-xs text-gray-400">/10</span>
            </div>
          </div>
        )}

        {/* Loading animation */}
        <div className="flex items-center justify-center mt-2">
          <div className="flex gap-1">
            <span
              className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"
              style={{ animationDelay: '0ms' }}
            />
            <span
              className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"
              style={{ animationDelay: '150ms' }}
            />
            <span
              className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"
              style={{ animationDelay: '300ms' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
