import { 
  ChatSDKConfig, 
  ProjectResponse, 
  TemplateResponse, 
  APIResponse,
  ChatSDKError 
} from '../types'

export class APIClient {
  private baseUrl: string
  private token?: string

  constructor(config: ChatSDKConfig) {
    this.baseUrl = config.apiBaseUrl || window.location.origin
    this.token = config.token
  }

  private async request<T = any>(
    endpoint: string, 
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`
    
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...options.headers as Record<string, string>
    }

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include' // Include cookies for session-based auth
      })

      if (!response.ok) {
        throw new ChatSDKError(
          `API request failed: ${response.status} ${response.statusText}`,
          'API_ERROR',
          { status: response.status, statusText: response.statusText }
        )
      }

      const data = await response.json()
      
      if (!data.success && data.error) {
        throw new ChatSDKError(
          data.error,
          'API_ERROR',
          data
        )
      }

      return data
    } catch (error) {
      if (error instanceof ChatSDKError) {
        throw error
      }
      
      throw new ChatSDKError(
        `Network error: ${error.message}`,
        'NETWORK_ERROR',
        error
      )
    }
  }

  async getProject(projectId: string): Promise<ProjectResponse> {
    return this.request<ProjectResponse>(`/api/projects/${projectId}`)
  }

  async getTemplate(templateId: string, language?: string): Promise<TemplateResponse> {
    const params = language ? `?lang=${encodeURIComponent(language)}` : ''
    return this.request<TemplateResponse>(`/api/templates/${templateId}${params}`)
  }

  async getProjectTemplates(projectId: string): Promise<APIResponse> {
    return this.request(`/api/projects/${projectId}/templates`)
  }

  async sendMessage(
    projectId: string,
    userId: string,
    content: string,
    messageType: string = 'text'
  ): Promise<APIResponse> {
    return this.request(`/api/chat/message`, {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        userId,
        content,
        messageType
      })
    })
  }

  async joinProject(projectId: string, userId: string, username: string): Promise<APIResponse> {
    return this.request(`/api/chat/join`, {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        userId,
        username
      })
    })
  }

  async leaveProject(projectId: string, userId: string): Promise<APIResponse> {
    return this.request(`/api/chat/leave`, {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        userId
      })
    })
  }

  // Virtual chat simulation APIs
  async getSimulationData(projectId: string, userId: string, language?: string): Promise<APIResponse> {
    const params = new URLSearchParams({ userId })
    if (language) {
      params.append('lang', language)
    }
    return this.request(`/api/chat/simulation/${projectId}?${params.toString()}`)
  }

  async getSimulationMessages(
    projectId: string,
    userId: string,
    since?: string,
    limit?: number
  ): Promise<APIResponse> {
    const params = new URLSearchParams({ userId })
    if (since) params.append('since', since)
    if (limit) params.append('limit', limit.toString())
    return this.request(`/api/chat/simulation/${projectId}/messages?${params.toString()}`)
  }

  async sendUserMessage(
    projectId: string,
    userId: string,
    username: string,
    content: string,
    messageType: string = 'text'
  ): Promise<APIResponse> {
    return this.request(`/api/chat/send`, {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        userId,
        username,
        content,
        messageType
      })
    })
  }

  async triggerAIReply(
    projectId: string,
    userId: string,
    username: string,
    content: string,
    messageType: string = 'text'
  ): Promise<APIResponse> {
    return this.request(`/api/chat/ai-reply`, {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        userId,
        username,
        content,
        messageType
      })
    })
  }

  // Update token for authenticated requests
  setToken(token: string): void {
    this.token = token
  }

  // Update base URL
  setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl
  }
}
