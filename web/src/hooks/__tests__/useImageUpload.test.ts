/**
 * useImageUpload Hook Unit Tests
 *
 * Example-based unit tests for the useImageUpload hook that manages
 * image attachment, validation, preview, and upload for the chat input.
 *
 * Requirements: 1.1, 1.2, 1.5, 1.7
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useImageUpload, validateFile } from '../useImageUpload';

// =============================================================================
// Mocks
// =============================================================================

// Mock the API client
vi.mock('../../api/client', () => ({
  api: {
    uploadImage: vi.fn(),
  },
}));

// Mock URL.createObjectURL and URL.revokeObjectURL
const mockCreateObjectURL = vi.fn();
const mockRevokeObjectURL = vi.fn();

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create a mock File object with the specified properties
 */
function createMockFile(
  name: string,
  type: string,
  size: number = 1024
): File {
  const buffer = new ArrayBuffer(size);
  const blob = new Blob([buffer], { type });
  return new File([blob], name, { type });
}

/**
 * Create a mock DragEvent with the specified files
 */
function createMockDragEvent(files: File[] = []): React.DragEvent {
  const dataTransfer = {
    files: files as unknown as FileList,
    items: files.map((f) => ({ kind: 'file', type: f.type })) as unknown as DataTransferItemList,
  };

  return {
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer,
  } as unknown as React.DragEvent;
}

// =============================================================================
// Test Setup
// =============================================================================

describe('useImageUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Set up URL mocks
    mockCreateObjectURL.mockReturnValue('blob:mock-preview-url');
    global.URL.createObjectURL = mockCreateObjectURL;
    global.URL.revokeObjectURL = mockRevokeObjectURL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // Initial State Tests
  // ===========================================================================

  describe('initial state', () => {
    it('returns null attachedImage initially', () => {
      const { result } = renderHook(() => useImageUpload());

      expect(result.current.attachedImage).toBeNull();
    });

    it('returns isDragging as false initially', () => {
      const { result } = renderHook(() => useImageUpload());

      expect(result.current.isDragging).toBe(false);
    });

    it('provides all required functions', () => {
      const { result } = renderHook(() => useImageUpload());

      expect(typeof result.current.attachFile).toBe('function');
      expect(typeof result.current.removeImage).toBe('function');
      expect(typeof result.current.uploadImage).toBe('function');
      expect(typeof result.current.handleDragEnter).toBe('function');
      expect(typeof result.current.handleDragLeave).toBe('function');
      expect(typeof result.current.handleDragOver).toBe('function');
      expect(typeof result.current.handleDrop).toBe('function');
    });
  });

  // ===========================================================================
  // File Validation Tests (validateFile function)
  // ===========================================================================

  describe('validateFile', () => {
    it('accepts valid PNG file', () => {
      const file = createMockFile('test.png', 'image/png');
      const result = validateFile(file);

      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts valid JPG file', () => {
      const file = createMockFile('test.jpg', 'image/jpeg');
      const result = validateFile(file);

      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts valid WebP file', () => {
      const file = createMockFile('test.webp', 'image/webp');
      const result = validateFile(file);

      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('rejects invalid file type (GIF)', () => {
      const file = createMockFile('test.gif', 'image/gif');
      const result = validateFile(file);

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
    });

    it('rejects invalid file type (PDF)', () => {
      const file = createMockFile('test.pdf', 'application/pdf');
      const result = validateFile(file);

      expect(result.valid).toBe(false);
      expect(result.error).toBe('Please upload a PNG, JPG, or WebP image');
    });

    it('rejects file over 10MB', () => {
      const largeSize = 11 * 1024 * 1024; // 11MB
      const file = createMockFile('large.png', 'image/png', largeSize);
      const result = validateFile(file);

      expect(result.valid).toBe(false);
      expect(result.error).toBe('File size must be under 10MB');
    });

    it('accepts file exactly at 10MB limit', () => {
      const exactSize = 10 * 1024 * 1024; // 10MB
      const file = createMockFile('exact.png', 'image/png', exactSize);
      const result = validateFile(file);

      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  // ===========================================================================
  // attachFile Tests
  // ===========================================================================

  describe('attachFile', () => {
    it('accepts valid PNG file and creates preview', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');

      act(() => {
        const validation = result.current.attachFile(file);
        expect(validation.valid).toBe(true);
      });

      expect(result.current.attachedImage).not.toBeNull();
      expect(result.current.attachedImage?.file).toBe(file);
      expect(result.current.attachedImage?.preview).toBe('blob:mock-preview-url');
      expect(result.current.attachedImage?.uploading).toBe(false);
    });

    it('accepts valid JPG file', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.jpg', 'image/jpeg');

      act(() => {
        result.current.attachFile(file);
      });

      expect(result.current.attachedImage).not.toBeNull();
      expect(result.current.attachedImage?.file.type).toBe('image/jpeg');
    });

    it('accepts valid WebP file', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.webp', 'image/webp');

      act(() => {
        result.current.attachFile(file);
      });

      expect(result.current.attachedImage).not.toBeNull();
      expect(result.current.attachedImage?.file.type).toBe('image/webp');
    });

    it('rejects invalid file type and returns error', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.gif', 'image/gif');

      act(() => {
        const validation = result.current.attachFile(file);
        expect(validation.valid).toBe(false);
        expect(validation.error).toBe('Please upload a PNG, JPG, or WebP image');
      });

      expect(result.current.attachedImage).toBeNull();
    });

    it('rejects file over 10MB', () => {
      const { result } = renderHook(() => useImageUpload());
      const largeFile = createMockFile('large.png', 'image/png', 11 * 1024 * 1024);

      act(() => {
        const validation = result.current.attachFile(largeFile);
        expect(validation.valid).toBe(false);
        expect(validation.error).toBe('File size must be under 10MB');
      });

      expect(result.current.attachedImage).toBeNull();
    });

    it('creates preview URL using URL.createObjectURL', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');

      act(() => {
        result.current.attachFile(file);
      });

      expect(mockCreateObjectURL).toHaveBeenCalledWith(file);
      expect(result.current.attachedImage?.preview).toBe('blob:mock-preview-url');
    });

    it('revokes previous preview URL when attaching new file', () => {
      const { result } = renderHook(() => useImageUpload());
      const file1 = createMockFile('test1.png', 'image/png');
      const file2 = createMockFile('test2.png', 'image/png');

      mockCreateObjectURL.mockReturnValueOnce('blob:preview-1');
      mockCreateObjectURL.mockReturnValueOnce('blob:preview-2');

      act(() => {
        result.current.attachFile(file1);
      });

      expect(result.current.attachedImage?.preview).toBe('blob:preview-1');

      act(() => {
        result.current.attachFile(file2);
      });

      expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
      expect(result.current.attachedImage?.preview).toBe('blob:preview-2');
    });
  });

  // ===========================================================================
  // removeImage Tests
  // ===========================================================================

  describe('removeImage', () => {
    it('clears the attached image', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');

      act(() => {
        result.current.attachFile(file);
      });

      expect(result.current.attachedImage).not.toBeNull();

      act(() => {
        result.current.removeImage();
      });

      expect(result.current.attachedImage).toBeNull();
    });

    it('revokes preview URL on remove', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');

      act(() => {
        result.current.attachFile(file);
      });

      act(() => {
        result.current.removeImage();
      });

      expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-preview-url');
    });

    it('does nothing when no image is attached', () => {
      const { result } = renderHook(() => useImageUpload());

      act(() => {
        result.current.removeImage();
      });

      expect(result.current.attachedImage).toBeNull();
      expect(mockRevokeObjectURL).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Drag State Management Tests
  // ===========================================================================

  describe('drag state management', () => {
    it('sets isDragging to true on drag enter with files', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');
      const event = createMockDragEvent([file]);

      act(() => {
        result.current.handleDragEnter(event);
      });

      expect(result.current.isDragging).toBe(true);
      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
    });

    it('clears isDragging on drag leave when counter reaches zero', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');
      const enterEvent = createMockDragEvent([file]);
      const leaveEvent = createMockDragEvent();

      act(() => {
        result.current.handleDragEnter(enterEvent);
      });

      expect(result.current.isDragging).toBe(true);

      act(() => {
        result.current.handleDragLeave(leaveEvent);
      });

      expect(result.current.isDragging).toBe(false);
    });

    it('maintains isDragging when entering nested elements', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');
      const enterEvent1 = createMockDragEvent([file]);
      const enterEvent2 = createMockDragEvent([file]);
      const leaveEvent = createMockDragEvent();

      // Enter parent
      act(() => {
        result.current.handleDragEnter(enterEvent1);
      });

      // Enter child (nested)
      act(() => {
        result.current.handleDragEnter(enterEvent2);
      });

      // Leave child
      act(() => {
        result.current.handleDragLeave(leaveEvent);
      });

      // Should still be dragging (counter = 1)
      expect(result.current.isDragging).toBe(true);

      // Leave parent
      act(() => {
        result.current.handleDragLeave(leaveEvent);
      });

      // Now should not be dragging (counter = 0)
      expect(result.current.isDragging).toBe(false);
    });

    it('handleDragOver prevents default', () => {
      const { result } = renderHook(() => useImageUpload());
      const event = createMockDragEvent();

      act(() => {
        result.current.handleDragOver(event);
      });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // handleDrop Tests
  // ===========================================================================

  describe('handleDrop', () => {
    it('handles drop event with valid file', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');
      const event = createMockDragEvent([file]);

      // First enter to set dragging
      act(() => {
        result.current.handleDragEnter(event);
      });

      expect(result.current.isDragging).toBe(true);

      // Then drop
      act(() => {
        const validation = result.current.handleDrop(event);
        expect(validation?.valid).toBe(true);
      });

      expect(result.current.isDragging).toBe(false);
      expect(result.current.attachedImage).not.toBeNull();
      expect(result.current.attachedImage?.file).toBe(file);
      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
    });

    it('rejects invalid file on drop', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.gif', 'image/gif');
      const event = createMockDragEvent([file]);

      act(() => {
        const validation = result.current.handleDrop(event);
        expect(validation?.valid).toBe(false);
        expect(validation?.error).toBe('Please upload a PNG, JPG, or WebP image');
      });

      expect(result.current.attachedImage).toBeNull();
    });

    it('returns null when no files are dropped', () => {
      const { result } = renderHook(() => useImageUpload());
      const event = createMockDragEvent([]);

      act(() => {
        const validation = result.current.handleDrop(event);
        expect(validation).toBeNull();
      });

      expect(result.current.attachedImage).toBeNull();
    });

    it('only handles the first file when multiple files are dropped', () => {
      const { result } = renderHook(() => useImageUpload());
      const file1 = createMockFile('test1.png', 'image/png');
      const file2 = createMockFile('test2.png', 'image/png');
      const event = createMockDragEvent([file1, file2]);

      act(() => {
        result.current.handleDrop(event);
      });

      expect(result.current.attachedImage?.file).toBe(file1);
    });

    it('resets drag counter on drop', () => {
      const { result } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');
      const enterEvent = createMockDragEvent([file]);
      const dropEvent = createMockDragEvent([file]);
      const leaveEvent = createMockDragEvent();

      // Enter multiple times (simulating nested elements)
      act(() => {
        result.current.handleDragEnter(enterEvent);
        result.current.handleDragEnter(enterEvent);
      });

      // Drop
      act(() => {
        result.current.handleDrop(dropEvent);
      });

      expect(result.current.isDragging).toBe(false);

      // Subsequent leave should not cause issues
      act(() => {
        result.current.handleDragLeave(leaveEvent);
      });

      expect(result.current.isDragging).toBe(false);
    });
  });

  // ===========================================================================
  // Cleanup Tests
  // ===========================================================================

  describe('cleanup', () => {
    it('revokes preview URL on unmount', () => {
      const { result, unmount } = renderHook(() => useImageUpload());
      const file = createMockFile('test.png', 'image/png');

      act(() => {
        result.current.attachFile(file);
      });

      unmount();

      expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-preview-url');
    });
  });
});
