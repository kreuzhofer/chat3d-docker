/**
 * Property-Based Tests for Upload Routes
 *
 * Feature: image-upload, Property 5: Invalid MIME Type Rejection (Backend)
 * Feature: image-upload, Property 6: 404 for Invalid Image IDs
 *
 * These tests verify that the upload endpoint correctly rejects files with
 * unsupported MIME types and returns 404 for non-existent image IDs.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import express, { Express } from 'express';
import request from 'supertest';

// Mock the authenticate middleware to bypass JWT validation
vi.mock('../../middleware/auth', () => ({
  authenticate: (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ) => {
    // Set minimal user object for authentication
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).user = {
      id: 'test-user-id',
      email: 'test@example.com',
      role: 'USER',
    };
    next();
  },
}));

import uploadRoutes from '../upload';

// ============================================================================
// Test Data Generators (Arbitraries)
// ============================================================================

/**
 * Generate invalid MIME types that should be rejected
 * Based on design doc specification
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
 * Generate a valid filename for testing
 */
const filenameArbitrary = fc
  .string({ minLength: 1, maxLength: 30 })
  .filter((s) => /^[a-zA-Z0-9_-]+$/.test(s))
  .map((name) => `${name}.file`);

/**
 * Generate random UUIDs that don't exist in storage
 * Using fc.uuid() to generate valid UUID format
 */
const nonExistentUuidArbitrary = fc.uuid();

// ============================================================================
// Property Tests
// ============================================================================

describe('Upload Routes - Property Tests', () => {
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create Express app with the upload routes
    app = express();
    app.use(express.json());
    app.use('/api/upload', uploadRoutes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Property 5: Invalid MIME Type Rejection (Backend)
   *
   * For any file with an unsupported MIME type sent to the Upload_Endpoint,
   * the service SHALL reject the upload with a 400 error response.
   *
   * **Validates: Requirements 2.3**
   */
  describe('Property 5: Invalid MIME Type Rejection (Backend)', () => {
    it('should reject uploads with unsupported MIME types with 400 status', async () => {
      await fc.assert(
        fc.asyncProperty(
          invalidMimeTypeArbitrary,
          filenameArbitrary,
          async (mimeType: string, filename: string) => {
            // Create a small buffer to simulate file content
            const fileContent = Buffer.from('test file content');

            // Act - Attempt to upload a file with invalid MIME type
            const response = await request(app)
              .post('/api/upload/image')
              .attach('image', fileContent, {
                filename: filename,
                contentType: mimeType,
              });

            // Assert - Should return 400 for unsupported MIME types
            expect(response.status).toBe(400);
            expect(response.body.error).toContain('Unsupported file type');
          }
        ),
        { numRuns: 3 }
      );
    });

    it('should include helpful error message for rejected MIME types', async () => {
      await fc.assert(
        fc.asyncProperty(
          invalidMimeTypeArbitrary,
          async (mimeType: string) => {
            // Create a small buffer to simulate file content
            const fileContent = Buffer.from('test file content');

            // Act - Attempt to upload a file with invalid MIME type
            const response = await request(app)
              .post('/api/upload/image')
              .attach('image', fileContent, {
                filename: 'test.file',
                contentType: mimeType,
              });

            // Assert - Error message should guide user to valid types
            expect(response.status).toBe(400);
            expect(response.body.error).toMatch(/PNG|JPG|WebP/i);
          }
        ),
        { numRuns: 3 }
      );
    });
  });

  /**
   * Property 6: 404 for Invalid Image IDs
   *
   * For any image ID that does not exist in storage or has expired,
   * the retrieval endpoint SHALL return a 404 error response.
   *
   * **Validates: Requirements 5.2**
   */
  describe('Property 6: 404 for Invalid Image IDs', () => {
    it('should return 404 for non-existent image IDs', async () => {
      await fc.assert(
        fc.asyncProperty(nonExistentUuidArbitrary, async (imageId: string) => {
          // Act - Attempt to retrieve an image with a random UUID that doesn't exist
          const response = await request(app).get(
            `/api/upload/image/${imageId}`
          );

          // Assert - Should return 404 for non-existent IDs
          expect(response.status).toBe(404);
        }),
        { numRuns: 3 }
      );
    });

    it('should return error message for non-existent image IDs', async () => {
      await fc.assert(
        fc.asyncProperty(nonExistentUuidArbitrary, async (imageId: string) => {
          // Act - Attempt to retrieve an image with a random UUID that doesn't exist
          const response = await request(app).get(
            `/api/upload/image/${imageId}`
          );

          // Assert - Should return 404 with appropriate error message
          expect(response.status).toBe(404);
          expect(response.body.error).toBeDefined();
          expect(response.body.error).toContain('not found');
        }),
        { numRuns: 3 }
      );
    });
  });
});
