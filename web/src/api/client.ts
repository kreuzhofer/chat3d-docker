import type { LoginResponse, User, GenerateResponse, RenderResponse, UserWithModelCount } from './types'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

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
}

export const api = new ApiClient()
