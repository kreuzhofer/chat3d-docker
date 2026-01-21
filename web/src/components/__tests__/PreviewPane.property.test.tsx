/**
 * PreviewPane Property Tests
 *
 * Property-based tests for the PreviewPane component that validates
 * the preview pane shows the latest model during generation.
 *
 * Feature: intermediate-progress-display, Property 2: Preview Pane Shows Latest Model
 * **Validates: Requirements 1.1, 1.2**
 *
 * @see Requirements 1.1, 1.2
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import PreviewPane from '../PreviewPane';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate a valid angle for model images
 */
const angleArbitrary = fc.constantFrom('front', 'side', 'top', 'iso');

/**
 * Generate a base64-like content string for model images
 * Using alphanumeric strings to simulate base64 content
 */
const base64ContentArbitrary = fc.stringMatching(/^[a-zA-Z0-9+/]{20,100}$/);

/**
 * Generate a single model image with angle and content
 */
const modelImageArbitrary = fc.record({
  angle: angleArbitrary,
  content: base64ContentArbitrary,
});

/**
 * Generate an array of model images (1-4 images)
 */
const modelImagesArbitrary = fc.array(modelImageArbitrary, { minLength: 1, maxLength: 4 });

/**
 * Generate a sequence of model image updates to simulate intermediate_model events
 * Each update represents a new intermediate model being received
 */
const modelImageSequenceArbitrary = fc.array(modelImagesArbitrary, { minLength: 2, maxLength: 5 });

/**
 * Generate progress state for PreviewPane
 */
const progressStateArbitrary = fc
  .record({
    maxIterations: fc.integer({ min: 1, max: 10 }),
    phase: fc.constantFrom('validating' as const, 'rendering' as const, 'evaluating' as const),
    visualScore: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  })
  .chain((state) =>
    fc.record({
      currentIteration: fc.integer({ min: 1, max: state.maxIterations }),
      maxIterations: fc.constant(state.maxIterations),
      phase: fc.constant(state.phase),
      visualScore: fc.constant(state.visualScore),
    })
  );

// =============================================================================
// Property Tests
// =============================================================================

describe('PreviewPane property tests', () => {
  describe('Property 2: Preview Pane Shows Latest Model', () => {
    /**
     * Feature: intermediate-progress-display, Property 2: Preview Pane Shows Latest Model
     * **Validates: Requirements 1.1, 1.2**
     *
     * For any sequence of intermediate_model events, the preview pane SHALL display
     * only the most recent model, replacing any previously displayed model.
     */

    it('displays model image when modelImages is provided (Requirement 1.1)', () => {
      fc.assert(
        fc.property(modelImagesArbitrary, progressStateArbitrary, (modelImages, progress) => {
          cleanup();
          render(
            <PreviewPane
              modelImages={modelImages}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Model image should be displayed when modelImages is provided
          const modelImage = screen.getByTestId('model-image');
          expect(modelImage).toBeInTheDocument();

          // Image src should contain base64 data URI prefix
          expect(modelImage).toHaveAttribute('src');
          const src = modelImage.getAttribute('src');
          expect(src).toMatch(/^data:image\/png;base64,/);
        }),
        { numRuns: 5 }
      );
    });

    it('displays the most recent model when modelImages is updated (Requirement 1.2)', () => {
      fc.assert(
        fc.property(modelImageSequenceArbitrary, progressStateArbitrary, (imageSequence, progress) => {
          cleanup();

          // Start with the first set of images
          const { rerender } = render(
            <PreviewPane
              modelImages={imageSequence[0]}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Simulate receiving each subsequent intermediate_model event
          for (let i = 1; i < imageSequence.length; i++) {
            const newImages = imageSequence[i];

            rerender(
              <PreviewPane
                modelImages={newImages}
                isGenerating={true}
                currentIteration={progress.currentIteration}
                maxIterations={progress.maxIterations}
                phase={progress.phase}
                visualScore={progress.visualScore}
              />
            );

            // Verify the model image is displayed
            const modelImage = screen.getByTestId('model-image');
            expect(modelImage).toBeInTheDocument();

            // Get the expected image content (iso > front > first)
            const isoImage = newImages.find((img) => img.angle === 'iso');
            const frontImage = newImages.find((img) => img.angle === 'front');
            const expectedContent = isoImage?.content ?? frontImage?.content ?? newImages[0].content;

            // Verify the displayed image matches the latest model
            const src = modelImage.getAttribute('src');
            expect(src).toBe(`data:image/png;base64,${expectedContent}`);
          }
        }),
        { numRuns: 5 }
      );
    });

    it('replaces previous model with new model on each update (Requirement 1.2)', () => {
      fc.assert(
        fc.property(
          modelImagesArbitrary,
          modelImagesArbitrary,
          progressStateArbitrary,
          (firstImages, secondImages, progress) => {
            // Ensure the two image sets are different
            fc.pre(firstImages[0].content !== secondImages[0].content);

            cleanup();

            // Render with first set of images
            const { rerender } = render(
              <PreviewPane
                modelImages={firstImages}
                isGenerating={true}
                currentIteration={progress.currentIteration}
                maxIterations={progress.maxIterations}
                phase={progress.phase}
                visualScore={progress.visualScore}
              />
            );

            // Get the first displayed image content
            const firstModelImage = screen.getByTestId('model-image');
            const firstSrc = firstModelImage.getAttribute('src');

            // Update with second set of images
            rerender(
              <PreviewPane
                modelImages={secondImages}
                isGenerating={true}
                currentIteration={progress.currentIteration}
                maxIterations={progress.maxIterations}
                phase={progress.phase}
                visualScore={progress.visualScore}
              />
            );

            // Get the second displayed image content
            const secondModelImage = screen.getByTestId('model-image');
            const secondSrc = secondModelImage.getAttribute('src');

            // Get expected content for second images
            const isoImage = secondImages.find((img) => img.angle === 'iso');
            const frontImage = secondImages.find((img) => img.angle === 'front');
            const expectedSecondContent = isoImage?.content ?? frontImage?.content ?? secondImages[0].content;

            // The displayed image should now show the second (latest) model
            expect(secondSrc).toBe(`data:image/png;base64,${expectedSecondContent}`);

            // The image should have changed (unless by chance they have the same preferred angle content)
            // This verifies the replacement behavior
            const isoFirst = firstImages.find((img) => img.angle === 'iso');
            const frontFirst = firstImages.find((img) => img.angle === 'front');
            const expectedFirstContent = isoFirst?.content ?? frontFirst?.content ?? firstImages[0].content;

            if (expectedFirstContent !== expectedSecondContent) {
              expect(secondSrc).not.toBe(firstSrc);
            }
          }
        ),
        { numRuns: 5 }
      );
    });

    it('only displays one model image at a time (single preview)', () => {
      fc.assert(
        fc.property(modelImagesArbitrary, progressStateArbitrary, (modelImages, progress) => {
          cleanup();
          render(
            <PreviewPane
              modelImages={modelImages}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // There should be exactly one model image displayed
          const modelImageElements = screen.getAllByTestId('model-image');
          expect(modelImageElements).toHaveLength(1);
        }),
        { numRuns: 5 }
      );
    });

    it('prefers iso view, then front view, then first available (image selection)', () => {
      fc.assert(
        fc.property(modelImagesArbitrary, progressStateArbitrary, (modelImages, progress) => {
          cleanup();
          render(
            <PreviewPane
              modelImages={modelImages}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          const modelImage = screen.getByTestId('model-image');
          const src = modelImage.getAttribute('src');

          // Determine expected content based on priority: iso > front > first
          const isoImage = modelImages.find((img) => img.angle === 'iso');
          const frontImage = modelImages.find((img) => img.angle === 'front');
          const expectedContent = isoImage?.content ?? frontImage?.content ?? modelImages[0].content;

          expect(src).toBe(`data:image/png;base64,${expectedContent}`);
        }),
        { numRuns: 5 }
      );
    });

    it('retains previous model when new modelImages is undefined (Requirement 1.5 - related)', () => {
      fc.assert(
        fc.property(modelImagesArbitrary, progressStateArbitrary, (modelImages, progress) => {
          cleanup();

          // Render with initial images
          const { rerender } = render(
            <PreviewPane
              modelImages={modelImages}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Get the initial displayed image
          const initialImage = screen.getByTestId('model-image');
          const initialSrc = initialImage.getAttribute('src');

          // Simulate failed iteration by passing undefined
          rerender(
            <PreviewPane
              modelImages={undefined}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Previous model should still be displayed
          const retainedImage = screen.getByTestId('model-image');
          expect(retainedImage).toBeInTheDocument();
          expect(retainedImage.getAttribute('src')).toBe(initialSrc);
        }),
        { numRuns: 5 }
      );
    });

    it('retains previous model when new modelImages is empty array (Requirement 1.5 - related)', () => {
      fc.assert(
        fc.property(modelImagesArbitrary, progressStateArbitrary, (modelImages, progress) => {
          cleanup();

          // Render with initial images
          const { rerender } = render(
            <PreviewPane
              modelImages={modelImages}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Get the initial displayed image
          const initialImage = screen.getByTestId('model-image');
          const initialSrc = initialImage.getAttribute('src');

          // Simulate failed iteration by passing empty array
          rerender(
            <PreviewPane
              modelImages={[]}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Previous model should still be displayed
          const retainedImage = screen.getByTestId('model-image');
          expect(retainedImage).toBeInTheDocument();
          expect(retainedImage.getAttribute('src')).toBe(initialSrc);
        }),
        { numRuns: 5 }
      );
    });

    it('displays latest model after multiple sequential updates', () => {
      fc.assert(
        fc.property(modelImageSequenceArbitrary, progressStateArbitrary, (imageSequence, progress) => {
          cleanup();

          // Start with the first set of images
          const { rerender } = render(
            <PreviewPane
              modelImages={imageSequence[0]}
              isGenerating={true}
              currentIteration={progress.currentIteration}
              maxIterations={progress.maxIterations}
              phase={progress.phase}
              visualScore={progress.visualScore}
            />
          );

          // Apply all updates in sequence
          for (let i = 1; i < imageSequence.length; i++) {
            rerender(
              <PreviewPane
                modelImages={imageSequence[i]}
                isGenerating={true}
                currentIteration={progress.currentIteration}
                maxIterations={progress.maxIterations}
                phase={progress.phase}
                visualScore={progress.visualScore}
              />
            );
          }

          // After all updates, the final (latest) model should be displayed
          const finalImages = imageSequence[imageSequence.length - 1];
          const isoImage = finalImages.find((img) => img.angle === 'iso');
          const frontImage = finalImages.find((img) => img.angle === 'front');
          const expectedContent = isoImage?.content ?? frontImage?.content ?? finalImages[0].content;

          const modelImage = screen.getByTestId('model-image');
          expect(modelImage.getAttribute('src')).toBe(`data:image/png;base64,${expectedContent}`);
        }),
        { numRuns: 5 }
      );
    });
  });
});
