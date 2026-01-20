/**
 * StudioPage Integration Tests
 *
 * Tests for the StudioPage component that integrates the ChatPanel,
 * ModelViewer, and ParameterPanel components.
 *
 * Requirements: 4.1-4.5
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { createContext, useContext, ReactNode } from 'react';
import StudioPage from '../StudioPage';
import type { User } from '../../api/types';

// =============================================================================
// Mocks
// =============================================================================

// Mock the API client
vi.mock('../../api/client', () => ({
  api: {
    createGenerationStream: vi.fn(),
    sendSteeringMessage: vi.fn(),
    render: vi.fn(),
    approveExample: vi.fn(),
    getToken: vi.fn(() => 'mock-token'),
    getMe: vi.fn(() => Promise.resolve({ id: 'user-123', email: 'test@example.com', role: 'USER' })),
    logout: vi.fn(),
  },
}));

// Mock the useGenerationStream hook
vi.mock('../../hooks/useGenerationStream', () => ({
  useGenerationStream: vi.fn(() => ({
    messages: [],
    status: 'idle',
    sessionId: null,
    error: null,
    startGeneration: vi.fn(),
    sendMessage: vi.fn(),
    clearMessages: vi.fn(),
  })),
}));

// Mock the ModelViewer component (uses WebGL which isn't available in JSDOM)
vi.mock('../../components/ModelViewer', () => ({
  default: ({ modelData, loading }: { modelData: string | null; loading: boolean }) => (
    <div data-testid="model-viewer" data-loading={loading} data-has-model={!!modelData}>
      Mock ModelViewer
    </div>
  ),
}));

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
Object.defineProperty(window, 'localStorage', { value: localStorageMock });

// Mock scrollIntoView
Element.prototype.scrollIntoView = vi.fn();

// =============================================================================
// Mock Auth Context
// =============================================================================

const mockUser: User = {
  id: 'user-123',
  email: 'test@example.com',
  role: 'USER',
};

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const MockAuthContext = createContext<AuthContextType | undefined>(undefined);

// Mock the useAuth hook
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => {
    const context = useContext(MockAuthContext);
    if (!context) {
      return {
        user: mockUser,
        loading: false,
        login: vi.fn(),
        logout: vi.fn(),
      };
    }
    return context;
  },
}));

// =============================================================================
// Test Utilities
// =============================================================================

function MockAuthProvider({ children, user = mockUser }: { children: ReactNode; user?: User | null }) {
  const value: AuthContextType = {
    user,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  };
  return <MockAuthContext.Provider value={value}>{children}</MockAuthContext.Provider>;
}

function renderStudioPage(user: User | null = mockUser) {
  return render(
    <BrowserRouter>
      <MockAuthProvider user={user}>
        <StudioPage />
      </MockAuthProvider>
    </BrowserRouter>
  );
}

// =============================================================================
// Tests
// =============================================================================

describe('StudioPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.getItem.mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  describe('component rendering', () => {
    it('renders ChatPanel component', () => {
      renderStudioPage();

      // ChatPanel should be rendered with the "Chat" header
      expect(screen.getByText('Chat')).toBeInTheDocument();
    });

    it('renders ModelViewer component', () => {
      renderStudioPage();

      // ModelViewer should be rendered (mocked)
      expect(screen.getByTestId('model-viewer')).toBeInTheDocument();
    });

    it('renders ParameterPanel section', () => {
      renderStudioPage();

      // Parameters section should be rendered
      expect(screen.getByText('Parameters')).toBeInTheDocument();
    });

    it('renders header with navigation', () => {
      renderStudioPage();

      expect(screen.getByText('Chat3D')).toBeInTheDocument();
      expect(screen.getByText('Home')).toBeInTheDocument();
    });

    it('renders user email in header', () => {
      renderStudioPage();

      expect(screen.getByText('test@example.com')).toBeInTheDocument();
    });

    it('renders logout button', () => {
      renderStudioPage();

      expect(screen.getByText('Logout')).toBeInTheDocument();
    });

    it('shows empty parameters message when no parameters', () => {
      renderStudioPage();

      expect(
        screen.getByText('Generate a model to see adjustable parameters')
      ).toBeInTheDocument();
    });
  });

  describe('admin navigation', () => {
    it('shows Admin link for admin users', () => {
      const adminUser: User = { ...mockUser, role: 'ADMIN' };
      renderStudioPage(adminUser);

      expect(screen.getByText('Admin')).toBeInTheDocument();
    });

    it('does not show Admin link for regular users', () => {
      renderStudioPage();

      expect(screen.queryByText('Admin')).not.toBeInTheDocument();
    });
  });

  describe('ChatPanel integration', () => {
    it('renders New Chat button', () => {
      renderStudioPage();

      expect(screen.getByText('New Chat')).toBeInTheDocument();
    });

    it('renders Generate button when idle', () => {
      renderStudioPage();

      expect(screen.getByRole('button', { name: /start generation/i })).toBeInTheDocument();
    });

    it('renders input field for prompts', () => {
      renderStudioPage();

      const input = screen.getByRole('textbox');
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute(
        'placeholder',
        'Describe the 3D model you want to create...'
      );
    });
  });

  describe('responsive layout', () => {
    it('renders chat panel and viewer in grid layout', () => {
      renderStudioPage();

      // Check for the grid container
      const gridContainer = document.querySelector('.grid.grid-cols-1.lg\\:grid-cols-2');
      expect(gridContainer).toBeInTheDocument();
    });

    it('chat panel has fixed height', () => {
      renderStudioPage();

      // Chat panel container should have h-[600px] class
      const chatContainer = document.querySelector('.h-\\[600px\\]');
      expect(chatContainer).toBeInTheDocument();
    });
  });
});

describe('StudioPage with messages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.getItem.mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  it('displays messages from useGenerationStream hook', async () => {
    // Mock the hook to return messages
    const { useGenerationStream } = await import('../../hooks/useGenerationStream');
    vi.mocked(useGenerationStream).mockReturnValue({
      messages: [
        {
          id: 'msg-1',
          type: 'user',
          timestamp: new Date(),
          content: 'Create a cube',
          status: 'sent',
        },
        {
          id: 'msg-2',
          type: 'agent-thinking',
          timestamp: new Date(),
          content: 'Analyzing the prompt...',
        },
      ],
      status: 'streaming',
      sessionId: 'session-123',
      error: null,
      startGeneration: vi.fn(),
      sendMessage: vi.fn(),
      clearMessages: vi.fn(),
    });

    renderStudioPage();

    // Messages should be displayed
    expect(screen.getByText('Create a cube')).toBeInTheDocument();
    expect(screen.getByText('Analyzing the prompt...')).toBeInTheDocument();
  });

  it('shows Send button when streaming', async () => {
    const { useGenerationStream } = await import('../../hooks/useGenerationStream');
    vi.mocked(useGenerationStream).mockReturnValue({
      messages: [],
      status: 'streaming',
      sessionId: 'session-123',
      error: null,
      startGeneration: vi.fn(),
      sendMessage: vi.fn(),
      clearMessages: vi.fn(),
    });

    renderStudioPage();

    // Should show Send button instead of Generate
    expect(screen.getByRole('button', { name: /send steering message/i })).toBeInTheDocument();
  });

  it('displays error from stream', async () => {
    const { useGenerationStream } = await import('../../hooks/useGenerationStream');
    vi.mocked(useGenerationStream).mockReturnValue({
      messages: [],
      status: 'error',
      sessionId: null,
      error: 'Connection failed',
      startGeneration: vi.fn(),
      sendMessage: vi.fn(),
      clearMessages: vi.fn(),
    });

    renderStudioPage();

    // Error should be displayed
    expect(screen.getByText('Connection failed')).toBeInTheDocument();
  });
});
