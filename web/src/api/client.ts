import type { LoginResponse, User, GenerateResponse, RenderResponse, UserWithModelCount, StreamEvent } from './types'
import type { UploadResponse } from '../types/upload'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

// =============================================================================
// Streaming Types
// =============================================================================

export interface SteeringMessageResponse {
  queued: boolean;
  pendingMessages: number;
}

export interface GenerationStreamCallbacks {
  onEvent?: (event: StreamEvent) => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
}

class ApiClient {
  private token: string | null = null

  constructor() {
    this.token = localStorage.getItem('token')
  }

  setToken(token: string | null) {
    this.token = token
    if (token) {
      localStorage.setItem('token', token)
    } else {
      localStorage.removeItem('token')
    }
  }

  getToken() {
    return this.token
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    }

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`
    }

    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }))
      throw new Error(error.message || 'Request failed')
    }

    return response.json()
  }

  // Auth
  async login(email: string, password: string): Promise<LoginResponse> {
    const response = await this.request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    this.setToken(response.token)
    return response
  }

  async getMe(): Promise<User> {
    return this.request<User>('/api/auth/me')
  }

  async refresh(): Promise<{ token: string }> {
    const response = await this.request<{ token: string }>('/api/auth/refresh', {
      method: 'POST',
    })
    this.setToken(response.token)
    return response
  }

  logout() {
    this.setToken(null)
  }

  // Generate
  async generate(prompt: string, referenceUrl?: string): Promise<GenerateResponse> {
    return this.request<GenerateResponse>('/api/generate', {
      method: 'POST',
      body: JSON.stringify({ prompt, referenceUrl }),
    })
  }

  async refine(code: string, prompt: string): Promise<GenerateResponse> {
    return this.request<GenerateResponse>('/api/generate/refine', {
      method: 'POST',
      body: JSON.stringify({ code, prompt }),
    })
  }

  // Render
  async render(code: string, filename: string = 'output.stl'): Promise<RenderResponse> {
    return this.request<RenderResponse>('/api/render', {
      method: 'POST',
      body: JSON.stringify({ code, filename }),
    })
  }

  // Examples
  async approveExample(modelId: string, description: string, tags: string[]): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>('/api/examples/approve', {
      method: 'POST',
      body: JSON.stringify({ modelId, description, tags }),
    })
  }

  // Admin
  async getUsers(): Promise<UserWithModelCount[]> {
    return this.request<UserWithModelCount[]>('/api/admin/users')
  }

  async createUser(email: string, password: string, role: 'ADMIN' | 'USER'): Promise<User> {
    return this.request<User>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email, password, role }),
    })
  }

  async updateUser(id: string, data: { email?: string; password?: string; role?: 'ADMIN' | 'USER' }): Promise<User> {
    return this.request<User>(`/api/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async deleteUser(id: string): Promise<void> {
    await this.request(`/api/admin/users/${id}`, {
      method: 'DELETE',
    })
  }

  // =============================================================================
  // Image Upload API
  // =============================================================================

  /**
   * Upload a reference image to the server.
   * 
   * @param file - The image file to upload
   * @returns Upload response with image ID and URL
   * @throws Error if upload fails
   * 
   * Requirements: 3.1
   */
  async uploadImage(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append('image', file);

    const headers: Record<string, string> = {};
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_URL}/api/upload/image`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Upload failed' }));
      throw new Error(error.error || 'Upload failed');
    }

    return response.json();
  }

  // =============================================================================
  // Streaming Generation API
  // =============================================================================

  /**
   * Create an SSE connection for streaming generation.
   * 
   * This method initiates a streaming generation session by first making a POST
   * request to start the generation, then connecting to the SSE endpoint.
   * 
   * @param prompt - The user's prompt describing the 3D model
   * @param referenceUrl - Optional reference URL for the model
   * @returns EventSource for receiving streaming events
   * 
   * Requirements: 3.1, 3.6, 3.7, 5.2
   */
  createGenerationStream(prompt: string, referenceUrl?: string): EventSource {
    // Build URL with query parameters
    const params = new URLSearchParams();
    params.set('prompt', prompt);
    if (referenceUrl) {
      params.set('referenceUrl', referenceUrl);
    }
    if (this.token) {
      params.set('token', this.token);
    }

    const url = `${API_URL}/api/generate/stream?${params.toString()}`;
    
    // Create EventSource for SSE connection
    const eventSource = new EventSource(url);
    
    return eventSource;
  }

  /**
   * Send a steering message during active generation.
   * 
   * This allows users to inject guidance messages while the agent is generating,
   * helping to steer the AI in the right direction.
   * 
   * @param sessionId - The session ID from the session event
   * @param message - The steering message content
   * @returns Response indicating if the message was queued
   * 
   * Requirements: 3.7, 5.2
   */
  async sendSteeringMessage(
    sessionId: string,
    message: string
  ): Promise<SteeringMessageResponse> {
    return this.request<SteeringMessageResponse>('/api/generate/message', {
      method: 'POST',
      body: JSON.stringify({ sessionId, message }),
    });
  }

  /**
   * Get the base API URL for constructing streaming endpoints.
   * Useful for components that need to build custom URLs.
   */
  getApiUrl(): string {
    return API_URL;
  }
}

export const api = new ApiClient()
