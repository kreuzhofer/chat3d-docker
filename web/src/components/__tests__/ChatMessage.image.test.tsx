/**
 * ChatMessage Image Unit Tests
 *
 * Example-based unit tests for the ChatMessage component rendering user messages
 * with attached reference images.
 *
 * Requirements: 3.3
 */

import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import ChatMessage from '../ChatMessage';
import type { UserMessage } from '../../types/chat';

// Cleanup after each test to prevent DOM accumulation
afterEach(() => {
  cleanup();
});

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create a user message with optional imageUrl
 */
function createUserMessage(overrides: Partial<UserMessage> = {}): UserMessage {
  return {
    id: 'test-message-id',
    type: 'user',
    timestamp: new Date('2024-01-15T10:30:00Z'),
    content: 'Create a 3D model of a cube',
    status: 'sent',
    ...overrides,
  };
}

// =============================================================================
// Unit Tests
// =============================================================================

describe('ChatMessage with image', () => {
  // ===========================================================================
  // User Message with Image Renders img Element (Requirement 3.3)
  // ===========================================================================

  describe('user message with image renders img element', () => {
    it('renders an img element when imageUrl is provided', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-image-id',
      });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toBeInTheDocument();
      expect(imgElement.tagName).toBe('IMG');
    });

    it('does not render an img element when imageUrl is not provided', () => {
      const message = createUserMessage({
        imageUrl: undefined,
      });

      render(<ChatMessage message={message} />);

      expect(screen.queryByTestId('user-message-image')).not.toBeInTheDocument();
    });

    it('does not render an img element when imageUrl is empty string', () => {
      const message = createUserMessage({
        imageUrl: '',
      });

      render(<ChatMessage message={message} />);

      // Empty string is falsy, so no image should render
      expect(screen.queryByTestId('user-message-image')).not.toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Image src Matches imageUrl (Requirement 3.3)
  // ===========================================================================

  describe('image src matches imageUrl', () => {
    it('sets img src to the provided imageUrl', () => {
      const imageUrl = '/api/upload/image/abc123';
      const message = createUserMessage({ imageUrl });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toHaveAttribute('src', imageUrl);
    });

    it('correctly handles different imageUrl formats', () => {
      const testUrls = [
        '/api/upload/image/uuid-format-id',
        '/api/upload/image/12345',
        'http://localhost:3000/api/upload/image/test',
        'https://example.com/images/reference.png',
      ];

      testUrls.forEach((imageUrl) => {
        cleanup();
        const message = createUserMessage({ imageUrl });

        render(<ChatMessage message={message} />);

        const imgElement = screen.getByTestId('user-message-image');
        expect(imgElement).toHaveAttribute('src', imageUrl);
      });
    });
  });

  // ===========================================================================
  // Message Content Displayed Alongside Image (Requirement 3.3)
  // ===========================================================================

  describe('message content displayed alongside image', () => {
    it('displays message content when image is present', () => {
      const message = createUserMessage({
        content: 'Create a 3D model based on this reference',
        imageUrl: '/api/upload/image/test-id',
      });

      render(<ChatMessage message={message} />);

      expect(screen.getByText('Create a 3D model based on this reference')).toBeInTheDocument();
    });

    it('displays both image and content in the same message', () => {
      const message = createUserMessage({
        content: 'Here is my reference image',
        imageUrl: '/api/upload/image/test-id',
      });

      const { container } = render(<ChatMessage message={message} />);

      // Both should be present
      expect(screen.getByTestId('user-message-image')).toBeInTheDocument();
      expect(screen.getByText('Here is my reference image')).toBeInTheDocument();

      // Both should be within the same message container
      const messageContainer = container.querySelector('.max-w-\\[80\\%\\]');
      expect(messageContainer).toContainElement(screen.getByTestId('user-message-image'));
      expect(messageContainer).toHaveTextContent('Here is my reference image');
    });

    it('displays content without image when no imageUrl', () => {
      const message = createUserMessage({
        content: 'Just a text message',
        imageUrl: undefined,
      });

      render(<ChatMessage message={message} />);

      expect(screen.getByText('Just a text message')).toBeInTheDocument();
      expect(screen.queryByTestId('user-message-image')).not.toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Image Styling and Accessibility (Requirement 3.3)
  // ===========================================================================

  describe('image styling and accessibility', () => {
    it('has appropriate alt text for accessibility', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
      });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toHaveAttribute('alt', 'Reference image');
    });

    it('has size constraints for proper display', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
      });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toHaveClass('max-w-[200px]');
      expect(imgElement).toHaveClass('max-h-[200px]');
    });

    it('has rounded corners styling', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
      });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toHaveClass('rounded-lg');
    });

    it('has object-cover for proper aspect ratio', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
      });

      render(<ChatMessage message={message} />);

      const imgElement = screen.getByTestId('user-message-image');
      expect(imgElement).toHaveClass('object-cover');
    });
  });

  // ===========================================================================
  // Image Position in Message Layout (Requirement 3.3)
  // ===========================================================================

  describe('image position in message layout', () => {
    it('image appears before the text bubble', () => {
      const message = createUserMessage({
        content: 'Text content',
        imageUrl: '/api/upload/image/test-id',
      });

      const { container } = render(<ChatMessage message={message} />);

      const messageContainer = container.querySelector('.max-w-\\[80\\%\\]');
      expect(messageContainer).not.toBeNull();

      const children = messageContainer!.children;
      expect(children.length).toBeGreaterThanOrEqual(2);

      // First child should contain the image
      const firstChild = children[0];
      expect(firstChild.querySelector('img[data-testid="user-message-image"]')).not.toBeNull();

      // Second child should be the text bubble with blue background
      const secondChild = children[1];
      expect(secondChild).toHaveClass('bg-blue-600');
    });

    it('maintains right-aligned styling for user messages with images', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
      });

      const { container } = render(<ChatMessage message={message} />);

      const rightAlignedElement = container.querySelector('.justify-end');
      expect(rightAlignedElement).not.toBeNull();
    });

    it('maintains blue bubble styling for text content', () => {
      const message = createUserMessage({
        content: 'Test message',
        imageUrl: '/api/upload/image/test-id',
      });

      const { container } = render(<ChatMessage message={message} />);

      const blueBubble = container.querySelector('.bg-blue-600');
      expect(blueBubble).not.toBeNull();
      expect(blueBubble).toHaveTextContent('Test message');
    });
  });

  // ===========================================================================
  // Message Status with Image (Requirement 3.3)
  // ===========================================================================

  describe('message status with image', () => {
    it('displays sending status with image', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
        status: 'sending',
      });

      render(<ChatMessage message={message} />);

      expect(screen.getByTestId('user-message-image')).toBeInTheDocument();
      expect(screen.getByText('Sending...')).toBeInTheDocument();
    });

    it('displays sent status with image', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
        status: 'sent',
      });

      render(<ChatMessage message={message} />);

      expect(screen.getByTestId('user-message-image')).toBeInTheDocument();
      // Sent status doesn't show explicit text, just timestamp
      expect(screen.queryByText('Sending...')).not.toBeInTheDocument();
      expect(screen.queryByText('Failed to send')).not.toBeInTheDocument();
    });

    it('displays error status with image', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
        status: 'error',
      });

      render(<ChatMessage message={message} />);

      expect(screen.getByTestId('user-message-image')).toBeInTheDocument();
      expect(screen.getByText('Failed to send')).toBeInTheDocument();
    });
  });

  // ===========================================================================
  // Timestamp Display with Image (Requirement 3.3)
  // ===========================================================================

  describe('timestamp display with image', () => {
    it('displays timestamp for message with image', () => {
      const message = createUserMessage({
        imageUrl: '/api/upload/image/test-id',
        timestamp: new Date('2024-01-15T14:30:00Z'),
      });

      render(<ChatMessage message={message} />);

      // The timestamp should be formatted and displayed
      // Note: exact format depends on locale, so we check for presence
      const timestampElement = document.querySelector('.text-xs.text-gray-400');
      expect(timestampElement).not.toBeNull();
    });
  });
});
