import { 
  ChatSDKConfig, 
  ChatSDKInstance, 
  ChatMessage, 
  Project,
  Template,
  ChatSDKError 
} from './types'
import { SimpleEventEmitter } from './utils/event-emitter'
import { APIClient } from './api/client'
import { SocketClient } from './socket/client'
import { ChatWidget } from './ui/chat-widget'
import { generateId } from './utils/dom'
import { normalizeLanguageCode, isChineseLanguage } from './utils/language'

export class ChatSDK extends SimpleEventEmitter implements ChatSDKInstance {
  private config: ChatSDKConfig
  private apiClient: APIClient
  private socketClient: SocketClient
  private widget: ChatWidget
  private userId: string
  private username: string
  private currentProject?: Project
  private currentTemplate?: Template
  private isInitialized = false

  constructor(config: ChatSDKConfig) {
    super()
    
    // Validate required config
    this.validateConfig(config)
    
    this.config = { ...this.getDefaultConfig(), ...config }

    // Normalize language code for intelligent handling
    if (this.config.language) {
      const normalizedLang = normalizeLanguageCode(this.config.language)
      if (normalizedLang !== this.config.language) {
        console.log(`[ChatSDK] Language normalized: "${this.config.language}" -> "${normalizedLang}"`)
        this.config.language = normalizedLang
      }
    }

    // Force floating-only mode per product decision
    this.config.mode = 'floating'
    // If socketUrl is not provided, it will implicitly use apiBaseUrl (handled by SocketClient)

    this.userId = this.config.userId || `sdk-user-${generateId()}`
    this.username = this.config.username || `User${Math.floor(Math.random() * 1000)}`

    // Initialize components
    this.apiClient = new APIClient(this.config)
    this.socketClient = new SocketClient(this.config)
    this.widget = new ChatWidget(this.config)
    
    this.setupEventListeners()
    this.initialize()
  }

  private validateConfig(config: ChatSDKConfig): void {
    if (!config.container) {
      throw new ChatSDKError('Container is required', 'INVALID_CONFIG')
    }
    
    if (!config.projectId) {
      throw new ChatSDKError('Project ID is required', 'INVALID_CONFIG')
    }
  }

  private getDefaultConfig(): Partial<ChatSDKConfig> {
    return {
      language: 'en',
      theme: 'light',
      uiTemplate: 'whatsapp',
      width: '400px',
      height: '600px',
      position: 'relative',
      zIndex: 2147483000,
      // Default to floating button mode for third-party embedding
      mode: 'floating',
      floatingButton: {
        position: 'bottom-right',
        offset: { bottom: 20, right: 20 },
        icon: 'chat',
        zIndex: 2147483000
      },
      autoJoin: false,
      showAvatars: true,
      showUsernames: true,
      allowInput: true,
      // Rendering defaults
      initialRenderCount: 10,
      lazyLoadBatchSize: 20,
      // Grouping defaults
      groupMessages: true,
      groupTimeThresholdSec: 120
    }
  }

  private async initialize(): Promise<void> {
    try {
      // Load project data
      await this.loadProject()

      // No socket connection needed for simulation mode
      // We use polling instead

      // Setup widget
      const suffix = isChineseLanguage(this.config.language || 'en') ? '条消息' : 'messages'
      this.widget.setTitle(
        this.currentProject?.name || 'Chat',
        `0 ${suffix}`
      )

      this.widget.setLoading(false)

      // Auto-join for simulation mode
      this.joinChat()

      this.isInitialized = true
      this.emit('ready')
      this.config.onReady?.()

    } catch (error) {
      this.handleError(error)
    }
  }

  private async loadProject(): Promise<void> {
    try {
      const projectResponse = await this.apiClient.getProject(this.config.projectId)
      this.currentProject = projectResponse.project
      
      // Load template
      if (this.config.templateId) {
        await this.loadTemplate(this.config.templateId)
      } else if (this.currentProject.templates && this.currentProject.templates.length > 0) {
        await this.loadTemplate(this.currentProject.templates[0].id)
      }
      
    } catch (error) {
      throw new ChatSDKError(
        'Failed to load project data',
        'PROJECT_LOAD_ERROR',
        error
      )
    }
  }

  private async loadTemplate(templateId: string): Promise<void> {
    try {
      const templateResponse = await this.apiClient.getTemplate(templateId, this.config.language)
      this.currentTemplate = templateResponse.template
      
      // In simulation mode we do NOT prefill the widget with all template messages.
      // ChatSimulator is responsible for initial burst + continuous updates.
      // Keeping this block empty avoids rendering all records at once.
      
    } catch (error) {
      throw new ChatSDKError(
        'Failed to load template',
        'TEMPLATE_LOAD_ERROR',
        error
      )
    }
  }

  private setupEventListeners(): void {
    // Widget events
    this.widget.on('ready', () => {
      this.emit('widget-ready')
    })
    
    this.widget.on('open', () => {
      this.emit('open')
      this.config.onOpen?.()
    })
    
    this.widget.on('close', () => {
      this.emit('close')
      this.config.onClose?.()
    })
    
    this.widget.on('join-requested', () => {
      this.joinChat()
    })
    
    this.widget.on('message', (message: ChatMessage) => {
      this.handleUserMessage(message)
    })
    
    this.widget.on('typing', () => {
      if (this.socketClient.isConnected()) {
        this.socketClient.startTyping(this.config.projectId, this.userId)
      }
    })
    
    // Socket events
    this.socketClient.on('connected', () => {
      this.emit('connected')
    })
    
    this.socketClient.on('disconnected', () => {
      this.emit('disconnected')
    })
    
    this.socketClient.on('user-joined', (data) => {
      this.emit('user-joined', data)
    })
    
    this.socketClient.on('user-left', (data) => {
      this.emit('user-left', data)
    })
    
    this.socketClient.on('new-message', (message: ChatMessage) => {
      this.widget.addMessage(message)
      this.emit('message', message)
      this.config.onMessage?.(message)
    })
    
    this.socketClient.on('user-typing', (data) => {
      // Handle typing indicator
    })
    
    this.socketClient.on('user-stopped-typing', (data) => {
      // Handle stop typing
    })
    
    this.socketClient.on('error', (error) => {
      this.handleError(error)
    })
  }

  private async handleUserMessage(message: ChatMessage): Promise<void> {
    try {
      // Send via socket
      if (this.socketClient.isConnected()) {
        this.socketClient.sendMessage(
          this.config.projectId,
          this.userId,
          message.content,
          message.messageType
        )
      }
      
      // Send via API for processing
      await this.apiClient.sendMessage(
        this.config.projectId,
        this.userId,
        message.content,
        message.messageType
      )
      
      this.emit('user-message', message)
      this.config.onUserMessage?.(message)
      
    } catch (error) {
      this.handleError(error)
    }
  }

  private handleError(error: any): void {
    const chatError = error instanceof ChatSDKError 
      ? error 
      : new ChatSDKError('Unknown error', 'UNKNOWN_ERROR', error)
    
    this.emit('error', chatError)
    this.config.onError?.(chatError)
  }

  // Public API Implementation
  open(): void {
    this.widget.open()
  }

  close(): void {
    this.widget.close()
  }

  destroy(): void {
    this.socketClient.disconnect()
    this.widget.destroy()
    this.removeAllListeners()
  }

  async setLanguage(language: string): Promise<void> {
    // Normalize the language code
    const normalizedLang = normalizeLanguageCode(language)
    const previousLang = this.config.language

    if (normalizedLang !== language) {
      console.log(`[ChatSDK] Language normalized: "${language}" -> "${normalizedLang}"`)
    }

    // Skip if language hasn't changed
    if (normalizedLang === previousLang) {
      console.log(`[ChatSDK] Language already set to "${normalizedLang}", skipping update`)
      return
    }

    console.log(`[ChatSDK] Changing language from "${previousLang}" to "${normalizedLang}"`)

    // Update config
    this.config.language = normalizedLang

    try {
      // Store current state
      const wasOpen = this.widget.isOpen()

      // Re-initialize to get fresh translated content
      await this.reinitializeWithNewLanguage()

      // Restore open state
      if (wasOpen) {
        this.widget.open()
      }

      // Update UI language-specific elements
      this.updateUILanguage()

      this.emit('language-change', normalizedLang)
      this.config.onLanguageChange?.(normalizedLang)

      console.log(`[ChatSDK] Language successfully changed to "${normalizedLang}"`)

    } catch (error) {
      console.error(`[ChatSDK] Failed to change language to "${normalizedLang}":`, error)
      // Revert language on error
      this.config.language = previousLang
      throw error
    }
  }

  private async reinitializeWithNewLanguage(): Promise<void> {
    try {
      // Reload project data with new language (for header/template translations)
      await this.loadProject()

      // Reload template with new language if available
      if (this.currentTemplate) {
        await this.loadTemplate(this.currentTemplate.id)
      }

      // Recreate simulator and re-fetch initial/continuous messages in new language
      await this.widget.reinitializeLanguage(this.config.language || 'en')

    } catch (error) {
      console.error('[ChatSDK] Failed to reinitialize with new language:', error)
      throw error
    }
  }

  private updateUILanguage(): void {
    // Update title suffix based on language
    const suffix = isChineseLanguage(this.config.language || 'en') ? '条消息' : 'messages'
    const messageCount = this.widget.getMessageCount()

    this.widget.setTitle(
      this.currentProject?.name || 'Chat',
      `${messageCount} ${suffix}`
    )

    // Update any other language-specific UI elements
    this.widget.updateLanguageElements(this.config.language || 'en')
  }

  setTheme(theme: 'light' | 'dark' | 'auto'): void {
    this.config.theme = theme
    this.widget.setTheme(theme === 'auto' ? 'light' : theme) // TODO: Implement auto detection

    this.emit('theme-change', theme)
    this.config.onThemeChange?.(theme)
  }

  // Switch UI template (whatsapp | telegram)
  setUITemplate(template: 'whatsapp' | 'telegram'): void {
    this.config.uiTemplate = template
    this.widget.setUITemplate(template)

    // fire event for external listeners
    this.emit('template-change', template)
    // optional callback if provided
    // @ts-ignore - callback may not be present on config
    this.config.onTemplateChange?.(template)
  }

  // Update custom colors used by theme
  setCustomColors(colors: { primary?: string; background?: string }): void {
    // persist on config for getConfig()
    // @ts-ignore extend dynamic theme fields on config
    this.config.primaryColor = colors.primary ?? this.config['primaryColor']
    // @ts-ignore
    this.config.backgroundColor = colors.background ?? this.config['backgroundColor']
    this.widget.setCustomColors(colors)
  }

  setTemplate(templateId: string): void {
    this.config.templateId = templateId
    this.loadTemplate(templateId)
  }

  joinChat(): void {
    // For virtual chat simulation, we don't need socket connection
    // The simulation will handle message display automatically
    this.widget.hideJoinOverlay()

    this.emit('join', { userId: this.userId, username: this.username })
    this.config.onJoin?.({ userId: this.userId, username: this.username })
  }

  leaveChat(): void {
    // Stop simulation when leaving
    this.widget.stopSimulation()
  }

  sendMessage(content: string, messageType: 'text' | 'image' | 'file' = 'text'): Promise<void> {
    return this.widget.sendMessage(content, messageType)
  }

  // Simulation control methods
  startSimulation(): void {
    this.widget.startSimulation()
  }

  stopSimulation(): void {
    this.widget.stopSimulation()
  }

  pauseSimulation(): void {
    this.widget.pauseSimulation()
  }

  resumeSimulation(): void {
    this.widget.resumeSimulation()
  }

  // State getters
  isOpen(): boolean {
    return this.widget.isSimulationRunning // Use simulation state instead
  }

  isJoined(): boolean {
    return true // Always joined in simulation mode
  }

  getConfig(): ChatSDKConfig {
    return { ...this.config }
  }

  getMessages(): ChatMessage[] {
    return this.widget.messages
  }

  // Additional getters for simulation state
  get isSimulationRunning(): boolean {
    return this.widget.isSimulationRunning
  }

  get isSimulationPaused(): boolean {
    return this.widget.isSimulationPaused
  }

  get simulationEnded(): boolean {
    return this.widget.simulationEnded
  }

  get messageCount(): number {
    return this.widget.messageCount
  }
}
