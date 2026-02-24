import type {
  ChatMessage as ChatMessageType,
  UserMessage,
  ThinkingMessage,
  ToolCallMessage,
  IterationMessage,
  ImageMessage,
  CodeMessage,
  PreviewImageMessage,
  AgentQuestionMessage,
  CompleteMessage,
  ErrorMessage,
} from '../types/chat';

// =============================================================================
// Constants
// =============================================================================

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

// =============================================================================
// Props Interface
// =============================================================================

export interface ChatMessageProps {
  message: ChatMessageType;
  onImageClick?: (content: string) => void;
  onCodeCopy?: (code: string) => void;
}

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Format timestamp for display
 */
function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Format JSON for display in tool calls
 */
function formatToolInput(input: Record<string, unknown>): string {
  try {
    return JSON.stringify(input, null, 2);
  } catch {
    return String(input);
  }
}

/**
 * Resolve image URL - prepends API_URL for relative paths
 */
function resolveImageUrl(url: string): string {
  // If it's a relative path starting with /api/, prepend the API URL
  if (url.startsWith('/api/')) {
    return `${API_URL}${url}`;
  }
  // Otherwise return as-is (full URL or blob URL)
  return url;
}

// =============================================================================
// Sub-Components for Each Message Type
// =============================================================================

/**
 * User message - right-aligned blue bubble
 */
function UserMessageBubble({ message }: { message: UserMessage }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[80%]">
        {/* Reference image if present (Requirement 3.3) */}
        {message.imageUrl && (
          <div className="mb-2 flex justify-end">
            <img
              src={resolveImageUrl(message.imageUrl)}
              alt="Reference image"
              className="max-w-[200px] max-h-[200px] object-cover rounded-lg border border-blue-300"
              data-testid="user-message-image"
            />
          </div>
        )}
        <div className="bg-blue-600 text-white px-4 py-2 rounded-lg rounded-br-sm">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
        <div className="flex justify-end items-center gap-2 mt-1">
          {message.status === 'sending' && (
            <span className="text-xs text-gray-400">Sending...</span>
          )}
          {message.status === 'error' && (
            <span className="text-xs text-red-500">Failed to send</span>
          )}
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Agent thinking message - left-aligned gray bubble with italic text
 */
function ThinkingMessageBubble({ message }: { message: ThinkingMessage }) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[80%]">
        <div className="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg rounded-bl-sm">
          <p className="italic whitespace-pre-wrap break-words">{message.content}</p>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Tool call message - left-aligned with tool icon and formatted input
 */
function ToolCallMessageCard({ message }: { message: ToolCallMessage }) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[85%]">
        <div className="bg-gray-50 border border-gray-200 rounded-lg overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 border-b border-gray-200">
            <svg
              className="w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
            <span className="text-sm font-medium text-gray-700">{message.tool}</span>
          </div>
          <pre className="px-3 py-2 text-xs text-gray-600 overflow-x-auto max-h-32 overflow-y-auto">
            <code>{formatToolInput(message.input)}</code>
          </pre>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Iteration message - progress card showing iteration number, score, validation status
 */
function IterationMessageCard({ message }: { message: IterationMessage }) {
  const progressPercent = (message.iteration / message.maxIterations) * 100;

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] w-full">
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-gray-700">
                Iteration {message.iteration}/{message.maxIterations}
              </span>
              {message.score !== undefined && (
                <span className="text-sm font-medium text-blue-600">
                  Score: {message.score}/10
                </span>
              )}
            </div>
            {/* Progress bar */}
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
                role="progressbar"
                aria-valuenow={message.iteration}
                aria-valuemin={1}
                aria-valuemax={message.maxIterations}
              />
            </div>
          </div>
          {/* Validation status */}
          <div className="px-4 py-2 flex items-center gap-2">
            {message.validation.success ? (
              <>
                <svg
                  className="w-4 h-4 text-green-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                <span className="text-sm text-green-600">Validation passed</span>
              </>
            ) : (
              <>
                <svg
                  className="w-4 h-4 text-red-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
                <span className="text-sm text-red-600">
                  {message.validation.error || 'Validation failed'}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Image message - inline image with click-to-expand
 */
function ImageMessageCard({
  message,
  onImageClick,
}: {
  message: ImageMessage;
  onImageClick?: (content: string) => void;
}) {
  const handleClick = () => {
    if (onImageClick) {
      onImageClick(message.content);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%]">
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
          <div className="px-3 py-2 bg-gray-50 border-b border-gray-200">
            <span className="text-xs font-medium text-gray-500 uppercase">
              {message.angle} view
            </span>
          </div>
          <div
            className={`p-2 ${onImageClick ? 'cursor-pointer hover:bg-gray-50' : ''}`}
            onClick={onImageClick ? handleClick : undefined}
            onKeyDown={onImageClick ? handleKeyDown : undefined}
            role={onImageClick ? 'button' : undefined}
            tabIndex={onImageClick ? 0 : undefined}
            aria-label={onImageClick ? `View ${message.angle} image fullscreen` : undefined}
          >
            <img
              src={`data:image/png;base64,${message.content}`}
              alt={`Rendered ${message.angle} view`}
              className="max-w-full h-auto rounded"
              loading="lazy"
            />
          </div>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Preview image message - agent-generated preview image shown during generation
 */
function PreviewImageMessageCard({
  message,
  onImageClick,
}: {
  message: PreviewImageMessage;
  onImageClick?: (content: string) => void;
}) {
  const handleClick = () => {
    if (onImageClick) {
      onImageClick(message.content);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%]">
        <div className="bg-white border border-purple-200 rounded-lg overflow-hidden shadow-sm">
          <div className="px-3 py-2 bg-purple-50 border-b border-purple-200 flex items-center gap-2">
            <svg
              className="w-4 h-4 text-purple-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
            <span className="text-xs font-medium text-purple-700">
              Preview Image
              {message.iteration !== undefined && (
                <span className="ml-1 text-purple-500">
                  (Iteration {message.iteration})
                </span>
              )}
            </span>
          </div>
          <div
            className={`p-2 ${onImageClick ? 'cursor-pointer hover:bg-gray-50' : ''}`}
            onClick={onImageClick ? handleClick : undefined}
            onKeyDown={onImageClick ? handleKeyDown : undefined}
            role={onImageClick ? 'button' : undefined}
            tabIndex={onImageClick ? 0 : undefined}
            aria-label={onImageClick ? 'View preview image fullscreen' : undefined}
          >
            <img
              src={`data:image/png;base64,${message.content}`}
              alt={message.context || 'Preview image'}
              className="max-w-full h-auto rounded max-h-64"
              loading="lazy"
              data-testid="preview-image"
            />
          </div>
          {message.context && (
            <div className="px-3 py-2 bg-gray-50 border-t border-gray-100">
              <p className="text-xs text-gray-600">{message.context}</p>
            </div>
          )}
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400" data-testid="preview-image-timestamp">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Code message - syntax-highlighted code block with copy button
 */
function CodeMessageCard({
  message,
  onCodeCopy,
}: {
  message: CodeMessage;
  onCodeCopy?: (code: string) => void;
}) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.code);
      if (onCodeCopy) {
        onCodeCopy(message.code);
      }
    } catch (err) {
      console.error('Failed to copy code:', err);
    }
  };

  return (
    <div className="flex justify-start">
      <div className="max-w-[90%] w-full">
        <div className="bg-gray-900 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 bg-gray-800">
            <span className="text-xs font-medium text-gray-400">
              {message.language}
            </span>
            <button
              onClick={handleCopy}
              className="text-xs text-gray-400 hover:text-white transition-colors flex items-center gap-1"
              aria-label="Copy code to clipboard"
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
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                />
              </svg>
              Copy
            </button>
          </div>
          <pre className="px-4 py-3 text-sm text-gray-100 overflow-x-auto max-h-96 overflow-y-auto">
            <code>{message.code}</code>
          </pre>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Complete message - success card with summary
 */
function CompleteMessageCard({ message }: { message: CompleteMessage }) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] w-full">
        <div className="bg-green-50 border border-green-200 rounded-lg overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-green-100 border-b border-green-200">
            <svg
              className="w-5 h-5 text-green-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span className="text-sm font-medium text-green-800">
              Generation Complete
            </span>
          </div>
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">Total Iterations:</span>
              <span className="font-medium text-gray-800">
                {message.totalIterations}
              </span>
            </div>
            {message.finalScore !== undefined && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-600">Final Score:</span>
                <span className="font-medium text-gray-800">
                  {message.finalScore}/10
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">Parameters:</span>
              <span className="font-medium text-gray-800">
                {message.parameters.length} extracted
              </span>
            </div>
          </div>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Error message - error card with red styling
 */
function ErrorMessageCard({ message }: { message: ErrorMessage }) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] w-full">
        <div className="bg-red-50 border border-red-200 rounded-lg overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-red-100 border-b border-red-200">
            <svg
              className="w-5 h-5 text-red-600"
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
            <span className="text-sm font-medium text-red-800">Error</span>
            {message.code && (
              <span className="text-xs text-red-600 ml-auto font-mono">
                {message.code}
              </span>
            )}
          </div>
          <div className="px-4 py-3">
            <p className="text-sm text-red-700">{message.message}</p>
          </div>
        </div>
        <div className="flex justify-start mt-1">
          <span className="text-xs text-gray-400">
            {formatTimestamp(message.timestamp)}
          </span>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Main ChatMessage Component
// =============================================================================

/**
 * ChatMessage component renders different message types appropriately
 * based on the message type discriminator.
 */
export default function ChatMessage({
  message,
  onImageClick,
  onCodeCopy,
}: ChatMessageProps) {
  switch (message.type) {
    case 'user':
      return <UserMessageBubble message={message} />;

    case 'agent-thinking':
      return <ThinkingMessageBubble message={message} />;

    case 'agent-tool':
      return <ToolCallMessageCard message={message} />;

    case 'agent-iteration':
      return <IterationMessageCard message={message} />;

    case 'agent-image':
      return <ImageMessageCard message={message} onImageClick={onImageClick} />;

    case 'agent-code':
      return <CodeMessageCard message={message} onCodeCopy={onCodeCopy} />;

    case 'agent-preview-image':
      return <PreviewImageMessageCard message={message} onImageClick={onImageClick} />;

    case 'agent-complete':
      return <CompleteMessageCard message={message} />;

    case 'agent-error':
      return <ErrorMessageCard message={message} />;

    default:
      // TypeScript exhaustive check - this should never happen
      const _exhaustiveCheck: never = message;
      console.warn('Unknown message type:', _exhaustiveCheck);
      return null;
  }
}
