/**
 * Image Upload Types and Constants
 *
 * Type definitions for the image upload feature, including stored image metadata,
 * upload responses, and validation constants.
 */

// Supported MIME types for image uploads
export const SUPPORTED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

// Size limits
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

// Image TTL (time-to-live) for temporary storage
export const IMAGE_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Stored image metadata in the in-memory storage
 */
export interface StoredImage {
  id: string;
  data: Buffer;
  mimeType: string;
  filename: string;
  size: number;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * Response returned when an image is successfully uploaded
 */
export interface ImageUploadResponse {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

/**
 * Type guard to check if a MIME type is supported
 */
export function isSupportedMimeType(mimeType: string): mimeType is SupportedMimeType {
  return SUPPORTED_MIME_TYPES.includes(mimeType as SupportedMimeType);
}
