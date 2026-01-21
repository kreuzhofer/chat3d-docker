/**
 * Unit Tests for Image Storage Service
 *
 * Tests for the ImageStorageService class that handles in-memory storage
 * of uploaded images with TTL-based cleanup.
 *
 * Requirements: 2.1, 5.1, 5.2
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ImageStorageService, MulterFile } from '../imageStorage';

/**
 * Creates a mock MulterFile for testing
 */
function createMockFile(overrides: Partial<MulterFile> = {}): MulterFile {
  const defaultBuffer = Buffer.from('test image data');
  return {
    fieldname: 'image',
    originalname: 'test-image.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: defaultBuffer.length,
    buffer: defaultBuffer,
    ...overrides,
  };
}

describe('ImageStorageService', () => {
  let storageService: ImageStorageService;

  beforeEach(() => {
    // Create a fresh storage service with a long TTL for most tests
    storageService = new ImageStorageService(60 * 60 * 1000); // 1 hour TTL
  });

  afterEach(() => {
    // Clean up the storage service
    storageService.destroy();
  });

  describe('store()', () => {
    it('returns a StoredImage with a valid UUID', () => {
      // Arrange
      const mockFile = createMockFile();

      // Act
      const result = storageService.store(mockFile);

      // Assert - UUID v4 format
      expect(result.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });

    it('stores the image data correctly', () => {
      // Arrange
      const imageData = Buffer.from('unique image content');
      const mockFile = createMockFile({ buffer: imageData, size: imageData.length });

      // Act
      const result = storageService.store(mockFile);

      // Assert
      expect(result.data).toEqual(imageData);
    });

    it('stores the correct MIME type', () => {
      // Arrange
      const mockFile = createMockFile({ mimetype: 'image/jpeg' });

      // Act
      const result = storageService.store(mockFile);

      // Assert
      expect(result.mimeType).toBe('image/jpeg');
    });

    it('stores the original filename', () => {
      // Arrange
      const mockFile = createMockFile({ originalname: 'my-photo.webp' });

      // Act
      const result = storageService.store(mockFile);

      // Assert
      expect(result.filename).toBe('my-photo.webp');
    });

    it('stores the file size', () => {
      // Arrange
      const imageData = Buffer.from('some image data here');
      const mockFile = createMockFile({ buffer: imageData, size: imageData.length });

      // Act
      const result = storageService.store(mockFile);

      // Assert
      expect(result.size).toBe(imageData.length);
    });

    it('sets createdAt to current time', () => {
      // Arrange
      const mockFile = createMockFile();
      const beforeStore = new Date();

      // Act
      const result = storageService.store(mockFile);
      const afterStore = new Date();

      // Assert
      expect(result.createdAt.getTime()).toBeGreaterThanOrEqual(beforeStore.getTime());
      expect(result.createdAt.getTime()).toBeLessThanOrEqual(afterStore.getTime());
    });

    it('sets expiresAt based on TTL', () => {
      // Arrange
      const ttlMs = 5000; // 5 seconds
      const shortTtlService = new ImageStorageService(ttlMs);
      const mockFile = createMockFile();

      // Act
      const result = shortTtlService.store(mockFile);

      // Assert
      const expectedExpiry = result.createdAt.getTime() + ttlMs;
      expect(result.expiresAt.getTime()).toBe(expectedExpiry);

      // Cleanup
      shortTtlService.destroy();
    });

    it('increments storage size after storing', () => {
      // Arrange
      const mockFile = createMockFile();
      expect(storageService.size).toBe(0);

      // Act
      storageService.store(mockFile);

      // Assert
      expect(storageService.size).toBe(1);
    });

    it('generates unique IDs for multiple stores', () => {
      // Arrange
      const mockFile1 = createMockFile({ originalname: 'file1.png' });
      const mockFile2 = createMockFile({ originalname: 'file2.png' });

      // Act
      const result1 = storageService.store(mockFile1);
      const result2 = storageService.store(mockFile2);

      // Assert
      expect(result1.id).not.toBe(result2.id);
      expect(storageService.size).toBe(2);
    });
  });

  describe('get()', () => {
    it('retrieves a stored image by ID', () => {
      // Arrange
      const mockFile = createMockFile();
      const stored = storageService.store(mockFile);

      // Act
      const retrieved = storageService.get(stored.id);

      // Assert
      expect(retrieved).toBeDefined();
      expect(retrieved!.id).toBe(stored.id);
    });

    it('returns the correct image data', () => {
      // Arrange
      const imageData = Buffer.from('specific image content');
      const mockFile = createMockFile({ buffer: imageData, size: imageData.length });
      const stored = storageService.store(mockFile);

      // Act
      const retrieved = storageService.get(stored.id);

      // Assert
      expect(retrieved).toBeDefined();
      expect(retrieved!.data).toEqual(imageData);
    });

    it('returns the correct metadata', () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'photo.jpeg',
        mimetype: 'image/jpeg',
      });
      const stored = storageService.store(mockFile);

      // Act
      const retrieved = storageService.get(stored.id);

      // Assert
      expect(retrieved).toBeDefined();
      expect(retrieved!.filename).toBe('photo.jpeg');
      expect(retrieved!.mimeType).toBe('image/jpeg');
    });

    it('returns undefined for non-existent ID', () => {
      // Arrange
      const nonExistentId = '00000000-0000-4000-8000-000000000000';

      // Act
      const result = storageService.get(nonExistentId);

      // Assert
      expect(result).toBeUndefined();
    });

    it('returns undefined for empty string ID', () => {
      // Act
      const result = storageService.get('');

      // Assert
      expect(result).toBeUndefined();
    });

    it('returns undefined for invalid ID format', () => {
      // Act
      const result = storageService.get('not-a-valid-uuid');

      // Assert
      expect(result).toBeUndefined();
    });
  });

  describe('TTL expiration', () => {
    it('returns undefined for expired image', () => {
      // Arrange - use fake timers
      vi.useFakeTimers();
      const ttlMs = 1000; // 1 second TTL
      const shortTtlService = new ImageStorageService(ttlMs);
      const mockFile = createMockFile();
      const stored = shortTtlService.store(mockFile);

      // Verify image exists before expiration
      expect(shortTtlService.get(stored.id)).toBeDefined();

      // Act - advance time past TTL
      vi.advanceTimersByTime(ttlMs + 1);

      // Assert - image should be expired
      const result = shortTtlService.get(stored.id);
      expect(result).toBeUndefined();

      // Cleanup
      shortTtlService.destroy();
      vi.useRealTimers();
    });

    it('removes expired image from storage on get', () => {
      // Arrange - use fake timers
      vi.useFakeTimers();
      const ttlMs = 1000;
      const shortTtlService = new ImageStorageService(ttlMs);
      const mockFile = createMockFile();
      const stored = shortTtlService.store(mockFile);

      expect(shortTtlService.size).toBe(1);

      // Act - advance time past TTL and try to get
      vi.advanceTimersByTime(ttlMs + 1);
      shortTtlService.get(stored.id);

      // Assert - image should be removed from storage
      expect(shortTtlService.size).toBe(0);

      // Cleanup
      shortTtlService.destroy();
      vi.useRealTimers();
    });

    it('returns image that has not yet expired', () => {
      // Arrange - use fake timers
      vi.useFakeTimers();
      const ttlMs = 10000; // 10 seconds TTL
      const shortTtlService = new ImageStorageService(ttlMs);
      const mockFile = createMockFile();
      const stored = shortTtlService.store(mockFile);

      // Act - advance time but not past TTL
      vi.advanceTimersByTime(ttlMs - 1);

      // Assert - image should still be available
      const result = shortTtlService.get(stored.id);
      expect(result).toBeDefined();
      expect(result!.id).toBe(stored.id);

      // Cleanup
      shortTtlService.destroy();
      vi.useRealTimers();
    });
  });

  describe('delete()', () => {
    it('removes image from storage', () => {
      // Arrange
      const mockFile = createMockFile();
      const stored = storageService.store(mockFile);
      expect(storageService.size).toBe(1);

      // Act
      const result = storageService.delete(stored.id);

      // Assert
      expect(result).toBe(true);
      expect(storageService.size).toBe(0);
      expect(storageService.get(stored.id)).toBeUndefined();
    });

    it('returns false for non-existent ID', () => {
      // Arrange
      const nonExistentId = '00000000-0000-4000-8000-000000000000';

      // Act
      const result = storageService.delete(nonExistentId);

      // Assert
      expect(result).toBe(false);
    });

    it('only deletes the specified image', () => {
      // Arrange
      const mockFile1 = createMockFile({ originalname: 'file1.png' });
      const mockFile2 = createMockFile({ originalname: 'file2.png' });
      const stored1 = storageService.store(mockFile1);
      const stored2 = storageService.store(mockFile2);
      expect(storageService.size).toBe(2);

      // Act
      storageService.delete(stored1.id);

      // Assert
      expect(storageService.size).toBe(1);
      expect(storageService.get(stored1.id)).toBeUndefined();
      expect(storageService.get(stored2.id)).toBeDefined();
    });
  });

  describe('exists()', () => {
    it('returns true for existing image', () => {
      // Arrange
      const mockFile = createMockFile();
      const stored = storageService.store(mockFile);

      // Act
      const result = storageService.exists(stored.id);

      // Assert
      expect(result).toBe(true);
    });

    it('returns false for non-existent ID', () => {
      // Arrange
      const nonExistentId = '00000000-0000-4000-8000-000000000000';

      // Act
      const result = storageService.exists(nonExistentId);

      // Assert
      expect(result).toBe(false);
    });

    it('returns false for expired image', () => {
      // Arrange - use fake timers
      vi.useFakeTimers();
      const ttlMs = 1000;
      const shortTtlService = new ImageStorageService(ttlMs);
      const mockFile = createMockFile();
      const stored = shortTtlService.store(mockFile);

      // Verify exists before expiration
      expect(shortTtlService.exists(stored.id)).toBe(true);

      // Act - advance time past TTL
      vi.advanceTimersByTime(ttlMs + 1);

      // Assert
      expect(shortTtlService.exists(stored.id)).toBe(false);

      // Cleanup
      shortTtlService.destroy();
      vi.useRealTimers();
    });

    it('returns false for deleted image', () => {
      // Arrange
      const mockFile = createMockFile();
      const stored = storageService.store(mockFile);
      storageService.delete(stored.id);

      // Act
      const result = storageService.exists(stored.id);

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('getUrl()', () => {
    it('returns correct URL format', () => {
      // Arrange
      const mockFile = createMockFile();
      const stored = storageService.store(mockFile);

      // Act
      const url = storageService.getUrl(stored.id);

      // Assert
      expect(url).toBe(`/api/upload/image/${stored.id}`);
    });

    it('returns URL for any ID (does not validate existence)', () => {
      // Arrange
      const arbitraryId = 'some-arbitrary-id';

      // Act
      const url = storageService.getUrl(arbitraryId);

      // Assert
      expect(url).toBe(`/api/upload/image/${arbitraryId}`);
    });
  });

  describe('destroy()', () => {
    it('stops the cleanup interval', () => {
      // Arrange
      const clearIntervalSpy = vi.spyOn(global, 'clearInterval');
      const service = new ImageStorageService();

      // Act
      service.destroy();

      // Assert
      expect(clearIntervalSpy).toHaveBeenCalled();

      // Cleanup
      clearIntervalSpy.mockRestore();
    });
  });

  describe('size property', () => {
    it('returns 0 for empty storage', () => {
      expect(storageService.size).toBe(0);
    });

    it('returns correct count after storing images', () => {
      // Arrange & Act
      storageService.store(createMockFile({ originalname: 'file1.png' }));
      storageService.store(createMockFile({ originalname: 'file2.png' }));
      storageService.store(createMockFile({ originalname: 'file3.png' }));

      // Assert
      expect(storageService.size).toBe(3);
    });

    it('decrements after deletion', () => {
      // Arrange
      const stored = storageService.store(createMockFile());
      expect(storageService.size).toBe(1);

      // Act
      storageService.delete(stored.id);

      // Assert
      expect(storageService.size).toBe(0);
    });
  });
});
