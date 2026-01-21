/**
 * ChatInput Property Tests
 *
 * Property-based tests for the ChatInput component's drag-and-drop functionality.
 * Tests that the drop zone indicator appears during drag events and disappears when drag leaves.
 *
 * Feature: image-upload, Property 3: Drop Zone Indicator on Drag
 * **Validates: Requirements 1.1**
 *
 * @see Requirements 1.1
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fc from 'fast-check';
import { render, cleanup, fireEvent } from '@testing-library/react';
import ChatInput from '../ChatInput';
import type { StreamStatus } from '../../types/chat';

// =============================================================================
// Mocks
// =============================================================================

// Mock the API client for uploadImage
vi.mock('../../api/client', () => ({
  api: {
    uploadImage: vi.fn(() => Promise.resolve({
      id: 'mock-id',
      url: 'http://localhost/api/upload/image/mock-id',
      filename: 'test.png',
      mimeType: 'image/png',
      size: 1024,
    })),
  },
}));

// Mock URL.createObjectURL for preview URLs
const mockCreateObjectURL = vi.fn(() => 'blob:mock-url');
const mockRevokeObjectURL = vi.fn();

vi.stubGlobal('URL', {
  ...URL,
  createObjectURL: mockCreateObjectURL,
  revokeObjectURL: mockRevokeObjectURL,
});

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// =============================================================================
// Test Data Generators (Arbitraries)
// =============================================================================

/**
 * Generate valid stream status values for idle states (when attach button is visible)
 */
const idleStreamStatusArbitrary: fc.Arbitrary<StreamStatus> = fc.constantFrom(
  'idle',
  'complete',
  'error'
);

/**
 * Generate all valid stream status values
 */
const allStreamStatusArbitrary: fc.Arbitrary<StreamStatus> = fc.constantFrom(
  'idle',
  'connecting',
  'streaming',
  'complete',
  'error'
);

/**
 * Generate valid MIME types for drag events
 */
const validMimeTypeArbitrary = fc.constantFrom(
  'image/png',
  'image/jpeg',
  'image/webp'
);

/**
 * Create a mock DataTransfer object for drag events
 * @param mimeType - The MIME type of the file being dragged
 */
function createMockDataTransfer(mimeType: string): DataTransfer {
  return {
    items: [{ kind: 'file', type: mimeType }] as unknown as DataTransferItemList,
    files: [] as unknown as FileList,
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
 * Create a drag event with the specified type and data transfer
 */
function createDragEvent(type: string, dataTransfer: DataTransfer): Partial<React.DragEvent> {
  return {
    type,
    dataTransfer,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
}

// =============================================================================
// Property Tests
// =============================================================================

describe('ChatInput property tests', () => {
  describe('Property 3: Drop Zone Indicator on Drag', () => {
    /**
     * Feature: image-upload, Property 3: Drop Zone Indicator on Drag
     * **Validates: Requirements 1.1**
     *
     * For any drag event over the ChatInput component, the component SHALL
     * display a visual drop zone indicator while dragging is active.
     */

    it('shows drop zone overlay when dragEnter event fires with files', () => {
      fc.assert(
        fc.property(
          allStreamStatusArbitrary,
          validMimeTypeArbitrary,
          (status, mimeType) => {
            cleanup();

            const mockOnSendMessage = vi.fn();
            const mockOnStartGeneration = vi.fn();

            const { container, queryByTestId } = render(
              <ChatInput
                onSendMessage={mockOnSendMessage}
                onStartGeneration={mockOnStartGeneration}
                status={status}
              />
            );

            // Get the main container div (the one with drag handlers)
            const inputContainer = container.firstChild as HTMLElement;
            expect(inputContainer).not.toBeNull();

            // Initially, drop zone should not be visible
            expect(queryByTestId('drop-zone-overlay')).toBeNull();

            // Create a drag event with files
            const dataTransfer = createMockDataTransfer(mimeType);

            // Fire dragEnter event
            fireEvent.dragEnter(inputContainer, { dataTransfer });

            // After dragEnter, the drop zone overlay should be visible
            const dropZone = queryByTestId('drop-zone-overlay');
            expect(dropZone).not.toBeNull();
            
            // Verify the drop zone has the expected visual styling
            expect(dropZone!.className).toContain('absolute');
            expect(dropZone!.className).toContain('inset-0');
            expect(dropZone!.className).toContain('bg-blue-50');
            expect(dropZone!.className).toContain('border-dashed');
            expect(dropZone!.className).toContain('border-blue-400');
          }
        ),
        { numRuns: 3 }
      );
    });

    it('drop zone contains helpful instructional text', () => {
      fc.assert(
        fc.property(
          allStreamStatusArbitrary,
          validMimeTypeArbitrary,
          (status, mimeType) => {
            cleanup();

            const mockOnSendMessage = vi.fn();
            const mockOnStartGeneration = vi.fn();

            const { container, queryByTestId } = render(
              <ChatInput
                onSendMessage={mockOnSendMessage}
                onStartGeneration={mockOnStartGeneration}
                status={status}
              />
            );

            const inputContainer = container.firstChild as HTMLElement;
            const dataTransfer = createMockDataTransfer(mimeType);

            // Fire dragEnter to show the drop zone
            fireEvent.dragEnter(inputContainer, { dataTransfer });

            const dropZone = queryByTestId('drop-zone-overlay');
            expect(dropZone).not.toBeNull();

            // Verify it contains helpful instructional text
            expect(dropZone!.textContent).toContain('Drop image here');
            expect(dropZone!.textContent).toContain('PNG, JPG, or WebP');
            expect(dropZone!.textContent).toContain('10MB');
          }
        ),
        { numRuns: 3 }
      );
    });

    it('hides drop zone overlay when dragLeave event fires', () => {
      fc.assert(
        fc.property(
          allStreamStatusArbitrary,
          validMimeTypeArbitrary,
          (status, mimeType) => {
            cleanup();

            const mockOnSendMessage = vi.fn();
            const mockOnStartGeneration = vi.fn();

            const { container, queryByTestId } = render(
              <ChatInput
                onSendMessage={mockOnSendMessage}
                onStartGeneration={mockOnStartGeneration}
                status={status}
              />
            );

            const inputContainer = container.firstChild as HTMLElement;
            const dataTransfer = createMockDataTransfer(mimeType);

            // Fire dragEnter to show the drop zone
            fireEvent.dragEnter(inputContainer, { dataTransfer });
            expect(queryByTestId('drop-zone-overlay')).not.toBeNull();

            // Fire dragLeave to hide the drop zone
            fireEvent.dragLeave(inputContainer, { dataTransfer });

            // After dragLeave, the drop zone overlay should be hidden
            expect(queryByTestId('drop-zone-overlay')).toBeNull();
          }
        ),
        { numRuns: 3 }
      );
    });

    it('drop zone remains visible during dragOver events', () => {
      fc.assert(
        fc.property(
          allStreamStatusArbitrary,
          validMimeTypeArbitrary,
          fc.integer({ min: 1, max: 5 }), // Number of dragOver events to fire
          (status, mimeType, dragOverCount) => {
            cleanup();

            const mockOnSendMessage = vi.fn();
            const mockOnStartGeneration = vi.fn();

            const { container, queryByTestId } = render(
              <ChatInput
                onSendMessage={mockOnSendMessage}
                onStartGeneration={mockOnStartGeneration}
                status={status}
              />
            );

            const inputContainer = container.firstChild as HTMLElement;
            const dataTransfer = createMockDataTransfer(mimeType);

            // Fire dragEnter to show the drop zone
            fireEvent.dragEnter(inputContainer, { dataTransfer });
            expect(queryByTestId('drop-zone-overlay')).not.toBeNull();

            // Fire multiple dragOver events (simulating mouse movement while dragging)
            for (let i = 0; i < dragOverCount; i++) {
              fireEvent.dragOver(inputContainer, { dataTransfer });
            }

            // Drop zone should still be visible after dragOver events
            expect(queryByTestId('drop-zone-overlay')).not.toBeNull();
          }
        ),
        { numRuns: 3 }
      );
    });

    it('hides drop zone overlay after drop event', () => {
      fc.assert(
        fc.property(
          allStreamStatusArbitrary,
          validMimeTypeArbitrary,
          (status, mimeType) => {
            cleanup();

            const mockOnSendMessage = vi.fn();
            const mockOnStartGeneration = vi.fn();

            const { container, queryByTestId } = render(
              <ChatInput
                onSendMessage={mockOnSendMessage}
                onStartGeneration={mockOnStartGeneration}
                status={status}
              />
            );

            const inputContainer = container.firstChild as HTMLElement;
            
            // Create a mock file for the drop event
            const mockFile = new File(['test'], 'test.png', { type: mimeType });
            const dataTransfer = {
              ...createMockDataTransfer(mimeType),
              files: [mockFile] as unknown as FileList,
            } as unknown as DataTransfer;

            // Fire dragEnter to show the drop zone
            fireEvent.dragEnter(inputContainer, { dataTransfer });
            expect(queryByTestId('drop-zone-overlay')).not.toBeNull();

            // Fire drop event
            fireEvent.drop(inputContainer, { dataTransfer });

            // After drop, the drop zone overlay should be hidden
            expect(queryByTestId('drop-zone-overlay')).toBeNull();
          }
        ),
        { numRuns: 3 }
      );
    });
  });
});
