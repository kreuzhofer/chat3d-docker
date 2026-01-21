// =============================================================================
// Image Upload Types
// =============================================================================

/**
 * State for an attached image in the chat input
 */
export interface AttachedImage {
  /** The original File object */
  file: File;
  /** Object URL for preview display */
  preview: string;
  /** Whether the image is currently being uploaded */
  uploading: boolean;
  /** ID returned from the upload API (set after successful upload) */
  uploadedId?: string;
  /** URL returned from the upload API (set after successful upload) */
  uploadedUrl?: string;
  /** Error message if upload failed */
  error?: string;
}

/**
 * Response from the image upload API
 */
export interface UploadResponse {
  /** Unique identifier for the uploaded image */
  id: string;
  /** URL to retrieve the uploaded image */
  url: string;
  /** Original filename */
  filename: string;
  /** MIME type of the image */
  mimeType: string;
  /** File size in bytes */
  size: number;
}

/**
 * Result of file validation before upload
 */
export interface FileValidationResult {
  /** Whether the file passed validation */
  valid: boolean;
  /** Error message if validation failed */
  error?: string;
}

// =============================================================================
// Validation Constants
// =============================================================================

/**
 * Allowed MIME types for image uploads
 */
export const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/**
 * Type for allowed MIME types
 */
export type AllowedMimeType = (typeof ALLOWED_TYPES)[number];

/**
 * Maximum file size in bytes (10MB)
 */
export const MAX_SIZE_BYTES = 10 * 1024 * 1024;
