export interface User {
  id: string
  email: string
  role: 'ADMIN' | 'USER'
}

export interface LoginResponse {
  token: string
  user: User
}

export interface Parameter {
  name: string
  value: number
  unit: string
  min: number
  max: number
  step: number
}

export interface GenerateResponse {
  code: string
  parameters: Parameter[]
}

export interface RenderFile {
  filename: string
  content: string // base64
}

export interface RenderResponse {
  success: boolean
  files: RenderFile[]
  message: string
}

export interface UserWithModelCount extends User {
  createdAt: string
  modelCount: number
}
