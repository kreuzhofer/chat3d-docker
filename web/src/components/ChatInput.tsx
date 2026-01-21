/**
 * ChatInput Component
 *
 * Enhanced chat input with image upload support via drag-and-drop and file picker.
 * Displays preview thumbnail when an image is attached and handles upload before generation.
 *
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 3.1, 3.2
 */

import { useState, useRef, KeyboardEvent, ChangeEvent } from 'react';
import type { StreamStatus } from '../types/chat';
import { useImageUpload } from '../hooks/useImageUpload';

// =============================================================================
// Props Interface
// =============================================================================

export interface ChatInputProps {
  /** Callback when user sends a message (during generation for steering) */
  onSendMessage: (content: string) => void;
  /** Callback when user starts a new generation */
  onStartGeneration: (prompt: string, referenceUrl?: string) => void;
  /** Current stream status */
  status: StreamStatus;
  /** Whether the input is disabled */
  disabled?: boolean;
}

// =============================================================================
// ChatInput Component
// =============================================================================

export default function ChatInput({
  onSendMessage,
  onStartGeneration,
  status,
  disabled = false,
}: ChatInputProps) {
  // State for input value
  const [inputValue, setInputValue] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  // File input ref for programmatic click
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Image upload hook
  const {
    attachedImage,
    isDragging,
    attachFile,
    removeImage,
    uploadImage,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDrop,
  } = useImageUpload();

  // Determine if generation is active
  const isGenerating = status === 'streaming' || status === 'connecting';

  // Determine placeholder text based on status
  const getPlaceholderText = (): string => {
    if (isGenerating) {
      return 'Add a comment to guide the AI...';
    }
    return 'Describe the 3D model you want to create...';
  };

  // Determine action button text based on status
  const getActionButtonText = (): string => {
    if (status === 'connecting') {
      return 'Connecting...';
    }
    if (attachedImage?.uploading) {
      return 'Uploading...';
    }
    if (isGenerating) {
      return 'Send';
    }
    return 'Generate';
  };

  // Handle input change
  const handleInputChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
  };

  // Handle attach button click - opens file picker (Requirement 1.3)
  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  // Handle file selection from picker (Requirement 1.4)
  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const result = attachFile(file);

    if (!result.valid) {
      setValidationError(result.error || 'Invalid file');
    } else {
      setValidationError(null);
    }

    // Reset input so same file can be selected again
    e.target.value = '';
  };

  // Handle drop event with validation error display
  const handleDropWithError = (e: React.DragEvent) => {
    const result = handleDrop(e);
    if (result && !result.valid) {
      setValidationError(result.error || 'Invalid file');
    } else {
      setValidationError(null);
    }
  };

  // Handle remove image (Requirement 1.6, 1.7)
  const handleRemoveImage = () => {
    removeImage();
    setValidationError(null);
  };

  // Handle form submission
  const handleSubmit = async () => {
    const trimmedInput = inputValue.trim();
    if (!trimmedInput || disabled) return;

    if (isGenerating) {
      // Send steering message
      onSendMessage(trimmedInput);
      setInputValue('');
      return;
    }

    // Start new generation
    // If there's an attached image, upload it first (Requirement 3.1)
    let referenceUrl: string | undefined;

    if (attachedImage && !attachedImage.uploadedUrl) {
      try {
        const response = await uploadImage();
        referenceUrl = response.url;
      } catch {
        setValidationError('Failed to upload image. Please try again.');
        return;
      }
    } else if (attachedImage?.uploadedUrl) {
      referenceUrl = attachedImage.uploadedUrl;
    }

    // Start generation with reference URL (Requirement 3.2)
    onStartGeneration(trimmedInput, referenceUrl);

    // Clear input and image after submission
    setInputValue('');
    removeImage();
    setValidationError(null);
  };

  // Handle Enter key press
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Determine if action button should be disabled
  const isActionDisabled =
    disabled ||
    !inputValue.trim() ||
    status === 'connecting' ||
    attachedImage?.uploading;

  return (
    <div
      className="relative"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDropWithError}
    >
      {/* Drop zone overlay (Requirement 1.1) */}
      {isDragging && (
        <div
          className="absolute inset-0 bg-blue-50 border-2 border-dashed border-blue-400 rounded-lg z-10 flex items-center justify-center"
          data-testid="drop-zone-overlay"
        >
          <div className="text-center">
            <svg
              className="w-12 h-12 mx-auto text-blue-400 mb-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              />
            </svg>
            <p className="text-blue-600 font-medium">Drop image here</p>
            <p className="text-blue-400 text-sm">PNG, JPG, or WebP up to 10MB</p>
          </div>
        </div>
      )}

      {/* Hidden file input (Requirement 1.3) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileSelect}
        className="hidden"
        aria-label="Upload reference image"
        data-testid="file-input"
      />

      {/* Preview area (Requirement 1.2, 1.4) */}
      {attachedImage && (
        <div className="mb-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
          <div className="flex items-center gap-3">
            {/* Thumbnail */}
            <div className="relative flex-shrink-0">
              <img
                src={attachedImage.preview}
                alt="Attached reference"
                className="w-16 h-16 object-cover rounded-md border border-gray-300"
                data-testid="preview-thumbnail"
              />
              {/* Upload progress overlay */}
              {attachedImage.uploading && (
                <div className="absolute inset-0 bg-black bg-opacity-50 rounded-md flex items-center justify-center">
                  <svg
                    className="w-6 h-6 text-white animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                </div>
              )}
            </div>

            {/* File info */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-700 truncate">
                {attachedImage.file.name}
              </p>
              <p className="text-xs text-gray-500">
                {(attachedImage.file.size / 1024).toFixed(1)} KB
              </p>
              {attachedImage.uploadedUrl && (
                <p className="text-xs text-green-600">✓ Uploaded</p>
              )}
            </div>

            {/* Remove button (Requirement 1.6) */}
            <button
              onClick={handleRemoveImage}
              disabled={attachedImage.uploading}
              className="flex-shrink-0 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Remove attached image"
              data-testid="remove-image-button"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Error display (Requirement 1.5) */}
      {validationError && (
        <div
          className="mb-3 p-2 bg-red-50 border border-red-200 rounded-md text-sm text-red-600"
          role="alert"
          data-testid="validation-error"
        >
          {validationError}
        </div>
      )}

      {/* Upload error display */}
      {attachedImage?.error && (
        <div
          className="mb-3 p-2 bg-red-50 border border-red-200 rounded-md text-sm text-red-600"
          role="alert"
          data-testid="upload-error"
        >
          {attachedImage.error}
        </div>
      )}

      {/* Main input area */}
      <div className="flex gap-2">
        {/* Attach button (Requirement 1.3) */}
        {!isGenerating && (
          <button
            onClick={handleAttachClick}
            disabled={disabled || !!attachedImage}
            className="flex-shrink-0 p-2.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Attach reference image"
            title="Attach reference image"
            data-testid="attach-button"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"
              />
            </svg>
          </button>
        )}

        {/* Text input */}
        <div className="flex-1 relative">
          <textarea
            value={inputValue}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder={getPlaceholderText()}
            disabled={disabled}
            rows={1}
            className="w-full px-4 py-2.5 text-sm border border-gray-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:cursor-not-allowed"
            aria-label={isGenerating ? 'Steering message input' : 'Prompt input'}
            style={{ minHeight: '44px', maxHeight: '120px' }}
            data-testid="prompt-input"
          />
        </div>

        {/* Action button */}
        <button
          onClick={handleSubmit}
          disabled={isActionDisabled}
          className={`px-4 py-2.5 text-sm font-medium rounded-lg transition-colors flex-shrink-0 ${
            isGenerating
              ? 'bg-green-600 hover:bg-green-700 text-white disabled:bg-green-300'
              : 'bg-blue-600 hover:bg-blue-700 text-white disabled:bg-blue-300'
          } disabled:cursor-not-allowed`}
          aria-label={isGenerating ? 'Send steering message' : 'Start generation'}
          data-testid="action-button"
        >
          {getActionButtonText()}
        </button>
      </div>

      {/* Status indicator */}
      {status === 'streaming' && (
        <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
          <div className="flex gap-1">
            <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
            <span
              className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"
              style={{ animationDelay: '0.2s' }}
            />
            <span
              className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"
              style={{ animationDelay: '0.4s' }}
            />
          </div>
          <span>Generation in progress...</span>
        </div>
      )}
      {status === 'error' && (
        <div className="flex items-center gap-2 mt-2 text-xs text-red-500">
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>Connection error. Try starting a new generation.</span>
        </div>
      )}
    </div>
  );
}
