import { useRef, useEffect } from 'react';
import type { ChatMessage as ChatMessageType, StreamStatus } from '../types/chat';
import ChatMessage from './ChatMessage';
import ChatInput from './ChatInput';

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
 * - ChatInput component with image upload support
 * - Action button that changes between "Generate" and "Send"
 * - "New Chat" button in header
 * 
 * Requirements: 2.1-2.7, 3.1, 3.2, 5.1, 5.5
 */
export default function ChatPanel({
  messages,
  status,
  onSendMessage,
  onStartGeneration,
  onNewChat,
  disabled = false,
}: ChatPanelProps) {
  // Ref for auto-scroll functionality
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages arrive (Requirement 2.2)
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  // Handle New Chat button click
  const handleNewChat = () => {
    onNewChat();
  };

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

      {/* Input area with image upload support (Requirements 2.3, 2.4, 3.1, 3.2) */}
      <div className="border-t border-gray-200 px-4 py-3 flex-shrink-0">
        <ChatInput
          onSendMessage={onSendMessage}
          onStartGeneration={onStartGeneration}
          status={status}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
