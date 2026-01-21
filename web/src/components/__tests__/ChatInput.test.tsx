/**
 * ChatInput Component Unit Tests
 *
 * Example-based unit tests for the ChatInput component that provides
 * chat input with image upload support via drag-and-drop and file picker.
 *
 * Requirements: 1.1, 1.2, 1.3, 1.6, 1.7, 3.1, 3.2
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ChatInput from '../ChatInput';
import type { StreamStatus } from '../../types/chat';

// =============================================================================
// Mocks
// =============================================================================

// Mock the API client
const mockUploadImage = vi.fn();
vi.mock('../../api/client', () => ({
  api: {
    uploadImage: (...args: unknown[]) => mockUploadImage(...args),
  },
}));

// Mock URL.createObjectURL and URL.revokeObjectURL
const mockCreateObjectURL = vi.fn(() => 'blob:mock-preview-url');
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
 * Create a mock DataTransfer object for drag events
 */
function createMockDataTransfer(files: File[] = []): DataTransfer {
  return {
    files: files as unknown as FileList,
    items: files.map((f) => ({ kind: 'file', type: f.type })) as unknown as DataTransferItemList,
    types: ['Files'],
    dropEffect: 'none',
    effectAllowed: 'all',
    getData: vi.fn(() => ''),
    setData: vi.fn(),
    clearData: vi.fn(),
    setDragImage: vi.fn(),
  } as unknown as DataTransfer;
}

/**
 * Default props for ChatInput
 */
const defaultProps = {
  onSendMessage: vi.fn(),
  onStartGeneration: vi.fn(),
  status: 'idle' as StreamStatus,
};

// =============================================================================
// Test Setup
// =============================================================================

describe('ChatInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Set up URL mocks
    global.URL.createObjectURL = mockCreateObjectURL;
    global.URL.revokeObjectURL = mockRevokeObjectURL;

    // Default mock for uploadImage
    mockUploadImage.mockResolvedValue({
      id: 'mock-image-id',
      url: 'http://localhost/api/upload/image/mock-image-id',
      filename: 'test.png',
      mimeType: 'image/png',
      size: 1024,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // Attach Button Tests (Requirement 1.3)
  // ===========================================================================

  describe('attach button', () => {
    it('renders attach button when not generating', () => {
      render(<ChatInput {...defaultProps} status="idle" />);

      const attachButton = screen.getByTestId('attach-button');
      expect(attachButton).toBeInTheDocument();
      expect(attachButton).toHaveAttribute('aria-label', 'Attach reference image');
    });

    it('hides attach button when generating', () => {
      render(<ChatInput {...defaultProps} status="streaming" />);

      expect(screen.queryByTestId('attach-button')).not.toBeInTheDocument();
    });

    it('hides attach button when connecting', () => {
      render(<ChatInput {...defaultProps} status="connecting" />);

      expect(screen.queryByTestId('attach-button')).not.toBeInTheDocument();
    });

    it('opens file picker when attach button is clicked', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const clickSpy = vi.spyOn(fileInput, 'click');

      const attachButton = screen.getByTestId('attach-button');
      fireEvent.click(attachButton);

      expect(clickSpy).toHaveBeenCalled();
    });

    it('disables attach button when image is already attached', async () => {
      render(<ChatInput {...defaultProps} />);

      // Attach an image via file input
      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      const attachButton = screen.getByTestId('attach-button');
      expect(attachButton).toBeDisabled();
    });
  });

  // ===========================================================================
  // Drop Zone Tests (Requirement 1.1)
  // ===========================================================================

  describe('drop zone', () => {
    it('shows drop zone overlay on drag enter', () => {
      const { container } = render(<ChatInput {...defaultProps} />);

      const inputContainer = container.firstChild as HTMLElement;
      const file = createMockFile('test.png', 'image/png');
      const dataTransfer = createMockDataTransfer([file]);

      fireEvent.dragEnter(inputContainer, { dataTransfer });

      expect(screen.getByTestId('drop-zone-overlay')).toBeInTheDocument();
    });

    it('hides drop zone overlay on drag leave', () => {
      const { container } = render(<ChatInput {...defaultProps} />);

      const inputContainer = container.firstChild as HTMLElement;
      const file = createMockFile('test.png', 'image/png');
      const dataTransfer = createMockDataTransfer([file]);

      fireEvent.dragEnter(inputContainer, { dataTransfer });
      expect(screen.getByTestId('drop-zone-overlay')).toBeInTheDocument();

      fireEvent.dragLeave(inputContainer, { dataTransfer });
      expect(screen.queryByTestId('drop-zone-overlay')).not.toBeInTheDocument();
    });

    it('drop zone contains instructional text', () => {
      const { container } = render(<ChatInput {...defaultProps} />);

      const inputContainer = container.firstChild as HTMLElement;
      const file = createMockFile('test.png', 'image/png');
      const dataTransfer = createMockDataTransfer([file]);

      fireEvent.dragEnter(inputContainer, { dataTransfer });

      const dropZone = screen.getByTestId('drop-zone-overlay');
      expect(dropZone).toHaveTextContent('Drop image here');
      expect(dropZone).toHaveTextContent('PNG, JPG, or WebP');
    });

    it('accepts dropped valid image file', async () => {
      const { container } = render(<ChatInput {...defaultProps} />);

      const inputContainer = container.firstChild as HTMLElement;
      const file = createMockFile('test.png', 'image/png');
      const dataTransfer = createMockDataTransfer([file]);

      fireEvent.dragEnter(inputContainer, { dataTransfer });
      fireEvent.drop(inputContainer, { dataTransfer });

      // Preview should be displayed
      await waitFor(() => {
        expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();
      });
    });
  });

  // ===========================================================================
  // Preview Display Tests (Requirement 1.2, 1.4)
  // ===========================================================================

  describe('preview display', () => {
    it('displays preview thumbnail when image is attached via file picker', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();
      expect(screen.getByTestId('preview-thumbnail')).toHaveAttribute('src', 'blob:mock-preview-url');
    });

    it('displays file name in preview area', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('my-reference.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByText('my-reference.png')).toBeInTheDocument();
    });

    it('displays file size in preview area', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png', 2048);

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    });

    it('displays preview for dropped image', async () => {
      const { container } = render(<ChatInput {...defaultProps} />);

      const inputContainer = container.firstChild as HTMLElement;
      const file = createMockFile('dropped.png', 'image/png');
      const dataTransfer = createMockDataTransfer([file]);

      fireEvent.dragEnter(inputContainer, { dataTransfer });
      fireEvent.drop(inputContainer, { dataTransfer });

      await waitFor(() => {
        expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();
      });
    });
  });

  // ===========================================================================
  // Remove Button Tests (Requirement 1.6, 1.7)
  // ===========================================================================

  describe('remove button', () => {
    it('shows remove button when image is attached', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByTestId('remove-image-button')).toBeInTheDocument();
      expect(screen.getByTestId('remove-image-button')).toHaveAttribute('aria-label', 'Remove attached image');
    });

    it('clears preview when remove button is clicked', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();

      const removeButton = screen.getByTestId('remove-image-button');
      fireEvent.click(removeButton);

      expect(screen.queryByTestId('preview-thumbnail')).not.toBeInTheDocument();
    });

    it('allows new image to be attached after removal', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const file1 = createMockFile('first.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file1] } });
      });

      // Remove the image
      const removeButton = screen.getByTestId('remove-image-button');
      fireEvent.click(removeButton);

      // Attach button should be enabled again
      const attachButton = screen.getByTestId('attach-button');
      expect(attachButton).not.toBeDisabled();

      // Attach a new image
      const file2 = createMockFile('second.png', 'image/png');
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file2] } });
      });

      expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();
      expect(screen.getByText('second.png')).toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Upload Before Generation Tests (Requirement 3.1, 3.2)
  // ===========================================================================

  describe('upload before generation', () => {
    it('uploads image before starting generation', async () => {
      const onStartGeneration = vi.fn();
      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      // Attach an image
      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      // Enter a prompt
      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a 3D model' } });

      // Click generate
      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      // Wait for upload to be called
      await waitFor(() => {
        expect(mockUploadImage).toHaveBeenCalledWith(file);
      });
    });

    it('passes referenceUrl to onStartGeneration after upload', async () => {
      const onStartGeneration = vi.fn();
      mockUploadImage.mockResolvedValue({
        id: 'uploaded-id',
        url: 'http://localhost/api/upload/image/uploaded-id',
        filename: 'test.png',
        mimeType: 'image/png',
        size: 1024,
      });

      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      // Attach an image
      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      // Enter a prompt
      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a 3D model' } });

      // Click generate
      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      // Wait for onStartGeneration to be called with referenceUrl
      await waitFor(() => {
        expect(onStartGeneration).toHaveBeenCalledWith(
          'Create a 3D model',
          'http://localhost/api/upload/image/uploaded-id'
        );
      });
    });

    it('starts generation without referenceUrl when no image attached', async () => {
      const onStartGeneration = vi.fn();
      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      // Enter a prompt without attaching an image
      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a simple cube' } });

      // Click generate
      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      await waitFor(() => {
        expect(onStartGeneration).toHaveBeenCalledWith('Create a simple cube', undefined);
      });

      // Upload should not have been called
      expect(mockUploadImage).not.toHaveBeenCalled();
    });

    it('clears image after successful generation start', async () => {
      const onStartGeneration = vi.fn();
      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      // Attach an image
      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      expect(screen.getByTestId('preview-thumbnail')).toBeInTheDocument();

      // Enter a prompt and generate
      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a 3D model' } });

      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      // Wait for generation to start and image to be cleared
      await waitFor(() => {
        expect(screen.queryByTestId('preview-thumbnail')).not.toBeInTheDocument();
      });
    });
  });

  // ===========================================================================
  // Error Display Tests (Requirement 1.5)
  // ===========================================================================

  describe('error display', () => {
    it('shows error for invalid file type', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const invalidFile = createMockFile('test.gif', 'image/gif');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [invalidFile] } });
      });

      expect(screen.getByTestId('validation-error')).toBeInTheDocument();
      expect(screen.getByTestId('validation-error')).toHaveTextContent('Please upload a PNG, JPG, or WebP image');
    });

    it('shows error for file exceeding size limit', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');
      const largeFile = createMockFile('large.png', 'image/png', 11 * 1024 * 1024);

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [largeFile] } });
      });

      expect(screen.getByTestId('validation-error')).toBeInTheDocument();
      expect(screen.getByTestId('validation-error')).toHaveTextContent('File size must be under 10MB');
    });

    it('shows error when upload fails', async () => {
      mockUploadImage.mockRejectedValue(new Error('Network error'));

      render(<ChatInput {...defaultProps} />);

      // Attach an image
      const fileInput = screen.getByTestId('file-input');
      const file = createMockFile('test.png', 'image/png');

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      // Enter a prompt and try to generate
      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a 3D model' } });

      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      // Wait for error to be displayed
      await waitFor(() => {
        expect(screen.getByTestId('validation-error')).toBeInTheDocument();
        expect(screen.getByTestId('validation-error')).toHaveTextContent('Failed to upload image');
      });
    });

    it('clears error when valid file is attached', async () => {
      render(<ChatInput {...defaultProps} />);

      const fileInput = screen.getByTestId('file-input');

      // First attach an invalid file
      const invalidFile = createMockFile('test.gif', 'image/gif');
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [invalidFile] } });
      });

      expect(screen.getByTestId('validation-error')).toBeInTheDocument();

      // Then attach a valid file
      const validFile = createMockFile('test.png', 'image/png');
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [validFile] } });
      });

      expect(screen.queryByTestId('validation-error')).not.toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Action Button State Tests
  // ===========================================================================

  describe('action button state', () => {
    it('shows "Generate" when idle', () => {
      render(<ChatInput {...defaultProps} status="idle" />);

      expect(screen.getByTestId('action-button')).toHaveTextContent('Generate');
    });

    it('shows "Connecting..." when connecting', () => {
      render(<ChatInput {...defaultProps} status="connecting" />);

      expect(screen.getByTestId('action-button')).toHaveTextContent('Connecting...');
    });

    it('shows "Send" when streaming', () => {
      render(<ChatInput {...defaultProps} status="streaming" />);

      expect(screen.getByTestId('action-button')).toHaveTextContent('Send');
    });

    it('disables action button when input is empty', () => {
      render(<ChatInput {...defaultProps} />);

      expect(screen.getByTestId('action-button')).toBeDisabled();
    });

    it('enables action button when input has text', () => {
      render(<ChatInput {...defaultProps} />);

      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Hello' } });

      expect(screen.getByTestId('action-button')).not.toBeDisabled();
    });
  });

  // ===========================================================================
  // Keyboard Interaction Tests
  // ===========================================================================

  describe('keyboard interaction', () => {
    it('submits on Enter key press', async () => {
      const onStartGeneration = vi.fn();
      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Create a cube' } });
      fireEvent.keyDown(promptInput, { key: 'Enter', code: 'Enter' });

      await waitFor(() => {
        expect(onStartGeneration).toHaveBeenCalledWith('Create a cube', undefined);
      });
    });

    it('does not submit on Shift+Enter', () => {
      const onStartGeneration = vi.fn();
      render(<ChatInput {...defaultProps} onStartGeneration={onStartGeneration} />);

      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Line 1' } });
      fireEvent.keyDown(promptInput, { key: 'Enter', code: 'Enter', shiftKey: true });

      expect(onStartGeneration).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Steering Message Tests
  // ===========================================================================

  describe('steering messages', () => {
    it('sends steering message when streaming', () => {
      const onSendMessage = vi.fn();
      render(<ChatInput {...defaultProps} onSendMessage={onSendMessage} status="streaming" />);

      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Make it bigger' } });

      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      expect(onSendMessage).toHaveBeenCalledWith('Make it bigger');
    });

    it('clears input after sending steering message', () => {
      const onSendMessage = vi.fn();
      render(<ChatInput {...defaultProps} onSendMessage={onSendMessage} status="streaming" />);

      const promptInput = screen.getByTestId('prompt-input');
      fireEvent.change(promptInput, { target: { value: 'Make it bigger' } });

      const actionButton = screen.getByTestId('action-button');
      fireEvent.click(actionButton);

      expect(promptInput).toHaveValue('');
    });
  });
});
