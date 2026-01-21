/**
 * useImageUpload Hook
 *
 * Manages image attachment, validation, preview, and upload for the chat input.
 * Handles drag-and-drop events and file picker integration.
 *
 * Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { api } from '../api/client';
import type {
  AttachedImage,
  UploadResponse,
  FileValidationResult,
} from '../types/upload';
import { ALLOWED_TYPES, MAX_SIZE_BYTES } from '../types/upload';

// =============================================================================
// Types
// =============================================================================

export interface UseImageUploadReturn {
  /** Currently attached image (null if none) */
  attachedImage: AttachedImage | null;
  /** Whether a drag operation is currently over the drop zone */
  isDragging: boolean;

  /**
   * Attach a file (from drop or picker)
   * Validates the file and creates a preview URL
   * @param file - The file to attach
   * @returns Validation result indicating success or error
   */
  attachFile: (file: File) => FileValidationResult;

  /**
   * Remove the currently attached image
   * Cleans up the preview URL
   */
  removeImage: () => void;

  /**
   * Upload the attached image to the server
   * @returns Promise resolving to the upload response
   * @throws Error if no image is attached or upload fails
   */
  uploadImage: () => Promise<UploadResponse>;

  /**
   * Handle drag enter event
   * Sets isDragging to true
   */
  handleDragEnter: (e: React.DragEvent) => void;

  /**
   * Handle drag leave event
   * Sets isDragging to false when leaving the drop zone
   */
  handleDragLeave: (e: React.DragEvent) => void;

  /**
   * Handle drag over event
   * Prevents default to allow drop
   */
  handleDragOver: (e: React.DragEvent) => void;

  /**
   * Handle drop event
   * Validates and attaches the dropped file
   */
  handleDrop: (e: React.DragEvent) => FileValidationResult | null;
}

// =============================================================================
// Validation
// =============================================================================

/**
 * Validate a file for upload
 * Checks MIME type and file size
 *
 * @param file - The file to validate
 * @returns Validation result with valid flag and optional error message
 */
export function validateFile(file: File): FileValidationResult {
  // Check MIME type
  if (!ALLOWED_TYPES.includes(file.type as typeof ALLOWED_TYPES[number])) {
    return { valid: false, error: 'Please upload a PNG, JPG, or WebP image' };
  }

  // Check file size
  if (file.size > MAX_SIZE_BYTES) {
    return { valid: false, error: 'File size must be under 10MB' };
  }

  return { valid: true };
}

// =============================================================================
// Hook Implementation
// =============================================================================

export function useImageUpload(): UseImageUploadReturn {
  // State
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Track drag enter/leave depth for nested elements
  const dragCounterRef = useRef(0);

  // Cleanup preview URL on unmount or when image changes
  useEffect(() => {
    return () => {
      if (attachedImage?.preview) {
        URL.revokeObjectURL(attachedImage.preview);
      }
    };
  }, [attachedImage?.preview]);

  /**
   * Attach a file after validation
   * Creates a preview URL using URL.createObjectURL
   * Requirement 1.2, 1.4
   */
  const attachFile = useCallback((file: File): FileValidationResult => {
    // Validate the file first
    const validation = validateFile(file);

    if (!validation.valid) {
      // Requirement 1.5: Display error for invalid files
      return validation;
    }

    // Clean up previous preview URL if exists
    setAttachedImage((prev) => {
      if (prev?.preview) {
        URL.revokeObjectURL(prev.preview);
      }
      return null;
    });

    // Create preview URL and set attached image
    const preview = URL.createObjectURL(file);
    setAttachedImage({
      file,
      preview,
      uploading: false,
    });

    return { valid: true };
  }, []);

  /**
   * Remove the attached image
   * Cleans up the preview URL
   * Requirement 1.6, 1.7
   */
  const removeImage = useCallback(() => {
    setAttachedImage((prev) => {
      if (prev?.preview) {
        URL.revokeObjectURL(prev.preview);
      }
      return null;
    });
  }, []);

  /**
   * Upload the attached image to the server
   * Updates the attached image state with upload progress and result
   * Requirement 3.1
   */
  const uploadImage = useCallback(async (): Promise<UploadResponse> => {
    if (!attachedImage) {
      throw new Error('No image attached');
    }

    // Set uploading state
    setAttachedImage((prev) =>
      prev ? { ...prev, uploading: true, error: undefined } : null
    );

    try {
      // Upload using API client
      const response = await api.uploadImage(attachedImage.file);

      // Update state with upload result
      setAttachedImage((prev) =>
        prev
          ? {
              ...prev,
              uploading: false,
              uploadedId: response.id,
              uploadedUrl: response.url,
            }
          : null
      );

      return response;
    } catch (err) {
      // Update state with error
      const errorMessage =
        err instanceof Error ? err.message : 'Upload failed';
      setAttachedImage((prev) =>
        prev ? { ...prev, uploading: false, error: errorMessage } : null
      );
      throw err;
    }
  }, [attachedImage]);

  /**
   * Handle drag enter event
   * Requirement 1.1
   */
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;

    // Only set dragging if we have files
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  }, []);

  /**
   * Handle drag leave event
   * Requirement 1.1
   */
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;

    // Only clear dragging when we've left all nested elements
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  }, []);

  /**
   * Handle drag over event
   * Must prevent default to allow drop
   */
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  /**
   * Handle drop event
   * Validates and attaches the dropped file
   * Requirement 1.2
   */
  const handleDrop = useCallback(
    (e: React.DragEvent): FileValidationResult | null => {
      e.preventDefault();
      e.stopPropagation();

      // Reset drag state
      setIsDragging(false);
      dragCounterRef.current = 0;

      // Get the dropped files
      const files = e.dataTransfer.files;
      if (!files || files.length === 0) {
        return null;
      }

      // Only handle the first file
      const file = files[0];
      return attachFile(file);
    },
    [attachFile]
  );

  return {
    attachedImage,
    isDragging,
    attachFile,
    removeImage,
    uploadImage,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDrop,
  };
}

export default useImageUpload;
