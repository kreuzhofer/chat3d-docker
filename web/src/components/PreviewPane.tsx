/**
 * PreviewPane Component
 *
 * Wrapper component that combines ModelViewer with ProgressIndicator overlay.
 * Displays intermediate models during generation and shows progress status.
 *
 * Requirements:
 * - 1.1: Update preview pane with rendered model when iteration produces Renderable_Code
 * - 1.2: Replace previous preview with new model when new Intermediate_Model is available
 * - 1.4: Display iteration number and validation status when preview is updated
 * - 1.5: Retain previous Intermediate_Model if an iteration fails validation
 */

import { useState, useEffect, useRef } from 'react';
import ProgressIndicator from './ProgressIndicator';

// =============================================================================
// Props Interface
// =============================================================================

export interface PreviewPaneProps {
  /** Array of model images with angle and base64 content */
  modelImages?: { angle: string; content: string }[];
  /** Whether generation is currently in progress */
  isGenerating: boolean;
  /** Current iteration number (1-indexed) */
  currentIteration?: number;
  /** Maximum number of iterations */
  maxIterations?: number;
  /** Current phase of generation */
  phase?: 'validating' | 'rendering' | 'evaluating';
  /** Visual evaluation score (1-10) */
  visualScore?: number;
}

// =============================================================================
// PreviewPane Component
// =============================================================================

/**
 * PreviewPane provides a combined view of the 3D model and generation progress.
 *
 * Features:
 * - Displays model images when available (Requirement 1.1)
 * - Updates display when new intermediate model is received (Requirement 1.2)
 * - Shows ProgressIndicator overlay during generation (Requirement 1.4)
 * - Retains previous model when new images are not provided (Requirement 1.5)
 */
export default function PreviewPane({
  modelImages,
  isGenerating,
  currentIteration = 1,
  maxIterations = 10,
  phase = 'validating',
  visualScore,
}: PreviewPaneProps): JSX.Element {
  // Track the last valid model images to retain on failed iterations (Requirement 1.5)
  const [displayedImages, setDisplayedImages] = useState<
    { angle: string; content: string }[] | undefined
  >(undefined);

  // Track the previous model images to detect changes
  const previousImagesRef = useRef<{ angle: string; content: string }[] | undefined>(undefined);

  // Update displayed images when new valid images are received (Requirement 1.2)
  useEffect(() => {
    if (modelImages && modelImages.length > 0) {
      // Only update if we have new valid images (Requirement 1.1)
      setDisplayedImages(modelImages);
      previousImagesRef.current = modelImages;
    }
    // If modelImages is undefined or empty, retain the previous model (Requirement 1.5)
  }, [modelImages]);

  // Get the first image content for display (typically the 'front' or 'iso' view)
  const getDisplayImage = (): string | null => {
    if (!displayedImages || displayedImages.length === 0) {
      return null;
    }

    // Prefer 'iso' view, then 'front', then first available
    const isoImage = displayedImages.find((img) => img.angle === 'iso');
    if (isoImage) return isoImage.content;

    const frontImage = displayedImages.find((img) => img.angle === 'front');
    if (frontImage) return frontImage.content;

    return displayedImages[0].content;
  };

  const displayImage = getDisplayImage();

  return (
    <div
      className="relative w-full h-full bg-gray-100 rounded-lg overflow-hidden"
      data-testid="preview-pane"
    >
      {/* Model display area */}
      <div className="w-full h-full" data-testid="model-display-area">
        {displayImage ? (
          // Display the rendered model image
          <div className="w-full h-full flex items-center justify-center p-4">
            <img
              src={`data:image/png;base64,${displayImage}`}
              alt="3D Model Preview"
              className="max-w-full max-h-full object-contain rounded shadow-lg"
              data-testid="model-image"
            />
          </div>
        ) : (
          // Placeholder when no model is available
          <div
            className="w-full h-full flex items-center justify-center"
            data-testid="model-placeholder"
          >
            <div className="text-center text-gray-400">
              <svg
                className="mx-auto h-16 w-16 mb-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9"
                />
              </svg>
              <p className="text-sm">Generate a model to see the preview</p>
            </div>
          </div>
        )}
      </div>

      {/* Progress indicator overlay (Requirement 1.4) */}
      <ProgressIndicator
        currentIteration={currentIteration}
        maxIterations={maxIterations}
        phase={phase}
        visualScore={visualScore}
        visible={isGenerating}
      />

      {/* Iteration info badge when not generating but has model */}
      {!isGenerating && displayedImages && displayedImages.length > 0 && (
        <div
          className="absolute bottom-4 left-4 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-2 shadow-md"
          data-testid="iteration-badge"
        >
          <span className="text-sm text-gray-600">
            Iteration {currentIteration}/{maxIterations}
            {visualScore !== undefined && (
              <span className="ml-2 text-blue-600 font-medium">Score: {visualScore}/10</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
