// SDK Configuration Types
export interface FloatingButtonOffset {
  top?: number
  right?: number
  bottom?: number
  left?: number
}

export type FloatingButtonPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'

export interface FloatingButtonConfig {
  position?: FloatingButtonPosition
  offset?: FloatingButtonOffset
  icon?: 'chat' | string
  zIndex?: number
}

export interface ChatSDKConfig {
  // Required
  container: string | HTMLElement
  projectId: string

  // Optional
  templateId?: string
  userId?: string
  username?: string
  language?: string
  theme?: 'light' | 'dark' | 'auto'
  uiTemplate?: 'whatsapp' | 'telegram'

  // Theme Configuration
  primaryColor?: string
  backgroundColor?: string
  customTheme?: {
    colors?: {
      primary?: string
      background?: string
      messageOwn?: string
      messageOther?: string
      header?: string
    }
    borderRadius?: {
      message?: string
      input?: string
    }
  }

  // API Configuration
  apiBaseUrl?: string
  socketUrl?: string
  token?: string

  // UI Configuration
  width?: string | number
  height?: string | number
  position?: 'fixed' | 'relative' | 'absolute'
  zIndex?: number

  // Display mode
  mode?: 'fullscreen' | 'floating'
  floatingButton?: FloatingButtonConfig

  // Behavior
  autoJoin?: boolean
  autoStart?: boolean
  showAvatars?: boolean
  showUsernames?: boolean
  allowInput?: boolean
  enableUserInput?: boolean
  pollingInterval?: number // milliseconds, default 3000


  // Rendering behavior
  initialRenderCount?: number // initial number of messages to render (default 10)
  lazyLoadBatchSize?: number  // messages to prepend per lazy-load batch (default 20)

  // Message grouping
  groupMessages?: boolean // default true
  groupTimeThresholdSec?: number // default 120 seconds

  // Event Callbacks
  onReady?: () => void
  onOpen?: () => void
  onClose?: () => void
  onJoin?: (data: { userId: string, username: string }) => void
  onMessage?: (message: ChatMessage) => void
  onUserMessage?: (message: ChatMessage) => void
  onError?: (error: Error) => void
  onLanguageChange?: (language: string) => void
  onThemeChange?: (theme: string) => void
  onSimulationStart?: () => void
  onSimulationEnd?: () => void
}

// Message Types
export interface ChatMessage {
  id: string
  content: string
  messageType: 'text' | 'image' | 'emoji' | 'file'
  timestamp: Date
  isOwnMessage: boolean
  virtualUser?: VirtualUser
  user?: RealUser
  hasScreenshot?: boolean
  screenshotUrl?: string
  failed?: boolean
}

export interface VirtualUser {
  id: string
  username: string
  displayName?: string
  avatar?: string
}

export interface RealUser {
  id: string
  username: string
  avatar?: string
}

// Project and Template Types
export interface Project {
  id: string
  name: string
  description?: string
  uiTemplate: string
  language: string
  isActive: boolean
  templates?: Template[]
}

export interface Template {
  id: string
  name: string
  description?: string
  language: string
  messages: TemplateMessage[]
}

export interface TemplateMessage {
  id: string
  content: string
  messageType: 'text' | 'image' | 'file'
  order: number
  delay?: number
  hasScreenshot: boolean
  screenshotUrl?: string
  virtualUser?: VirtualUser
  translations?: Record<string, string>
}

// SDK Instance Interface
export interface ChatSDKInstance {
  // Core Methods
  open(): void
  close(): void
  destroy(): void

  // Configuration
  setLanguage(language: string): Promise<void>
  setTheme(theme: 'light' | 'dark' | 'auto'): void
  setTemplate(templateId: string): void
  setUITemplate(template: 'whatsapp' | 'telegram'): void
  setCustomColors(colors: { primary?: string; background?: string }): void

  // Chat Actions
  joinChat(): void
  leaveChat(): void
  sendMessage(content: string, messageType?: string): void

  // Simulation Control
  startSimulation(): void
  stopSimulation(): void
  pauseSimulation(): void
  resumeSimulation(): void
  sendMessage(content: string, messageType?: 'text' | 'image' | 'emoji' | 'file'): void

  // State
  isOpen(): boolean
  isJoined(): boolean
  getConfig(): ChatSDKConfig
  getMessages(): ChatMessage[]

  // Events
  on(event: string, callback: Function): void
  off(event: string, callback?: Function): void
  emit(event: string, data?: any): void
}

// Internal State
export interface ChatState {
  isInitialized: boolean
  isOpen: boolean
  isJoined: boolean
  isConnected: boolean
  isSimulationRunning: boolean
  isSimulationPaused: boolean
  currentProject?: Project
  currentTemplate?: Template
  messages: ChatMessage[]
  virtualUsers: VirtualUser[]
  realUsers: RealUser[]
  typingUsers: string[]
  simulationEnded: boolean
  lastMessageTimestamp?: string
  displayedMessageCount: number
  sessionId?: string
  unreadCount: number
  lastReadMessageId: string | null
}

// API Response Types
export interface APIResponse<T = any> {
  success: boolean
  data?: T
  message?: string
  error?: string
}

export interface ProjectResponse extends APIResponse {
  project: Project
}

export interface TemplateResponse extends APIResponse {
  template: Template
  availableLanguages?: string[]
  resolvedLanguage?: string
}

// Socket Events
export interface SocketEvents {
  'user-joined': (data: { userId: string, username: string, projectId: string }) => void
  'user-left': (data: { userId: string, projectId: string }) => void
  'new-message': (message: ChatMessage) => void
  'user-typing': (data: { userId: string, username: string, projectId: string }) => void
  'user-stopped-typing': (data: { userId: string, projectId: string }) => void
  'simulation-ended': (data: { projectId: string }) => void
}

// Error Types
export class ChatSDKError extends Error {
  constructor(
    message: string,
    public code?: string,
    public details?: any
  ) {
    super(message)
    this.name = 'ChatSDKError'
  }
}

// Event Emitter Interface
export interface EventEmitter {
  on(event: string, callback: Function): void
  off(event: string, callback?: Function): void
  emit(event: string, data?: any): void
}
