import { useState, useCallback, useMemo } from 'react';
import { Highlight, themes } from 'prism-react-renderer';

// =============================================================================
// Props Interface
// =============================================================================

export interface CodeBlockProps {
  code: string;
  language?: string;
  onCopy?: () => void;
  maxHeight?: string;
}

// =============================================================================
// Constants
// =============================================================================

/** Default max height before collapsible is triggered */
const DEFAULT_MAX_HEIGHT = '300px';

/** Number of lines to consider "long" code that should be collapsible */
const LONG_CODE_LINE_THRESHOLD = 15;

/** Duration to show "Copied!" feedback */
const COPY_FEEDBACK_DURATION_MS = 2000;

// =============================================================================
// Copy Button Component
// =============================================================================

interface CopyButtonProps {
  code: string;
  onCopy?: () => void;
}

function CopyButton({ code, onCopy }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onCopy?.();
      
      // Reset copied state after feedback duration
      setTimeout(() => {
        setCopied(false);
      }, COPY_FEEDBACK_DURATION_MS);
    } catch (err) {
      console.error('Failed to copy code:', err);
    }
  }, [code, onCopy]);

  return (
    <button
      onClick={handleCopy}
      className="text-xs text-gray-400 hover:text-white transition-colors flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-700"
      aria-label={copied ? 'Copied to clipboard' : 'Copy code to clipboard'}
    >
      {copied ? (
        <>
          <svg
            className="w-4 h-4 text-green-400"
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
          <span className="text-green-400">Copied!</span>
        </>
      ) : (
        <>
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
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

// =============================================================================
// Collapse Toggle Button Component
// =============================================================================

interface CollapseToggleProps {
  isCollapsed: boolean;
  onToggle: () => void;
  lineCount: number;
}

function CollapseToggle({ isCollapsed, onToggle, lineCount }: CollapseToggleProps) {
  return (
    <button
      onClick={onToggle}
      className="text-xs text-gray-400 hover:text-white transition-colors flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-700"
      aria-label={isCollapsed ? 'Expand code' : 'Collapse code'}
      aria-expanded={!isCollapsed}
    >
      <svg
        className={`w-4 h-4 transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M19 9l-7 7-7-7"
        />
      </svg>
      <span>{isCollapsed ? `Show all (${lineCount} lines)` : 'Collapse'}</span>
    </button>
  );
}

// =============================================================================
// Main CodeBlock Component
// =============================================================================

/**
 * CodeBlock component with syntax highlighting, copy button, and collapsible support.
 * 
 * Features:
 * - Syntax highlighting using prism-react-renderer
 * - Copy button with visual feedback ("Copied!")
 * - Collapsible mode for long code blocks (>15 lines by default)
 * - Support for Python and other languages
 */
export default function CodeBlock({
  code,
  language = 'python',
  onCopy,
  maxHeight = DEFAULT_MAX_HEIGHT,
}: CodeBlockProps): JSX.Element {
  // Calculate line count for collapsible feature
  const lineCount = useMemo(() => code.split('\n').length, [code]);
  const isLongCode = lineCount > LONG_CODE_LINE_THRESHOLD;
  
  // Collapsible state - start collapsed for long code
  const [isCollapsed, setIsCollapsed] = useState(isLongCode);

  const handleToggleCollapse = useCallback(() => {
    setIsCollapsed((prev) => !prev);
  }, []);

  // Normalize language name for prism
  const normalizedLanguage = useMemo(() => {
    const langMap: Record<string, string> = {
      py: 'python',
      js: 'javascript',
      ts: 'typescript',
      tsx: 'tsx',
      jsx: 'jsx',
    };
    return langMap[language.toLowerCase()] || language.toLowerCase();
  }, [language]);

  return (
    <div className="bg-gray-900 rounded-lg overflow-hidden">
      {/* Header with language label and action buttons */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
        <span className="text-xs font-medium text-gray-400 uppercase">
          {language}
        </span>
        <div className="flex items-center gap-1">
          {isLongCode && (
            <CollapseToggle
              isCollapsed={isCollapsed}
              onToggle={handleToggleCollapse}
              lineCount={lineCount}
            />
          )}
          <CopyButton code={code} onCopy={onCopy} />
        </div>
      </div>

      {/* Syntax-highlighted code content */}
      <div
        className={`overflow-x-auto ${isCollapsed ? 'overflow-y-hidden' : 'overflow-y-auto'}`}
        style={{ maxHeight: isCollapsed ? maxHeight : 'none' }}
      >
        <Highlight
          theme={themes.nightOwl}
          code={code.trim()}
          language={normalizedLanguage}
        >
          {({ className, style, tokens, getLineProps, getTokenProps }) => (
            <pre
              className={`${className} px-4 py-3 text-sm m-0`}
              style={{ ...style, background: 'transparent' }}
            >
              {tokens.map((line, lineIndex) => (
                <div
                  key={lineIndex}
                  {...getLineProps({ line })}
                  className="table-row"
                >
                  {/* Line number */}
                  <span className="table-cell pr-4 text-gray-500 text-right select-none w-8">
                    {lineIndex + 1}
                  </span>
                  {/* Line content */}
                  <span className="table-cell">
                    {line.map((token, tokenIndex) => (
                      <span key={tokenIndex} {...getTokenProps({ token })} />
                    ))}
                  </span>
                </div>
              ))}
            </pre>
          )}
        </Highlight>
      </div>

      {/* Collapsed indicator gradient overlay */}
      {isCollapsed && isLongCode && (
        <div className="relative">
          <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-gray-900 to-transparent pointer-events-none" />
        </div>
      )}
    </div>
  );
}
