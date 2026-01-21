/**
 * useImageUpload Property Tests
 *
 * Property-based tests for the file validation functionality in the useImageUpload hook.
 * Tests that valid MIME types are accepted and invalid MIME types are rejected.
 *
 * Feature: image-upload, Property 1: Valid File Type Acceptance
 * Feature: image-upload, Property 2: Invalid File Type Rejection (Frontend)
 * **Validates: Requirements 1.2, 1.4, 1.5**
 *
 * @see Requirements 1.2, 1.4, 1.5
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validateFile } from '../useImageUpload';

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate valid MIME types (PNG, JPG, WebP)
 * These are the only supported image types per Requirements 1.2, 1.4
 */
const validMimeTypeArbitrary = fc.constantFrom(
  'image/png',
  'image/jpeg',
  'image/webp'
);

/**
 * Generate invalid MIME types
 * These should be rejected per Requirement 1.5
 */
const invalidMimeTypeArbitrary = fc.constantFrom(
  'image/gif',
  'image/bmp',
  'image/svg+xml',
  'application/pdf',
  'text/plain',
  'video/mp4'
);

/**
 * Generate a valid file size (under 10MB limit)
 */
const validFileSizeArbitrary = fc.integer({ min: 100, max: 5 * 1024 * 1024 }); // 100 bytes to 5MB

/**
 * Generate a random filename
 */
const filenameArbitrary = fc.string({ minLength: 1, maxLength: 50 })
  .filter(s => s.trim().length > 0)
  .map(s => `${s.replace(/[^a-zA-Z0-9]/g, '_')}.png`);

/**
 * Create a mock File object with the specified MIME type and size
 * @param mimeType - The MIME type for the file
 * @param size - The file size in bytes
 * @param filename - The filename
 * @returns A mock File object
 */
function createMockFile(mimeType: string, size: number, filename: string): File {
  // Create a buffer of the specified size
  const buffer = new ArrayBuffer(size);
  const blob = new Blob([buffer], { type: mimeType });
  return new File([blob], filename, { type: mimeType });
}

// =============================================================================
// Property Tests
// =============================================================================

describe('useImageUpload property tests', () => {
  describe('Property 1: Valid File Type Acceptance', () => {
    /**
     * Feature: image-upload, Property 1: Valid File Type Acceptance
     * **Validates: Requirements 1.2, 1.4**
     *
     * For any file with a valid MIME type (image/png, image/jpeg, image/webp),
     * when attached via drag-drop or file picker, the ChatInput SHALL accept
     * the file and display a preview thumbnail.
     */
    it('accepts files with valid MIME types (PNG, JPG, WebP)', () => {
      fc.assert(
        fc.property(
          validMimeTypeArbitrary,
          validFileSizeArbitrary,
          filenameArbitrary,
          (mimeType, size, filename) => {
            // Create a mock file with the valid MIME type
            const file = createMockFile(mimeType, size, filename);

            // Validate the file
            const result = validateFile(file);

            // Should be accepted
            expect(result.valid).toBe(true);
            expect(result.error).toBeUndefined();
          }
        ),
        { numRuns: 5 }
      );
    });

    it('accepts PNG files regardless of filename', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('image/png', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(true);
            expect(result.error).toBeUndefined();
          }
        ),
        { numRuns: 5 }
      );
    });

    it('accepts JPEG files regardless of filename', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('image/jpeg', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(true);
            expect(result.error).toBeUndefined();
          }
        ),
        { numRuns: 5 }
      );
    });

    it('accepts WebP files regardless of filename', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('image/webp', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(true);
            expect(result.error).toBeUndefined();
          }
        ),
        { numRuns: 5 }
      );
    });
  });

  describe('Property 2: Invalid File Type Rejection (Frontend)', () => {
    /**
     * Feature: image-upload, Property 2: Invalid File Type Rejection (Frontend)
     * **Validates: Requirements 1.5**
     *
     * For any file with an invalid MIME type (not PNG, JPG, or WebP),
     * when a user attempts to attach it, the ChatInput SHALL reject
     * the file and display an error message.
     */
    it('rejects files with invalid MIME types', () => {
      fc.assert(
        fc.property(
          invalidMimeTypeArbitrary,
          validFileSizeArbitrary,
          filenameArbitrary,
          (mimeType, size, filename) => {
            // Create a mock file with the invalid MIME type
            const file = createMockFile(mimeType, size, filename);

            // Validate the file
            const result = validateFile(file);

            // Should be rejected
            expect(result.valid).toBe(false);
            expect(result.error).toBeDefined();
            expect(typeof result.error).toBe('string');
            expect(result.error!.length).toBeGreaterThan(0);
          }
        ),
        { numRuns: 5 }
      );
    });

    it('rejects GIF files with appropriate error message', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('image/gif', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(false);
            expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
          }
        ),
        { numRuns: 5 }
      );
    });

    it('rejects PDF files with appropriate error message', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('application/pdf', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(false);
            expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
          }
        ),
        { numRuns: 5 }
      );
    });

    it('rejects text files with appropriate error message', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('text/plain', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(false);
            expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
          }
        ),
        { numRuns: 5 }
      );
    });

    it('rejects video files with appropriate error message', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('video/mp4', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(false);
            expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
          }
        ),
        { numRuns: 5 }
      );
    });

    it('rejects SVG files with appropriate error message', () => {
      fc.assert(
        fc.property(
          validFileSizeArbitrary,
          filenameArbitrary,
          (size, filename) => {
            const file = createMockFile('image/svg+xml', size, filename);
            const result = validateFile(file);

            expect(result.valid).toBe(false);
            expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
          }
        ),
        { numRuns: 5 }
      );
    });
  });
});
