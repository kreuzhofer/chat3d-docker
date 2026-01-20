import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import CodeBlock from '../CodeBlock';

describe('CodeBlock', () => {
  // Mock clipboard API
  const mockWriteText = vi.fn();
  
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(navigator, {
      clipboard: {
        writeText: mockWriteText,
      },
    });
    mockWriteText.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders code with syntax highlighting', () => {
      const code = 'print("Hello, World!")';
      render(<CodeBlock code={code} language="python" />);
      
      // Code should be visible
      expect(screen.getByText(/print/)).toBeInTheDocument();
      expect(screen.getByText(/Hello, World!/)).toBeInTheDocument();
    });

    it('displays the language label', () => {
      render(<CodeBlock code="const x = 1;" language="javascript" />);
      
      expect(screen.getByText('javascript')).toBeInTheDocument();
    });

    it('defaults to python language', () => {
      render(<CodeBlock code="x = 1" />);
      
      expect(screen.getByText('python')).toBeInTheDocument();
    });

    it('displays line numbers', () => {
      const code = 'line1\nline2\nline3';
      render(<CodeBlock code={code} />);
      
      expect(screen.getByText('1')).toBeInTheDocument();
      expect(screen.getByText('2')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument();
    });
  });

  describe('copy functionality', () => {
    it('renders copy button', () => {
      render(<CodeBlock code="test code" />);
      
      expect(screen.getByRole('button', { name: /copy code/i })).toBeInTheDocument();
    });

    it('copies code to clipboard when copy button is clicked', async () => {
      const code = 'print("test")';
      render(<CodeBlock code={code} />);
      
      const copyButton = screen.getByRole('button', { name: /copy code/i });
      
      await act(async () => {
        fireEvent.click(copyButton);
        // Allow the promise to resolve
        await Promise.resolve();
      });
      
      expect(mockWriteText).toHaveBeenCalledWith(code);
    });

    it('shows "Copied!" feedback after copying', async () => {
      render(<CodeBlock code="test" />);
      
      const copyButton = screen.getByRole('button', { name: /copy code/i });
      
      await act(async () => {
        fireEvent.click(copyButton);
        await Promise.resolve();
      });
      
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });

    it('resets copy feedback after timeout', async () => {
      render(<CodeBlock code="test" />);
      
      const copyButton = screen.getByRole('button', { name: /copy code/i });
      
      await act(async () => {
        fireEvent.click(copyButton);
        await Promise.resolve();
      });
      
      expect(screen.getByText('Copied!')).toBeInTheDocument();
      
      // Fast-forward past the feedback duration
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      
      expect(screen.queryByText('Copied!')).not.toBeInTheDocument();
      expect(screen.getByText('Copy')).toBeInTheDocument();
    });

    it('calls onCopy callback when code is copied', async () => {
      const onCopy = vi.fn();
      render(<CodeBlock code="test" onCopy={onCopy} />);
      
      const copyButton = screen.getByRole('button', { name: /copy code/i });
      
      await act(async () => {
        fireEvent.click(copyButton);
        await Promise.resolve();
      });
      
      expect(onCopy).toHaveBeenCalled();
    });
  });

  describe('collapsible functionality', () => {
    const shortCode = 'line1\nline2\nline3';
    const longCode = Array.from({ length: 20 }, (_, i) => `line${i + 1}`).join('\n');

    it('does not show collapse toggle for short code', () => {
      render(<CodeBlock code={shortCode} />);
      
      expect(screen.queryByRole('button', { name: /expand|collapse/i })).not.toBeInTheDocument();
    });

    it('shows collapse toggle for long code', () => {
      render(<CodeBlock code={longCode} />);
      
      // aria-label is "Expand code" when collapsed
      expect(screen.getByRole('button', { name: /expand code/i })).toBeInTheDocument();
    });

    it('starts collapsed for long code', () => {
      render(<CodeBlock code={longCode} />);
      
      // Should show "Show all" indicating it's collapsed
      expect(screen.getByText(/show all/i)).toBeInTheDocument();
    });

    it('expands when toggle is clicked', () => {
      render(<CodeBlock code={longCode} />);
      
      const toggleButton = screen.getByRole('button', { name: /expand code/i });
      fireEvent.click(toggleButton);
      
      // Should now show "Collapse"
      expect(screen.getByText('Collapse')).toBeInTheDocument();
    });

    it('collapses when toggle is clicked again', () => {
      render(<CodeBlock code={longCode} />);
      
      const toggleButton = screen.getByRole('button', { name: /expand code/i });
      
      // Expand
      fireEvent.click(toggleButton);
      expect(screen.getByText('Collapse')).toBeInTheDocument();
      
      // Collapse again
      fireEvent.click(screen.getByRole('button', { name: /collapse code/i }));
      expect(screen.getByText(/show all/i)).toBeInTheDocument();
    });

    it('displays line count in toggle button', () => {
      render(<CodeBlock code={longCode} />);
      
      expect(screen.getByText(/20 lines/i)).toBeInTheDocument();
    });
  });

  describe('language normalization', () => {
    it('normalizes "py" to "python"', () => {
      const { container } = render(<CodeBlock code="x = 1" language="py" />);
      
      // The label should show the original language
      expect(screen.getByText('py')).toBeInTheDocument();
      // But syntax highlighting should work (code renders)
      expect(container.querySelector('pre')).toBeInTheDocument();
    });

    it('normalizes "js" to "javascript"', () => {
      const { container } = render(<CodeBlock code="const x = 1;" language="js" />);
      
      expect(screen.getByText('js')).toBeInTheDocument();
      expect(container.querySelector('pre')).toBeInTheDocument();
    });
  });

  describe('maxHeight prop', () => {
    it('applies custom maxHeight when collapsed', () => {
      const longCode = Array.from({ length: 20 }, (_, i) => `line${i + 1}`).join('\n');
      const { container } = render(<CodeBlock code={longCode} maxHeight="200px" />);
      
      const scrollContainer = container.querySelector('.overflow-x-auto');
      expect(scrollContainer).toHaveStyle({ maxHeight: '200px' });
    });
  });
});
