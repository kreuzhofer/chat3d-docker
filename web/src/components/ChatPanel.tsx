import { useRef, useEffect, useState, KeyboardEvent, ChangeEvent } from 'react';
import type { ChatMessage as ChatMessageType, StreamStatus } from '../types/chat';
import ChatMessage from './ChatMessage';

// =============================================================================
// Props Interface
// =============================================================================

export interface ChatPanelProps {
  messages: ChatMessageType[];
  status: StreamStatus;
  onSendMessage: (content: string) => void;
  onStartGeneration: (prompt: string, referenceUrl?: string) => void;
  onNewChat: () => void;
  disabled?: boolean;
}

// =============================================================================
// ChatPanel Component
// =============================================================================

/**
 * ChatPanel provides a scrollable chat interface with message list and input field.
 * 
 * Features:
 * - Scrollable message list with auto-scroll on new messages
 * - Input field with dynamic placeholder based on status
 * - Action button that changes between "Generate" and "Send"
 * - "New Chat" button in header
 * - Reference URL input (collapsible)
 * 
 * Requirements: 2.1-2.7, 5.1, 5.5
 */
export default function ChatPanel({
  messages,
  status,
  onSendMessage,
  onStartGeneration,
  onNewChat,
  disabled = false,
}: ChatPanelProps) {
  // State for input fields
  const [inputValue, setInputValue] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [showReferenceUrl, setShowReferenceUrl] = useState(false);

  // Ref for auto-scroll functionality
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Determine if generation is active (streaming or connecting)
  const isGenerating = status === 'streaming' || status === 'connecting';

  // Determine placeholder text based on status
  const getPlaceholderText = (): string => {
    if (isGenerating) {
      return 'Add a comment to guide the AI...'; // Requirement 5.5
    }
    return 'Describe the 3D model you want to create...';
  };

  // Determine action button text based on status
  const getActionButtonText = (): string => {
    if (status === 'connecting') {
      return 'Connecting...';
    }
    if (isGenerating) {
      return 'Send'; // Requirement 2.7
    }
    return 'Generate'; // Requirement 2.6
  };

  // Auto-scroll to bottom when new messages arrive (Requirement 2.2)
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  // Handle input change
  const handleInputChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
  };

  // Handle reference URL change
  const handleReferenceUrlChange = (e: ChangeEvent<HTMLInputElement>) => {
    setReferenceUrl(e.target.value);
  };

  // Handle form submission
  const handleSubmit = () => {
    const trimmedInput = inputValue.trim();
    if (!trimmedInput || disabled) return;

    if (isGenerating) {
      // Send steering message (Requirement 5.1)
      onSendMessage(trimmedInput);
    } else {
      // Start new generation
      const url = referenceUrl.trim() || undefined;
      onStartGeneration(trimmedInput, url);
    }

    // Clear input after submission
    setInputValue('');
  };

  // Handle Enter key press (Requirement 2.5)
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Handle New Chat button click
  const handleNewChat = () => {
    setInputValue('');
    setReferenceUrl('');
    setShowReferenceUrl(false);
    onNewChat();
  };

  // Toggle reference URL input visibility
  const toggleReferenceUrl = () => {
    setShowReferenceUrl(!showReferenceUrl);
  };

  // Determine if action button should be disabled
  const isActionDisabled = disabled || !inputValue.trim() || status === 'connecting';

  return (
    <div className="flex flex-col h-full bg-white rounded-lg shadow-sm border border-gray-200">
      {/* Header with New Chat button */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 flex-shrink-0">
        <h2 className="text-lg font-semibold text-gray-800">Chat</h2>
        <button
          onClick={handleNewChat}
          disabled={disabled}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Start new chat"
        >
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
              d="M12 4v16m8-8H4"
            />
          </svg>
          New Chat
        </button>
      </div>

      {/* Scrollable message list (Requirement 2.1) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
        role="log"
        aria-live="polite"
        aria-label="Chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-gray-500">
            <svg
              className="w-12 h-12 mb-4 text-gray-300"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
            <p className="text-sm">No messages yet</p>
            <p className="text-xs mt-1">Start by describing the 3D model you want to create</p>
          </div>
        ) : (
          messages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))
        )}
        {/* Invisible element for auto-scroll target */}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area (Requirements 2.3, 2.4) */}
      <div className="border-t border-gray-200 px-4 py-3 flex-shrink-0">
        {/* Collapsible reference URL input */}
        {!isGenerating && (
          <div className="mb-3">
            <button
              onClick={toggleReferenceUrl}
              className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 transition-colors"
              aria-expanded={showReferenceUrl}
              aria-controls="reference-url-input"
            >
              <svg
                className={`w-4 h-4 transition-transform ${showReferenceUrl ? 'rotate-90' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
              Reference URL (optional)
            </button>
            {showReferenceUrl && (
              <div id="reference-url-input" className="mt-2">
                <input
                  type="url"
                  value={referenceUrl}
                  onChange={handleReferenceUrlChange}
                  placeholder="https://example.com/reference-image.png"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  aria-label="Reference URL for model generation"
                  disabled={disabled}
                />
              </div>
            )}
          </div>
        )}

        {/* Main input and action button */}
        <div className="flex gap-2">
          <div className="flex-1 relative">
            <textarea
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder={getPlaceholderText()}
              disabled={disabled}
              rows={1}
              className="w-full px-4 py-2.5 pr-4 text-sm border border-gray-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:cursor-not-allowed"
              aria-label={isGenerating ? 'Steering message input' : 'Prompt input'}
              style={{ minHeight: '44px', maxHeight: '120px' }}
            />
          </div>
          <button
            onClick={handleSubmit}
            disabled={isActionDisabled}
            className={`px-4 py-2.5 text-sm font-medium rounded-lg transition-colors flex-shrink-0 ${
              isGenerating
                ? 'bg-green-600 hover:bg-green-700 text-white disabled:bg-green-300'
                : 'bg-blue-600 hover:bg-blue-700 text-white disabled:bg-blue-300'
            } disabled:cursor-not-allowed`}
            aria-label={isGenerating ? 'Send steering message' : 'Start generation'}
          >
            {getActionButtonText()}
          </button>
        </div>

        {/* Status indicator */}
        {status === 'streaming' && (
          <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
            <div className="flex gap-1">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }} />
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }} />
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
    </div>
  );
}
