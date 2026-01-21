/**
 * Image Storage Service
 *
 * In-memory storage for uploaded images with TTL-based cleanup.
 * Images are stored temporarily and automatically cleaned up after expiration.
 *
 * Requirements: 2.1, 2.4, 5.1, 5.2
 */

import { v4 as uuidv4 } from 'uuid';
import { StoredImage, IMAGE_TTL_MS } from '../types/upload.js';

/**
 * Multer file interface for uploaded files.
 * This matches the Express.Multer.File type from @types/multer.
 */
export interface MulterFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Default cleanup interval (runs every minute)
 */
const CLEANUP_INTERVAL_MS = 60 * 1000; // 1 minute

/**
 * Service for storing and retrieving uploaded images in memory.
 * Implements TTL-based automatic cleanup of expired images.
 */
export class ImageStorageService {
  private images: Map<string, StoredImage>;
  private cleanupInterval: NodeJS.Timeout;
  private ttlMs: number;

  /**
   * Creates a new ImageStorageService instance.
   *
   * @param ttlMs - Time-to-live for stored images in milliseconds (default: 30 minutes)
   */
  constructor(ttlMs: number = IMAGE_TTL_MS) {
    this.images = new Map();
    this.ttlMs = ttlMs;

    // Start periodic cleanup of expired images
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, CLEANUP_INTERVAL_MS);

    // Ensure cleanup interval doesn't prevent process exit
    this.cleanupInterval.unref();
  }

  /**
   * Store an image and return its metadata.
   *
   * @param file - MulterFile object containing the uploaded file
   * @returns StoredImage metadata including the generated ID
   *
   * Requirements: 2.1 - Store image and return unique identifier
   */
  store(file: MulterFile): StoredImage {
    const id = uuidv4();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlMs);

    const storedImage: StoredImage = {
      id,
      data: file.buffer,
      mimeType: file.mimetype,
      filename: file.originalname,
      size: file.size,
      createdAt: now,
      expiresAt,
    };

    this.images.set(id, storedImage);

    return storedImage;
  }

  /**
   * Retrieve an image by its ID.
   *
   * @param id - The unique image identifier
   * @returns The stored image or undefined if not found or expired
   *
   * Requirements: 5.1 - Return image data with appropriate content type
   * Requirements: 5.2 - Return undefined for invalid or expired IDs
   */
  get(id: string): StoredImage | undefined {
    const image = this.images.get(id);

    if (!image) {
      return undefined;
    }

    // Check if image has expired
    if (new Date() > image.expiresAt) {
      this.images.delete(id);
      return undefined;
    }

    return image;
  }

  /**
   * Delete an image by its ID.
   *
   * @param id - The unique image identifier
   * @returns true if the image was deleted, false if it didn't exist
   */
  delete(id: string): boolean {
    return this.images.delete(id);
  }

  /**
   * Check if an image exists and is not expired.
   *
   * @param id - The unique image identifier
   * @returns true if the image exists and is not expired
   */
  exists(id: string): boolean {
    return this.get(id) !== undefined;
  }

  /**
   * Get the URL for retrieving a stored image.
   *
   * @param id - The unique image identifier
   * @returns The URL path to retrieve the image
   *
   * Requirements: 2.4 - Return URL that can be used to retrieve the image
   */
  getUrl(id: string): string {
    return `/api/upload/image/${id}`;
  }

  /**
   * Clean up expired images from storage.
   * This method is called periodically by the cleanup interval.
   */
  private cleanup(): void {
    const now = new Date();

    for (const [id, image] of this.images.entries()) {
      if (now > image.expiresAt) {
        this.images.delete(id);
      }
    }
  }

  /**
   * Stop the cleanup interval and release resources.
   * Should be called when the service is no longer needed.
   */
  destroy(): void {
    clearInterval(this.cleanupInterval);
  }

  /**
   * Get the current number of stored images (useful for testing/monitoring).
   */
  get size(): number {
    return this.images.size;
  }
}

/**
 * Singleton instance of the ImageStorageService.
 * Use this for the application's image storage needs.
 */
export const imageStorage = new ImageStorageService();
