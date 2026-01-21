/**
 * Property-Based Tests for Image Storage Service
 *
 * Feature: image-upload, Property 4: Image Upload-Store-Retrieve Round-Trip
 *
 * These tests verify that images stored in the ImageStorageService can be
 * retrieved with the same data and content type.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { ImageStorageService, MulterFile } from '../imageStorage';

describe('ImageStorageService - Property Tests', () => {
  let storageService: ImageStorageService;

  beforeEach(() => {
    // Create a fresh storage service for each test with a long TTL
    storageService = new ImageStorageService(60 * 60 * 1000); // 1 hour TTL for tests
  });

  afterEach(() => {
    // Clean up the storage service
    storageService.destroy();
  });

  /**
   * Property 4: Image Upload-Store-Retrieve Round-Trip
   *
   * For any valid image file uploaded to the Upload_Endpoint, storing the image
   * and then retrieving it by the returned ID SHALL return the same image data
   * with correct content type.
   *
   * **Validates: Requirements 2.1, 2.4, 5.1**
   */
  describe('Property 4: Image Upload-Store-Retrieve Round-Trip', () => {
    // Generate valid MIME types
    const validMimeTypeArbitrary = fc.constantFrom(
      'image/png',
      'image/jpeg',
      'image/webp'
    );

    // Generate random image buffer (small for testing)
    const imageBufferArbitrary = fc
      .uint8Array({
        minLength: 100,
        maxLength: 1000,
      })
      .map((arr) => Buffer.from(arr));

    // Generate a valid filename
    const filenameArbitrary = fc
      .string({ minLength: 1, maxLength: 50 })
      .filter((s) => /^[a-zA-Z0-9_-]+$/.test(s))
      .map((name) => `${name}.png`);

    // Generate a mock MulterFile object
    const multerFileArbitrary = fc
      .tuple(validMimeTypeArbitrary, imageBufferArbitrary, filenameArbitrary)
      .map(([mimeType, buffer, filename]): MulterFile => ({
        fieldname: 'image',
        originalname: filename,
        encoding: '7bit',
        mimetype: mimeType,
        size: buffer.length,
        buffer: buffer,
      }));

    it('stored image can be retrieved with same data', () => {
      fc.assert(
        fc.property(multerFileArbitrary, (mockFile) => {
          // Store the image
          const storedImage = storageService.store(mockFile);

          // Retrieve the image by ID
          const retrievedImage = storageService.get(storedImage.id);

          // Verify the image was retrieved
          expect(retrievedImage).toBeDefined();

          // Verify the data matches exactly
          expect(retrievedImage!.data).toEqual(mockFile.buffer);
        }),
        { numRuns: 3 }
      );
    });

    it('stored image has correct content type', () => {
      fc.assert(
        fc.property(multerFileArbitrary, (mockFile) => {
          // Store the image
          const storedImage = storageService.store(mockFile);

          // Retrieve the image by ID
          const retrievedImage = storageService.get(storedImage.id);

          // Verify the image was retrieved
          expect(retrievedImage).toBeDefined();

          // Verify the MIME type matches
          expect(retrievedImage!.mimeType).toBe(mockFile.mimetype);
        }),
        { numRuns: 3 }
      );
    });

    it('stored image preserves all metadata', () => {
      fc.assert(
        fc.property(multerFileArbitrary, (mockFile) => {
          // Store the image
          const storedImage = storageService.store(mockFile);

          // Retrieve the image by ID
          const retrievedImage = storageService.get(storedImage.id);

          // Verify the image was retrieved
          expect(retrievedImage).toBeDefined();

          // Verify all metadata matches
          expect(retrievedImage!.data).toEqual(mockFile.buffer);
          expect(retrievedImage!.mimeType).toBe(mockFile.mimetype);
          expect(retrievedImage!.filename).toBe(mockFile.originalname);
          expect(retrievedImage!.size).toBe(mockFile.size);
        }),
        { numRuns: 3 }
      );
    });

    it('store returns valid ID that can be used for retrieval', () => {
      fc.assert(
        fc.property(multerFileArbitrary, (mockFile) => {
          // Store the image
          const storedImage = storageService.store(mockFile);

          // Verify the returned ID is a valid UUID format
          expect(storedImage.id).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
          );

          // Verify the ID can be used to retrieve the image
          expect(storageService.exists(storedImage.id)).toBe(true);

          // Verify getUrl returns a valid URL path
          const url = storageService.getUrl(storedImage.id);
          expect(url).toBe(`/api/upload/image/${storedImage.id}`);
        }),
        { numRuns: 3 }
      );
    });

    it('round-trip preserves buffer byte-for-byte', () => {
      fc.assert(
        fc.property(multerFileArbitrary, (mockFile) => {
          // Store the image
          const storedImage = storageService.store(mockFile);

          // Retrieve the image
          const retrievedImage = storageService.get(storedImage.id);

          // Verify byte-for-byte equality
          expect(retrievedImage).toBeDefined();
          expect(Buffer.compare(retrievedImage!.data, mockFile.buffer)).toBe(0);
        }),
        { numRuns: 3 }
      );
    });
  });
});
