import {
  ChatSDKConfig,
  ChatMessage,
  ChatState,
  VirtualUser,
  RealUser,
  ChatSDKError
} from '../types'
import { SimpleEventEmitter } from '../utils/event-emitter'
import {
  createElement,
  getElement,
  addStyles,
  createShadowRoot,
  injectCSS,
  escapeHTML,
  formatTimestamp,
  scrollToBottom,
  debounce,
  generateId
} from '../utils/dom'
import { ChatSimulator } from '../simulation/chat-simulator'
import { APIClient } from '../api/client'

export class ChatWidget extends SimpleEventEmitter {
  private config: ChatSDKConfig
  private container!: HTMLElement
  private shadowRoot!: ShadowRoot
  private widgetElement!: HTMLElement
  private messagesContainer!: HTMLElement
  private inputElement!: HTMLTextAreaElement
  private sendButton!: HTMLButtonElement
  private emojiButton!: HTMLButtonElement
  private imageButton!: HTMLButtonElement
  private fileInput!: HTMLInputElement
  private emojiPicker!: HTMLElement
  private emojiPanelOpen: boolean = false
  private state: ChatState
  private simulator: ChatSimulator
  private apiClient: APIClient
  private onlineCount: number = 0

  // Floating button
  private floatingButtonEl?: HTMLButtonElement

  // Theme system
  private currentTheme: 'whatsapp' | 'telegram' = 'whatsapp'
  private isDarkMode: boolean = false
  private customColors: { primary?: string; background?: string } = {}

  // Lazy rendering state
  private visibleStartIndex: number = 0
  private initialRenderCount: number
  private lazyLoadBatchSize: number

  constructor(config: ChatSDKConfig) {
    super()
    this.config = config

    // Initialize theme system
    this.currentTheme = (config.uiTemplate === 'telegram' ? 'telegram' : 'whatsapp')
    this.isDarkMode = config.theme === 'dark'
    this.customColors = {
      primary: config.primaryColor,
      background: config.backgroundColor
    }

    // Simulated online count (for header) - 500 ~ 800
    this.onlineCount = 500 + Math.floor(Math.random() * 301)

    // Lazy rendering config: render all by default unless explicitly limited
    this.initialRenderCount = this.config.initialRenderCount ?? Number.MAX_SAFE_INTEGER
    this.lazyLoadBatchSize = this.config.lazyLoadBatchSize ?? 20

    this.state = {
      isInitialized: false,
      isOpen: false,
      isJoined: false,
      isConnected: false,
      isSimulationRunning: false,
      isSimulationPaused: false,
      messages: [],
      virtualUsers: [],
      realUsers: [],
      typingUsers: [],
      simulationEnded: false,
      displayedMessageCount: 0,
      unreadCount: 0,
      lastReadMessageId: null
    }

    this.apiClient = new APIClient(config)
    this.simulator = new ChatSimulator(config, this.apiClient)
    this.setupSimulatorEvents()
    this.init()
  }

  private init(): void {
    try {
      this.setupContainer()
      this.createWidget()

      // Floating mode: start hidden and show floating button
      if (this.config.mode === 'floating') {
        this.widgetElement.style.display = 'none'
        this.createFloatingButton()
      }

      this.setupEventListeners()
      this.setupImageViewer()
      this.state.isInitialized = true
      this.emit('ready')

      // Initialize simulation
      this.initializeSimulation()
    } catch (error) {
      this.emit('error', new ChatSDKError(
        'Failed to initialize chat widget',
        'WIDGET_INIT_ERROR',
        error
      ))
    }
  }

  private setupSimulatorEvents(): void {
    this.simulator.on('initialized', (data) => {
      this.state.currentProject = data.project
      this.state.currentTemplate = data.template
      // Prefer rendering all messages by default; keep config override if provided
      if (this.config.initialRenderCount != null) {
        this.initialRenderCount = this.config.initialRenderCount
      } else {
        this.initialRenderCount = Number.MAX_SAFE_INTEGER
      }
      // Update header early
      const suffix = (this.config.language || 'en').startsWith('zh') ? '条消息' : 'messages'
      this.setTitle(data.project?.name || 'Chat', `0 ${suffix}`)
      // Hide loading placeholder once data is ready
      this.setLoading(false)
      this.emit('simulationInitialized', data)
    })

    this.simulator.on('message', (message: ChatMessage) => {
      // Ensure loading placeholder is removed before rendering
      this.setLoading(false)
      this.addMessage(message)
      this.state.displayedMessageCount++
      const suffix = (this.config.language || 'en').startsWith('zh') ? '\u6761\u6d88\u606f' : 'messages'
      const name = this.state.currentProject?.name || 'Chat'
      this.setTitle(name, `${this.state.displayedMessageCount} ${suffix}`)
    })

    this.simulator.on('messages-batch', (messages: ChatMessage[]) => {
      // Ensure loading placeholder is removed before rendering
      this.setLoading(false)
      this.addMessagesBulk(messages)
      this.state.displayedMessageCount += messages.length
      const suffix = (this.config.language || 'en').startsWith('zh') ? '\u6761\u6d88\u606f' : 'messages'
      const name = this.state.currentProject?.name || 'Chat'
      this.setTitle(name, `${this.state.displayedMessageCount} ${suffix}`)
      // Additional scroll to bottom after batch processing
      setTimeout(() => {
        this.scrollToBottom(true)
      }, 100)
    })

    this.simulator.on('simulationStart', () => {
      this.state.isSimulationRunning = true
      this.state.isSimulationPaused = false
      this.config.onSimulationStart?.()
    })

    this.simulator.on('simulationEnd', () => {
      this.state.isSimulationRunning = false
      this.state.simulationEnded = true
      this.config.onSimulationEnd?.()
    })

    this.simulator.on('simulationPause', () => {
      this.state.isSimulationPaused = true
    })

    this.simulator.on('simulationResume', () => {
      this.state.isSimulationPaused = false
    })

    this.simulator.on('error', (error) => {
      this.emit('error', error)
    })
  }

  private async initializeSimulation(): Promise<void> {
    try {
      await this.simulator.initialize()
    } catch (error) {
      this.emit('error', new ChatSDKError(
        'Failed to initialize simulation',
        'SIMULATION_INIT_ERROR',
        error
      ))
    }
  }

  private setupContainer(): void {
    const target = getElement(this.config.container)
    if (!target) {
      throw new ChatSDKError(
        'Container element not found',
        'CONTAINER_NOT_FOUND'
      )
    }

    // Avoid attaching a shadow root directly to <body> or <html>, which would
    // replace the page's light DOM and visually cover original content.
    const tag = (target as HTMLElement).tagName?.toUpperCase()
    const isBodyLike = tag === 'BODY' || tag === 'HTML'

    if (isBodyLike) {
      const host = document.createElement('div')
      host.className = 'chat-sdk-host'
      // The host should not affect page layout; it's only a holder for shadow DOM
      host.style.position = 'static'
      host.style.width = '0'
      host.style.height = '0'
      document.body.appendChild(host)
      this.container = host
    } else {
      this.container = target as HTMLElement
    }

    // Create shadow DOM for style isolation
    this.shadowRoot = createShadowRoot(this.container)

    // Inject styles - load CSS content
    const styles = this.getDefaultStyles()
    injectCSS(this.shadowRoot, styles)
  }

  private createWidget(): void {
    // Guard against accidental re-rendering that would wipe existing messages
    if (this.widgetElement && this.messagesContainer) {
      return
    }
    this.widgetElement = createElement('div', 'chat-sdk-container')

    // Apply initial theme class based on config
    const initialTemplate = (this.config.uiTemplate === 'telegram') ? 'telegram' : 'whatsapp'
    this.currentTheme = initialTemplate
    this.widgetElement.classList.add(`${initialTemplate}-theme`)

    // Apply dark mode only for telegram
    if (initialTemplate === 'telegram' && this.config.theme === 'dark') {
      this.widgetElement.classList.add('dark')
      this.isDarkMode = true
    }

    // Apply fullscreen dimensions
    this.widgetElement.style.position = 'fixed'
    this.widgetElement.style.top = '0'
    this.widgetElement.style.left = '0'
    this.widgetElement.style.width = '100vw'
    this.widgetElement.style.height = '100vh'
    this.widgetElement.style.zIndex = String(this.config.zIndex ?? 2147483000)

    // Create widget structure
    this.widgetElement.innerHTML = `
      <div class="chat-sdk-header">
        <div class="chat-sdk-header-left">
          <div class="chat-sdk-title" id="chat-title"></div>
          <div class="chat-sdk-subtitle" id="chat-subtitle"></div>
        </div>
        <button class="chat-sdk-close-btn" type="button">
          <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
            <path d="M8 7.293l2.146-2.147a.5.5 0 01.708.708L8.707 8l2.147 2.146a.5.5 0 01-.708.708L8 8.707l-2.146 2.147a.5.5 0 01-.708-.708L7.293 8 5.146 5.854a.5.5 0 01.708-.708L8 7.293z"/>
          </svg>
        </button>
      </div>

      <div class="chat-sdk-messages" id="messages-container">
        <div class="chat-sdk-loading">
          <div class="chat-sdk-spinner"></div>
          Loading chat...
        </div>
      </div>

      <div class="chat-sdk-input-area">
        <button class="chat-sdk-icon-btn chat-sdk-emoji-btn" type="button" id="emoji-button" aria-label="Emoji">
          <span>😊</span>
        </button>
        <button class="chat-sdk-icon-btn chat-sdk-image-btn" type="button" id="image-button" aria-label="Image">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14h18zM5 5h14v8l-3-3-4 5-3-4-4 4V5z"/></svg>
        </button>
        <textarea
          class="chat-sdk-input"
          placeholder="Type a message..."
          rows="1"
          id="message-input"
        ></textarea>
        <input type="file" accept="image/*" id="image-input" style="display:none" />
        <button class="chat-sdk-send-btn" type="button" id="send-button" disabled>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M15.854.146a.5.5 0 01.11.54l-5.819 14.547a.75.75 0 01-1.329.124l-3.178-4.995L.643 7.184a.75.75 0 01.124-1.33L15.314.037a.5.5 0 01.54.11z"/>
          </svg>
        </button>
      </div>
      <div class="chat-sdk-emoji-picker" id="emoji-picker" style="display:none">
        <div class="chat-sdk-emoji-grid">
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😀">😀</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😁">😁</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😂">😂</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="🤣">🤣</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😊">😊</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😍">😍</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="😎">😎</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="🤔">🤔</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="👍">👍</button>
          <button type="button" class="chat-sdk-emoji-item" data-emoji="🙏">🙏</button>
        </div>
      </div>
    `

    // Get references to key elements
    this.messagesContainer = this.widgetElement.querySelector('#messages-container')!
    this.inputElement = this.widgetElement.querySelector('#message-input') as HTMLTextAreaElement
    this.sendButton = this.widgetElement.querySelector('#send-button') as HTMLButtonElement
    this.emojiButton = this.widgetElement.querySelector('#emoji-button') as HTMLButtonElement
    this.imageButton = this.widgetElement.querySelector('#image-button') as HTMLButtonElement
    this.fileInput = this.widgetElement.querySelector('#image-input') as HTMLInputElement
    this.emojiPicker = this.widgetElement.querySelector('#emoji-picker') as HTMLElement

    this.shadowRoot.appendChild(this.widgetElement)
  }

  private setupEventListeners(): void {
    // Close button
    const closeBtn = this.widgetElement.querySelector('.chat-sdk-close-btn')
    closeBtn?.addEventListener('click', () => this.close())

    // Lazy-load on scroll (prepend older messages when near top)
    this.messagesContainer.addEventListener('scroll', this.handleScrollLazyLoad.bind(this))

    // Input handling
    this.inputElement.addEventListener('input', this.handleInputChange.bind(this))
    this.inputElement.addEventListener('keydown', this.handleKeyDown.bind(this))

    // Send button
    this.sendButton.addEventListener('click', this.handleSendMessage.bind(this))

    // Auto-resize textarea
    this.inputElement.addEventListener('input', this.autoResizeTextarea.bind(this))

    // Emoji picker
    this.emojiButton?.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.toggleEmojiPicker(!this.emojiPanelOpen)
    })
    this.emojiPicker?.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement
      const btn = target.closest('.chat-sdk-emoji-item') as HTMLElement | null
      if (btn && btn.hasAttribute('data-emoji')) {
        const emoji = btn.getAttribute('data-emoji') || ''
        this.insertEmojiAtCursor(emoji)
        this.toggleEmojiPicker(false)
      }
    })
    // Click outside to close emoji panel
    this.shadowRoot.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const insidePicker = target.closest('#emoji-picker')
      const isEmojiBtn = target.closest('#emoji-button')
      if (!insidePicker && !isEmojiBtn) {
        this.toggleEmojiPicker(false)
      }
    })

    // Image upload
    this.imageButton?.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.fileInput?.click()
    })
    this.fileInput?.addEventListener('change', this.handleImageSelected.bind(this))

    // Global ESC to close when open
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.state.isOpen) {
        this.close()
      }
    })
  }

  private createFloatingButton(): void {
    if (!this.shadowRoot) return

    const cfg = this.config.floatingButton || {}
    const pos = cfg.position || 'bottom-right'
    const z = String(cfg.zIndex ?? this.config.zIndex ?? 2147483000)
    const offset = {
      top: cfg.offset?.top,
      right: cfg.offset?.right,
      bottom: cfg.offset?.bottom ?? 20,
      left: cfg.offset?.left
    }

    const btn = document.createElement('button')
    btn.className = 'chat-sdk-floating-btn'
    btn.setAttribute('aria-label', 'Open chat')

    // Basic icon with unread badge
    btn.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20 2H4a2 2 0 00-2 2v14l4-4h14a2 2 0 002-2V4a2 2 0 00-2-2z"/>
      </svg>
      <span class="chat-sdk-unread-badge" style="
        position: absolute;
        top: -2px;
        right: -2px;
        background: #ff4444;
        color: white;
        border-radius: 10px;
        min-width: 20px;
        height: 20px;
        display: none;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        border: 2px solid white;
        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
      "></span>
    `

    // Positioning
    btn.style.position = 'fixed'
    btn.style.zIndex = z
    btn.style.width = '56px'
    btn.style.height = '56px'
    btn.style.borderRadius = '9999px'
    btn.style.border = 'none'
    btn.style.cursor = 'pointer'
    btn.style.display = 'flex'
    btn.style.alignItems = 'center'
    btn.style.justifyContent = 'center'
    btn.style.color = '#fff'
    btn.style.boxShadow = '0 8px 20px rgba(0,0,0,0.2)'
    btn.style.background = 'linear-gradient(135deg, #2481cc 0%, #1c7cd6 100%)'
    btn.style.transition = 'transform .15s ease, box-shadow .15s ease, opacity .2s ease'

    // Apply offsets per position
    if (pos.includes('bottom')) {
      btn.style.bottom = (offset.bottom ?? 20) + 'px'
      btn.style.top = ''
    } else {
      btn.style.top = (offset.top ?? 20) + 'px'
      btn.style.bottom = ''
    }
    if (pos.includes('right')) {
      btn.style.right = (offset.right ?? 20) + 'px'
      btn.style.left = ''
    } else {
      btn.style.left = (offset.left ?? 20) + 'px'
      btn.style.right = ''
    }

    // Hover/active effects
    btn.addEventListener('mouseenter', () => {
      btn.style.transform = 'scale(1.06)'
      btn.style.boxShadow = '0 10px 24px rgba(0,0,0,0.24)'
    })
    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'scale(1)'
      btn.style.boxShadow = '0 8px 20px rgba(0,0,0,0.2)'
    })
    btn.addEventListener('mousedown', () => {
      btn.style.transform = 'scale(0.96)'
    })
    btn.addEventListener('mouseup', () => {
      btn.style.transform = 'scale(1.02)'
      setTimeout(() => (btn.style.transform = 'scale(1)'), 120)
    })

    // Open chat on click
    btn.addEventListener('click', (e) => {
      e.preventDefault()
      this.open()
    })

    this.shadowRoot.appendChild(btn)
    this.floatingButtonEl = btn as HTMLButtonElement
  }

  // Update unread message badge on floating button
  private updateUnreadBadge(): void {
    if (!this.floatingButtonEl) return

    const badge = this.floatingButtonEl.querySelector('.chat-sdk-unread-badge') as HTMLElement
    if (!badge) return

    const count = this.state.unreadCount
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : count.toString()
      badge.style.display = 'flex'
    } else {
      badge.style.display = 'none'
    }
  }

  // Mark all messages as read
  private markAllAsRead(): void {
    if (this.state.messages.length > 0) {
      const lastMessage = this.state.messages[this.state.messages.length - 1]
      this.state.lastReadMessageId = lastMessage.id
    }
    this.state.unreadCount = 0
    this.updateUnreadBadge()
  }

  // Increment unread count for new messages
  private incrementUnreadCount(): void {
    if (!this.state.isOpen) {
      this.state.unreadCount++
      this.updateUnreadBadge()
    }
  }


  // Toggle emoji picker visibility
  private toggleEmojiPicker(show?: boolean): void {
    const picker = this.emojiPicker
    if (!picker) return
    const next = typeof show === 'boolean' ? show : picker.style.display === 'none'
    picker.style.display = next ? 'block' : 'none'
    this.emojiPanelOpen = next
  }

  // Insert emoji at current cursor position in textarea
  private insertEmojiAtCursor(emoji: string): void {
    const el = this.inputElement
    const start = el.selectionStart || 0
    const end = el.selectionEnd || 0
    const before = el.value.substring(0, start)
    const after = el.value.substring(end)
    el.value = before + emoji + after
    const caret = start + emoji.length
    el.setSelectionRange(caret, caret)
    el.focus()
    this.handleInputChange()
    this.autoResizeTextarea()
  }

  // Simple heuristic: if content is very short and contains only emoji chars
  private isEmojiOnly(text: string): boolean {
    const trimmed = text.trim()
    if (!trimmed) return false
    if (trimmed.length > 6) return false
    let hasEmoji = false
    for (let i = 0; i < trimmed.length;) {
      const code = trimmed.codePointAt(i) || 0
      if (code > 0xffff) {
        i += 2
      } else {
        i += 1
      }
      if (code >= 0x1F000) {
        hasEmoji = true
      } else {
        return false
      }
    }
    return hasEmoji

  }

  // Handle image selection -> show failure message
  private async handleImageSelected(): Promise<void> {
    const input = this.fileInput
    if (!input || !input.files || input.files.length === 0) return
    const file = input.files[0]

    try {
      const dataUrl = await this.resizeImageFile(file, 1280, 0.85)

      // Show failed image message immediately
      const failedImage: ChatMessage = {
        id: `local-img-failed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        content: dataUrl,
        messageType: 'image',
        timestamp: new Date(),
        isOwnMessage: true,
        user: { id: this.config.userId || 'me', username: this.config.username || 'You' },
        failed: true
      }
      this.state.messages.push(failedImage)
      this.renderMessage(failedImage)
      this.scrollToBottom(true)

      // Clear input value so selecting the same file again still triggers change
      input.value = ''

      // Don't send to server - just show as failed
    } catch (e) {
      console.error('Image processing failed', e)
      this.emit('error', new ChatSDKError('Image processing failed', 'IMAGE_PROCESS_ERROR', e))
    }
  }

  // Resize image to a max dimension and return DataURL (JPEG)
  private resizeImageFile(file: File, maxDim: number = 1280, quality: number = 0.85): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        const ratio = Math.min(1, maxDim / Math.max(width, height))
        const canvas = document.createElement('canvas')
        if (ratio < 1) {
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          URL.revokeObjectURL(url)
          reject(new Error('Canvas not supported'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        URL.revokeObjectURL(url)
        resolve(dataUrl)
      }
      img.onerror = (err) => {
        URL.revokeObjectURL(url)
        reject(err)
      }
      img.src = url
    })
  }


  private handleInputChange(): void {
    const hasContent = this.inputElement.value.trim().length > 0
    const allowInput = (this.config.enableUserInput !== false) && (this.config.allowInput !== false)
    this.sendButton.disabled = !hasContent || !allowInput

    // Emit typing event
    if (hasContent && allowInput) {
      this.emit('typing')
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      this.handleSendMessage()
    }
  }

  private async handleSendMessage(): Promise<void> {
    const content = this.inputElement.value.trim()
    if (!content) return

    // Check if user input is enabled
    if (this.config.enableUserInput === false || this.config.allowInput === false) {
      return
    }

    const msgType: 'text' | 'emoji' = this.isEmojiOnly(content) ? 'emoji' : 'text'

    // Optimistic UI: render user's message immediately without waiting for network
    const pendingMessage: ChatMessage = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      content,
      messageType: msgType,
      timestamp: new Date(),
      isOwnMessage: true,
      user: {
        id: this.config.userId || 'me',
        username: this.config.username || 'You'
      }
    }
    this.state.messages.push(pendingMessage)
    this.renderMessage(pendingMessage)
    this.scrollToBottom(true)

    // Clear input immediately
    this.inputElement.value = ''
    this.sendButton.disabled = true
    this.autoResizeTextarea()

    // Fire-and-forget actual send; polling will later fetch the server copy
    this.simulator.sendMessage(content, msgType).catch((error) => {
      console.error('Failed to send message:', error)
      this.emit('error', new ChatSDKError(
        'Failed to send message',
        'SEND_MESSAGE_ERROR',
        error
      ))
    })
  }

  private autoResizeTextarea(): void {
    this.inputElement.style.height = 'auto'
    this.inputElement.style.height = Math.min(this.inputElement.scrollHeight, 100) + 'px'
  }

  // Public API methods
  open(): void {
    if (this.state.isOpen) return

    // Hide floating button if present
    if (this.floatingButtonEl) {
      this.floatingButtonEl.style.display = 'none'
    }

    // Smooth fade-in
    this.widgetElement.style.opacity = '0'
    this.widgetElement.style.display = 'flex'
    requestAnimationFrame(() => {
      this.widgetElement.style.transition = 'opacity .2s ease'
      this.widgetElement.style.opacity = '1'
    })

    this.state.isOpen = true

    // Clear unread messages when opening chat
    this.markAllAsRead()

    this.emit('open')

    // Ensure header count is up-to-date on reopen
    const suffix = (this.config.language || 'en').startsWith('zh') ? '条消息' : 'messages'
    const name = this.state.currentProject?.name || 'Chat'
    this.setTitle(name, `${this.state.displayedMessageCount} ${suffix}`)

    // When widget was hidden, previous scroll-to-bottom calls may have been ignored.
    // After it becomes visible, force scroll to bottom on next paint (and as a fallback).
    this.scrollToBottom(true)
    requestAnimationFrame(() => this.scrollToBottom(true))
    setTimeout(() => this.scrollToBottom(true), 0)
  }

  close(): void {
    if (!this.state.isOpen) return

    // Smooth fade-out then hide
    this.widgetElement.style.transition = 'opacity .2s ease'
    this.widgetElement.style.opacity = '0'
    setTimeout(() => {
      this.widgetElement.style.display = 'none'
      // Show floating button back
      if (this.floatingButtonEl) {
        this.floatingButtonEl.style.display = 'flex'
      }
    }, 200)

    this.state.isOpen = false
    this.emit('close')
  }

  setTitle(title: string, subtitle?: string): void {
    const titleEl = this.widgetElement?.querySelector('#chat-title') as HTMLElement | null
    const subtitleEl = this.widgetElement?.querySelector('#chat-subtitle') as HTMLElement | null

    if (this.currentTheme === 'telegram') {
      if (titleEl) titleEl.textContent = title || 'Chat'
      if (subtitleEl) {
        const isZh = (this.config.language || 'zh').startsWith('zh')
        subtitleEl.textContent = isZh ? `${this.onlineCount} 人在线` : `${this.onlineCount} online`
        subtitleEl.style.display = 'block'
      }
    } else {
      // WhatsApp: keep header minimal
      if (titleEl) titleEl.textContent = ''
      if (subtitleEl) subtitleEl.textContent = ''
    }
  }


  private buildMessageElement(message: ChatMessage, prev?: ChatMessage): HTMLElement {
    const messageElement = createElement('div', 'chat-sdk-message')
    if (message.isOwnMessage) {
      messageElement.classList.add('own')
    }

    // Grouping: hide repeated avatar/username if same sender within threshold
    const grouped = prev ? this.shouldGroupWithPrev(prev, message) : false
    if (grouped) {
      messageElement.classList.add('grouped')
    }

    // Do not show avatar for user's own messages
    let avatar: HTMLElement | null = null
    if (!message.isOwnMessage) {
      avatar = this.createAvatar(message)
      if (grouped && avatar) {
        // Keep layout but visually hide avatar
        (avatar as HTMLElement).style.visibility = 'hidden'
      }
    }

    const showUsername = !message.isOwnMessage && !grouped
    const timestampInside = this.currentTheme === 'whatsapp'
    const showReadStatus = this.currentTheme === 'telegram' && message.isOwnMessage
    const content = this.createMessageContent(message, showUsername, timestampInside, showReadStatus)

    if (avatar) {
      messageElement.appendChild(avatar)
    }
    messageElement.appendChild(content)
    return messageElement
  }

  private shouldGroupWithPrev(prev: ChatMessage, current: ChatMessage): boolean {
    // Allow opt-out via config
    // @ts-ignore - optional field
    if (this.config.groupMessages === false) return false
    // @ts-ignore - optional field
    const thresholdSec: number = this.config.groupTimeThresholdSec ?? 120

    const sameOwn = prev.isOwnMessage === current.isOwnMessage
    const sameVirtual = prev.virtualUser?.id && prev.virtualUser?.id === current.virtualUser?.id
    const sameReal = prev.user?.id && prev.user?.id === current.user?.id
    const sameSender = sameOwn && (sameVirtual || sameReal || (prev.isOwnMessage && current.isOwnMessage))
    const diffSec = Math.abs(current.timestamp.getTime() - prev.timestamp.getTime()) / 1000
    return !!sameSender && diffSec <= thresholdSec
  }


  private handleScrollLazyLoad(): void {
    // If near top and there are older messages not yet rendered, prepend a batch
    if (this.messagesContainer.scrollTop <= 20 && this.visibleStartIndex > 0) {
      const prevHeight = this.messagesContainer.scrollHeight
      const loadCount = this.lazyLoadBatchSize
      const newStart = Math.max(0, this.visibleStartIndex - loadCount)
      const toPrepend = this.state.messages.slice(newStart, this.visibleStartIndex)

      const frag = document.createDocumentFragment()
      for (const msg of toPrepend) {
        const el = this.buildMessageElement(msg)
        frag.appendChild(el)
      }

      // Insert at the very top
      this.messagesContainer.insertBefore(frag, this.messagesContainer.firstChild)
      this.visibleStartIndex = newStart

      // Keep scroll position stable
      const newHeight = this.messagesContainer.scrollHeight
      this.messagesContainer.scrollTop += (newHeight - prevHeight)
    }
  }

  setLoading(loading: boolean): void {
    if (loading) {
      // Add loading placeholder if not already present, without clearing existing messages
      const existing = this.messagesContainer.querySelector('.chat-sdk-loading')
      if (!existing) {
        const wrapper = document.createElement('div')
        wrapper.className = 'chat-sdk-loading'
        wrapper.innerHTML = `
          <div class="chat-sdk-spinner"></div>
          Loading chat...
        `
        this.messagesContainer.appendChild(wrapper)
      }
    } else {
      // Only remove the loading placeholder; keep rendered messages intact
      const loadingEl = this.messagesContainer.querySelector('.chat-sdk-loading')
      loadingEl?.remove()
    }
  }

  showJoinOverlay(): void {
    const overlay = createElement('div', 'chat-sdk-overlay')
    overlay.innerHTML = `
      <div class="chat-sdk-join-card">
        <h3 class="chat-sdk-join-title">Join the conversation</h3>
        <p class="chat-sdk-join-description">
          Click below to join this group chat and start interacting with other members.
        </p>
        <button class="chat-sdk-join-btn" type="button">Join Chat</button>
      </div>
    `

    const joinBtn = overlay.querySelector('.chat-sdk-join-btn')
    joinBtn?.addEventListener('click', () => {
      this.hideJoinOverlay()
      this.emit('join-requested')
    })

    this.widgetElement.appendChild(overlay)
  }

  hideJoinOverlay(): void {
    const overlay = this.widgetElement.querySelector('.chat-sdk-overlay')
    if (overlay) {
      overlay.remove()
    }
  }

  addMessage(message: ChatMessage): void {
    // De-duplication for own messages (optimistic UI echo)
    if (message.isOwnMessage) {
      for (let i = this.state.messages.length - 1; i >= 0; i--) {
        const prev = this.state.messages[i]
        if (prev.isOwnMessage && prev.content === message.content) {
          const diff = Math.abs(message.timestamp.getTime() - prev.timestamp.getTime())
          if (diff <= 10000) {
            // Consider this a server echo of the just-sent message; ignore to avoid duplicate
            return
          }
          break
        }
      }
    }

    // Check for exact duplicate by id
    const existingMessage = this.state.messages.find(m => m.id === message.id)
    if (existingMessage) {
      console.warn('Duplicate message detected and ignored:', message.id)
      return
    }

    this.state.messages.push(message)
    this.renderMessage(message)

    // Increment unread count if chat is closed and message is not from current user
    if (!message.isOwnMessage) {
      this.incrementUnreadCount()
    }

    // On new message, always scroll to bottom to show latest content
    this.scrollToBottom(true)
  }

  addMessagesBulk(messages: ChatMessage[]): void {
    if (!messages || messages.length === 0) return

    const existing = this.messagesContainer.querySelectorAll('.chat-sdk-message').length

    if (existing === 0) {
      // Initial load: replace all messages and sort by timestamp
      this.state.messages = [...messages].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

      // Only render the last N messages for performance
      const total = this.state.messages.length
      const initialCount = this.initialRenderCount
      this.visibleStartIndex = Math.max(0, total - initialCount)
      const slice = this.state.messages.slice(this.visibleStartIndex)

      const frag = document.createDocumentFragment()
      let prev: ChatMessage | undefined
      for (const msg of slice) {
        const el = this.buildMessageElement(msg, prev)
        frag.appendChild(el)
        prev = msg
      }
      this.messagesContainer.appendChild(frag)
      // Ensure scroll to bottom happens after DOM is fully rendered
      setTimeout(() => {
        this.scrollToBottom(true)
      }, 0)
    } else {
      // Subsequent batches: merge with deduplication and re-sort all messages
      const existingIds = new Set(this.state.messages.map(m => m.id))
      const newMessages = messages.filter(m => !existingIds.has(m.id))

      if (newMessages.length > 0) {
        this.state.messages.push(...newMessages)
        this.state.messages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

        // Clear and re-render all messages to maintain proper order
        this.messagesContainer.innerHTML = ''

        const total = this.state.messages.length
        const initialCount = this.initialRenderCount
        this.visibleStartIndex = Math.max(0, total - initialCount)
        const slice = this.state.messages.slice(this.visibleStartIndex)

        const frag = document.createDocumentFragment()
        let prev: ChatMessage | undefined
        for (const msg of slice) {
          const el = this.buildMessageElement(msg, prev)
          frag.appendChild(el)
          prev = msg
        }
        this.messagesContainer.appendChild(frag)
        this.scrollToBottom()
      }
    }
  }

  private reRenderAllMessages(): void {
    // Clear existing messages
    this.messagesContainer.innerHTML = ''

    // Re-render all visible messages
    const total = this.state.messages.length
    const startIndex = Math.max(0, total - this.initialRenderCount)
    const visibleMessages = this.state.messages.slice(startIndex)

    visibleMessages.forEach(message => {
      this.renderMessage(message)
    })

    this.scrollToBottom()
  }

  private renderMessage(message: ChatMessage): void {
    const idx = this.state.messages.length - 1
    const prev = idx > 0 ? this.state.messages[idx - 1] as ChatMessage : undefined
    const el = this.buildMessageElement(message, prev)
    this.messagesContainer.appendChild(el)
  }

  private createAvatar(message: ChatMessage): HTMLElement {
    const avatar = createElement('div', 'chat-sdk-message-avatar')

    if (message.virtualUser?.avatar) {
      avatar.style.backgroundImage = `url(${message.virtualUser.avatar})`
      avatar.style.backgroundSize = 'cover'
      avatar.style.backgroundPosition = 'center'
    } else if (message.user?.avatar) {
      avatar.style.backgroundImage = `url(${message.user.avatar})`
      avatar.style.backgroundSize = 'cover'
      avatar.style.backgroundPosition = 'center'
    } else {
      const username = message.virtualUser?.username || message.user?.username || 'U'
      avatar.textContent = username.charAt(0).toUpperCase()
    }

    return avatar
  }

  private createMessageContent(
    message: ChatMessage,
    showUsername: boolean = true,
    timestampInside: boolean = false,
    showReadStatus: boolean = false
  ): HTMLElement {
    const content = createElement('div', 'chat-sdk-message-content')

    const username = message.virtualUser?.displayName ||
                    message.virtualUser?.username ||
                    message.user?.username ||
                    'Unknown'

    // Build message bubble content based on message type
    let bubbleContent = ''

    if (message.messageType === 'image') {
      // Handle pure image messages
      const failedClass = message.failed ? ' failed' : ''
      bubbleContent = `
        <div class="chat-sdk-message-image${failedClass}">
          <img src="${escapeHTML(message.content)}" alt="Image"
               style="max-width: 100%; height: auto; cursor: pointer;"
               data-image-url="${escapeHTML(message.content)}"
               class="chat-sdk-image-preview" />
        </div>
      `
    } else if (message.messageType === 'emoji') {
      // Handle emoji messages
      bubbleContent = `<div class="chat-sdk-message-emoji" style="font-size: 2em; line-height: 1;">${escapeHTML(message.content)}</div>`
    } else {
      // Handle text messages
      bubbleContent = `<p class="chat-sdk-message-text">${escapeHTML(message.content)}</p>`
    }

    const timeText = `${formatTimestamp(message.timestamp, this.config.language)}`
    const readHTML = showReadStatus ? `<span class="chat-sdk-read-status">✓✓</span>` : ''

    // Add failed status indicator for own messages (Telegram style)
    const failedIndicator = message.failed && message.isOwnMessage ?
      `<div class="chat-sdk-message-failed-indicator">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="8" cy="8" r="8" fill="#ff4444"/>
          <path d="M8 4v4M8 10h.01" stroke="white" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>` : ''

    if (timestampInside) {
      content.innerHTML = `
        ${showUsername && !message.isOwnMessage ? `<div class="chat-sdk-message-username">${escapeHTML(username)}</div>` : ''}
        <div class="chat-sdk-message-bubble">
          ${bubbleContent}
          <div class="chat-sdk-message-time-inside">${timeText}${readHTML ? ' ' + readHTML : ''}</div>
        </div>
        ${failedIndicator}
      `
    } else {
      content.innerHTML = `
        ${showUsername && !message.isOwnMessage ? `<div class="chat-sdk-message-username">${escapeHTML(username)}</div>` : ''}
        <div class="chat-sdk-message-bubble">
          ${bubbleContent}
        </div>
        <div class="chat-sdk-message-time">${timeText}${readHTML ? ' ' + readHTML : ''}</div>
        ${failedIndicator}
      `
    }

    // Add click event listener for image preview
    const imageElement = content.querySelector('.chat-sdk-image-preview')
    if (imageElement) {
      imageElement.addEventListener('click', (e) => {
        e.preventDefault()
        const imageUrl = (e.target as HTMLElement).getAttribute('data-image-url')
        if (imageUrl) {
          this.showImagePreview(imageUrl)
        }
      })
    }

    return content
  }

  private scrollToBottom(force: boolean = false): void {
    const c = this.messagesContainer
    if (force) {
      scrollToBottom(c)
      return
    }
    const isNearBottom = (c.scrollTop + c.clientHeight) >= (c.scrollHeight - 40)
    if (isNearBottom) {
      scrollToBottom(c)
    }
  }

  private setupImageViewer(): void {
    // Add click event delegation for image previews
    this.messagesContainer.addEventListener('click', (event) => {
      const target = event.target as HTMLElement
      if (target.classList.contains('chat-sdk-image-preview')) {
        const imageUrl = target.getAttribute('data-image-url')
        if (imageUrl) {
          this.openImageViewer(imageUrl)
        }
      }
    })
  }

  private openImageViewer(imageUrl: string): void {
    // Create image viewer modal
    const modal = createElement('div', 'chat-sdk-image-modal')
    modal.innerHTML = `
      <div class="chat-sdk-image-backdrop">
        <div class="chat-sdk-image-container">
          <button class="chat-sdk-image-close" aria-label="Close">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
          <img class="chat-sdk-image-full" src="${escapeHTML(imageUrl)}" alt="Full size image" />
        </div>
      </div>
    `

    // Add to shadow root
    this.shadowRoot.appendChild(modal)

    // Setup close handlers
    const closeBtn = modal.querySelector('.chat-sdk-image-close')
    const backdrop = modal.querySelector('.chat-sdk-image-backdrop')

    const closeModal = () => {
      modal.remove()
    }

    closeBtn?.addEventListener('click', closeModal)
    backdrop?.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal()
      }
    })

    // Close on Escape key
    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModal()
        document.removeEventListener('keydown', handleKeydown)
      }
    }
    document.addEventListener('keydown', handleKeydown)

    // Animate in
    requestAnimationFrame(() => {
      modal.classList.add('chat-sdk-image-modal-open')
    })
  }

  private showImagePreview(imageUrl: string): void {
    // Create modal overlay
    const modal = createElement('div', 'chat-sdk-image-modal')
    modal.innerHTML = `
      <div class="chat-sdk-image-modal-overlay">
        <div class="chat-sdk-image-modal-content">
          <button class="chat-sdk-image-modal-close">&times;</button>
          <img src="${escapeHTML(imageUrl)}" alt="Image Preview" class="chat-sdk-image-modal-img" />
        </div>
      </div>
    `

    // Add to widget
    this.widgetElement.appendChild(modal)

    // Add event listeners
    const closeBtn = modal.querySelector('.chat-sdk-image-modal-close')
    const overlay = modal.querySelector('.chat-sdk-image-modal-overlay')

    const closeModal = () => {
      modal.remove()
    }

    closeBtn?.addEventListener('click', closeModal)
    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal()
      }
    })

    // Close on Escape key
    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModal()
        document.removeEventListener('keydown', handleKeydown)
      }
    }
    document.addEventListener('keydown', handleKeydown)
  }

  setJoined(joined: boolean): void {
    this.state.isJoined = joined
    // Re-evaluate input availability based on config
    this.handleInputChange()
  }

  setUITemplate(template: 'whatsapp' | 'telegram'): void {
    this.currentTheme = template
    this.config.uiTemplate = template

    // Remove existing theme classes
    this.widgetElement.classList.remove('whatsapp-theme', 'telegram-theme', 'dark')

    // Add new theme class
    this.widgetElement.classList.add(`${template}-theme`)

    // Add dark mode class if enabled for Telegram
    if (template === 'telegram' && this.isDarkMode) {
      this.widgetElement.classList.add('dark')
    }

    // Update styles based on template
    this.updateThemeStyles()

    // Re-render messages with new theme
    this.reRenderAllMessages()
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.isDarkMode = theme === 'dark'
    this.config.theme = theme

    // Dark mode only applies to Telegram theme
    if (this.currentTheme === 'telegram') {
      if (this.isDarkMode) {
        this.widgetElement.classList.add('dark')
      } else {
        this.widgetElement.classList.remove('dark')
      }
      this.updateThemeStyles()
    }
  }

  setCustomColors(colors: { primary?: string; background?: string }): void {
    this.customColors = { ...this.customColors, ...colors }
    this.config.primaryColor = colors.primary
    this.config.backgroundColor = colors.background
    this.updateThemeStyles()
  }

  private updateThemeStyles(): void {
    const template = this.currentTheme
    const isDark = this.isDarkMode && template === 'telegram'

    // Update CSS custom properties for dynamic theming
    const root = this.shadowRoot || document.documentElement

    if (template === 'whatsapp') {
      this.setCSSProperty(root, '--chat-primary-color', this.customColors.primary || '#25D366')
      this.setCSSProperty(root, '--chat-background-color', this.customColors.background || '#ECE5DD')
      this.setCSSProperty(root, '--chat-message-own-bg', '#DCF8C6')
      this.setCSSProperty(root, '--chat-message-other-bg', '#FFFFFF')
      this.setCSSProperty(root, '--chat-header-bg', 'linear-gradient(135deg, #075e54 0%, #128c7e 100%)')
    } else if (template === 'telegram') {
      if (isDark) {
        this.setCSSProperty(root, '--chat-primary-color', this.customColors.primary || '#4FC3F7')
        this.setCSSProperty(root, '--chat-background-color', this.customColors.background || '#212121')
        this.setCSSProperty(root, '--chat-message-own-bg', 'linear-gradient(135deg, #4fc3f7 0%, #29b6f6 100%)')
        this.setCSSProperty(root, '--chat-message-other-bg', '#2F2F2F')
        this.setCSSProperty(root, '--chat-header-bg', 'linear-gradient(135deg, #1976d2 0%, #1565c0 100%)')
        this.setCSSProperty(root, '--chat-text-color', '#FFFFFF')
      } else {
        this.setCSSProperty(root, '--chat-primary-color', this.customColors.primary || '#2481CC')
        this.setCSSProperty(root, '--chat-background-color', this.customColors.background || '#FFFFFF')
        this.setCSSProperty(root, '--chat-message-own-bg', 'linear-gradient(135deg, #4fc3f7 0%, #29b6f6 100%)')
        this.setCSSProperty(root, '--chat-message-other-bg', '#F1F1F1')
        this.setCSSProperty(root, '--chat-header-bg', 'linear-gradient(135deg, #2481cc 0%, #1c7cd6 100%)')
        this.setCSSProperty(root, '--chat-text-color', '#000000')
      }
    }
  }

  private setCSSProperty(root: ShadowRoot | HTMLElement, property: string, value: string): void {
    if (root instanceof ShadowRoot) {
      // For shadow DOM, we need to update the style element
      const styleElement = root.querySelector('style')
      if (styleElement) {
        const currentCSS = styleElement.textContent || ''
        const propertyRegex = new RegExp(`${property}\\s*:\\s*[^;]+;`, 'g')
        const newProperty = `${property}: ${value};`

        if (propertyRegex.test(currentCSS)) {
          styleElement.textContent = currentCSS.replace(propertyRegex, newProperty)
        } else {
          // Add to root selector
          const rootSelectorRegex = /:host\s*\{([^}]*)\}/
          if (rootSelectorRegex.test(currentCSS)) {
            styleElement.textContent = currentCSS.replace(rootSelectorRegex, (_match, content) => {
              return `:host { ${content} ${newProperty} }`
            })
          } else {
            styleElement.textContent = `:host { ${newProperty} }\n${currentCSS}`
          }
        }
      }
    } else {
      // For regular DOM
      (root as HTMLElement).style.setProperty(property, value)
    }
  }


  getState(): ChatState {
    return { ...this.state }
  }

  private getDefaultStyles(): string {
    return `
      :host {
        --chat-primary-color: #25D366;
        --chat-background-color: #ECE5DD;
        --chat-message-own-bg: #DCF8C6;
        --chat-message-other-bg: #FFFFFF;
        --chat-header-bg: linear-gradient(135deg, #075e54 0%, #128c7e 100%);
        --chat-text-color: #333333;
        --chat-border-radius-message: 18px;
        --chat-border-radius-input: 25px;
      }

      .chat-sdk-container {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        font-size: 14px;
        line-height: 1.5;
        color: var(--chat-text-color);
        background: var(--chat-background-color);
        border-radius: 12px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
        overflow: hidden;
        display: flex;
        flex-direction: column;
        position: relative;
        max-width: 100%;
        max-height: 100%;
      }

      .chat-sdk-container * {
        box-sizing: border-box;
      }

      /* WhatsApp Theme */
      .chat-sdk-container.whatsapp-theme .chat-sdk-header {
        background: linear-gradient(135deg, #075e54 0%, #128c7e 100%);
        color: white;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        min-height: 60px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.12);
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-header-left { display: none; }

      .chat-sdk-container.whatsapp-theme .chat-sdk-messages {
        background-color: #ece5dd;
        background-image: url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23e5ddd5' fill-opacity='0.08'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
      }

      .chat-sdk-container.whatsapp-theme {
        --chat-primary-color: #25D366;
        --chat-background-color: #ECE5DD;
        --chat-message-own-bg: #DCF8C6;
        --chat-message-other-bg: #FFFFFF;
        --chat-header-bg: linear-gradient(135deg, #075e54 0%, #128c7e 100%);
        --chat-text-color: #303030;
        --chat-border-radius-message: 18px;
        --chat-border-radius-input: 25px;
      }

      .chat-sdk-container.whatsapp-theme .chat-sdk-message.own .chat-sdk-message-bubble {
        background: var(--chat-message-own-bg);
        color: var(--chat-text-color);
        border-radius: var(--chat-border-radius-message) var(--chat-border-radius-message) 4px var(--chat-border-radius-message);
      }

      .chat-sdk-container.whatsapp-theme .chat-sdk-message:not(.own) .chat-sdk-message-bubble {
        background: var(--chat-message-other-bg);
        color: var(--chat-text-color);
        border-radius: var(--chat-border-radius-message) var(--chat-border-radius-message) var(--chat-border-radius-message) 4px;
      }

      /* WhatsApp input + details */
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-avatar {
        width: 28px;
        height: 28px;
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-content {
        max-width: 70%;
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-bubble {
        box-shadow: 0 1px 1px rgba(0,0,0,0.06);
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-input-area {
        background: #f0f2f5;
        border-top: none;
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-input {
        background: #fff;
        border: none;
        border-radius: 22px;
        padding: 10px 14px;
        box-shadow: inset 0 1px 0 rgba(0,0,0,0.02);
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-send-btn {
        background: #25D366;
        box-shadow: 0 2px 4px rgba(0,0,0,0.12);
      }


      /* Telegram Theme */
      .chat-sdk-container.telegram-theme {
        --chat-primary-color: #2481CC;
        --chat-background-color: #FFFFFF;
        --chat-message-own-bg: linear-gradient(135deg, #4fc3f7 0%, #29b6f6 100%);
        --chat-message-other-bg: #F1F1F1;
        --chat-header-bg: linear-gradient(135deg, #2481cc 0%, #1c7cd6 100%);
        --chat-text-color: #000000;
        --chat-border-radius-message: 12px;
        --chat-border-radius-input: 12px;

      /* Telegram input + details */
      .chat-sdk-container.telegram-theme .chat-sdk-message-content {
        max-width: 75%;
      }
      .chat-sdk-container.telegram-theme .chat-sdk-message-bubble {
        box-shadow: 0 1px 1px rgba(0,0,0,0.06);
      }
      .chat-sdk-container.telegram-theme .chat-sdk-input-area {
        background: #ffffff;
        border-top: 1px solid #e6e6e6;
      }
      .chat-sdk-container.telegram-theme .chat-sdk-input {
        background: #fff;
        border: 1px solid #cfd6dd;
        border-radius: 12px;
        padding: 9px 14px;
      }
      .chat-sdk-container.telegram-theme .chat-sdk-send-btn {
        background: #2481CC;
        border-radius: 10px;
        width: 38px;
        height: 36px;
        box-shadow: none;
      }
      /* Telegram dark */
      .chat-sdk-container.telegram-theme.dark .chat-sdk-input-area {
        background: #1f1f1f;
        border-top: 1px solid #2a2a2a;
      }
      .chat-sdk-container.telegram-theme.dark .chat-sdk-input {
        background: #2b2b2b;
        color: #e0e0e0;
        border-color: #444;
      }
      .chat-sdk-container.telegram-theme.dark .chat-sdk-send-btn {
        background: #1976d2;
      }


      .chat-sdk-container.telegram-theme .chat-sdk-header {
        background: var(--chat-header-bg);
        color: white;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 60px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.12);
      }

      .chat-sdk-container.telegram-theme .chat-sdk-messages {
        background-color: var(--chat-background-color);
      }

      .chat-sdk-container.telegram-theme .chat-sdk-message.own .chat-sdk-message-bubble {
        background: var(--chat-message-own-bg);
        color: white;
        border-radius: var(--chat-border-radius-message) var(--chat-border-radius-message) 4px var(--chat-border-radius-message);
      }

      .chat-sdk-container.telegram-theme .chat-sdk-message:not(.own) .chat-sdk-message-bubble {
        background: var(--chat-message-other-bg);
        color: var(--chat-text-color);
        border-radius: var(--chat-border-radius-message) var(--chat-border-radius-message) var(--chat-border-radius-message) 4px;
      }

      /* Telegram Dark Theme */
      .chat-sdk-container.telegram-theme.dark {
        --chat-background-color: #212121;
        --chat-message-other-bg: #2F2F2F;
        --chat-header-bg: linear-gradient(135deg, #1976d2 0%, #1565c0 100%);
        --chat-text-color: #FFFFFF;
      }

      /* Default header (fallback) */
      .chat-sdk-header {
        background: var(--chat-header-bg);
        color: white;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 60px;
      }

      .chat-sdk-header-left { display: flex; flex-direction: column; gap: 2px; }
      .chat-sdk-title { font-size: 15px; font-weight: 600; }
      .chat-sdk-subtitle { font-size: 12px; opacity: 0.9; }

      .chat-sdk-close-btn {
        background: none;
        border: none;
        color: white;
        cursor: pointer;
        padding: 8px;
        border-radius: 50%;
        opacity: 0.8;
        transition: all 0.2s;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
      }

      .chat-sdk-close-btn:hover {
        opacity: 1;
        background: rgba(255, 255, 255, 0.1);
      }

      .chat-sdk-messages {
        flex: 1;
        overflow-y: auto;
        padding: 16px;
        background: var(--chat-background-color);
        min-height: 0; /* allow flex to use full height */
      }

      .chat-sdk-message {
        margin-bottom: 12px;
        display: flex;
        align-items: flex-end;
        gap: 8px;
      }

      .chat-sdk-message.own {
        flex-direction: row-reverse;
      }

      .chat-sdk-message-avatar {
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: #ddd;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 600;
        color: #666;
        flex-shrink: 0;
      }

      .chat-sdk-message-content {
        max-width: 70%;
        position: relative;
      }

      .chat-sdk-message-bubble {
        background: var(--chat-message-other-bg);
        color: var(--chat-text-color);
        padding: 8px 12px;
        border-radius: var(--chat-border-radius-message);
        position: relative;
        word-wrap: break-word;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
      }

      .chat-sdk-message.own .chat-sdk-message-bubble {
        background: var(--chat-message-own-bg);
        color: white;
      }

      .chat-sdk-message-username {
        font-size: 11px;
        color: #666;
        margin-bottom: 2px;
        font-weight: 600;
      }

      .chat-sdk-message-text {
        margin: 0;
        line-height: 1.4;
      }

      .chat-sdk-message-time {
        font-size: 10px;
        color: #999;
        margin-top: 4px;
        text-align: right;
      }

      /* Message grouping */
      .chat-sdk-message.grouped {
        margin-top: 4px;
      }
      .chat-sdk-message.grouped .chat-sdk-message-username { display: none; }
      .chat-sdk-message.grouped .chat-sdk-message-avatar { visibility: hidden; }

      /* WhatsApp: time inside bubble */
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-bubble {
        position: relative;
        padding-right: 44px;
        padding-bottom: 16px;
      }
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-time-inside {
        position: absolute;
        right: 8px;
        bottom: 4px;
        font-size: 11px;
        color: rgba(0,0,0,0.55);
      }

      /* Telegram: read status */
      .chat-sdk-container.telegram-theme .chat-sdk-message-time {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
      }
      .chat-sdk-container.telegram-theme .chat-sdk-message.own .chat-sdk-read-status {
        font-size: 12px;
        color: var(--chat-primary-color);
        line-height: 1;
      }

      /* Theme-specific image radii */
      .chat-sdk-container.whatsapp-theme .chat-sdk-message-image img { border-radius: 12px; }
      .chat-sdk-container.telegram-theme .chat-sdk-message-image img { border-radius: 6px; }


      .chat-sdk-input-area {
        padding: 12px 16px;
        background: white;
        border-top: 1px solid #e0e0e0;
        display: flex;
        align-items: center;
        gap: 8px;
      }


      .chat-sdk-icon-btn {
        background: transparent;
        border: none;
        width: 32px;
        height: 32px;
        border-radius: 6px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #666;
      }
      .chat-sdk-icon-btn:hover { background: rgba(0,0,0,0.06); }

      .chat-sdk-emoji-picker {
        position: absolute;
        left: 12px;
        bottom: 64px;
        background: #fff;
        border: 1px solid #e0e0e0;
        border-radius: 8px;
        box-shadow: 0 6px 16px rgba(0,0,0,0.12);
        padding: 6px;
        z-index: 5;
      }
      .chat-sdk-emoji-grid {
        display: grid;
        grid-template-columns: repeat(5, 28px);
        gap: 6px;
      }

      /* Failed message styles - Telegram style */
      .chat-sdk-message-failed-indicator {
        display: inline-flex;
        align-items: center;
        margin-left: 6px;
        color: #ff4444;
        cursor: pointer;
      }
      .chat-sdk-message-failed-indicator svg {
        width: 16px;
        height: 16px;
      }
      .chat-sdk-message.own .chat-sdk-message-content {
        display: flex;
        align-items: flex-end;
        gap: 6px;
      }
      .chat-sdk-message.own .chat-sdk-message-bubble {
        flex: 1;
      }
      .chat-sdk-emoji-item {
        background: none;
        border: none;
        font-size: 20px;
        line-height: 1;
        cursor: pointer;
        width: 28px;
        height: 28px;
        border-radius: 4px;
      }
      .chat-sdk-emoji-item:hover { background: #f3f4f6; }


      .chat-sdk-input {
        flex: 1;
        border: 1px solid #ddd;
        border-radius: var(--chat-border-radius-input);
        padding: 8px 16px;
        font-size: 14px;
        outline: none;
        resize: none;
        min-height: 36px;
        max-height: 100px;
      }

      .chat-sdk-input:focus {
        border-color: var(--chat-primary-color);
      }

      .chat-sdk-send-btn {
        background: var(--chat-primary-color);
        color: white;
        border: none;
        border-radius: 50%;
        width: 36px;
        height: 36px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.2s;
      }

      .chat-sdk-send-btn:hover {
        background: #064e45;
      }

      .chat-sdk-send-btn:disabled {
        background: #ccc;
        cursor: not-allowed;
      }

      .chat-sdk-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10;
      }

      .chat-sdk-join-card {
        background: white;
        border-radius: 12px;
        padding: 24px;
        max-width: 300px;
        margin: 16px;
        text-align: center;
      }

      .chat-sdk-join-title {
        font-size: 18px;
        font-weight: 600;
        margin: 0 0 8px 0;
        color: #333;
      }

      .chat-sdk-join-description {
        font-size: 14px;
        color: #666;
        margin: 0 0 20px 0;
        line-height: 1.4;
      }

      .chat-sdk-join-btn {
        background: #075e54;
        color: white;
        border: none;
        border-radius: 8px;
        padding: 12px 24px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 0.2s;
        width: 100%;
      }

      .chat-sdk-join-btn:hover {
        background: #064e45;
      }

      .chat-sdk-loading {
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 40px;
        color: #666;
      }

      .chat-sdk-spinner {
        width: 20px;
        height: 20px;
        border: 2px solid #e0e0e0;
        border-top: 2px solid #075e54;
        border-radius: 50%;
        animation: chat-sdk-spin 1s linear infinite;
        margin-right: 8px;
      }

      @keyframes chat-sdk-spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }

      .chat-sdk-container.dark {
        background: #1f1f1f;
        color: #e0e0e0;
      }

      .chat-sdk-container.dark .chat-sdk-header {
        background: #2d2d2d;
      }

      .chat-sdk-container.dark .chat-sdk-messages {
        background: #0d1117;
      }

      .chat-sdk-container.dark .chat-sdk-message-bubble {
        background: #2d2d2d;
        color: #e0e0e0;
      }

      .chat-sdk-container.dark .chat-sdk-message.own .chat-sdk-message-bubble {
        background: #0969da;
        color: white;
      }

      /* Image Modal Viewer */
      .chat-sdk-image-modal {
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        z-index: 9999;
        opacity: 0;
        visibility: hidden;
        transition: opacity 0.2s ease, visibility 0.2s ease;
      }

      .chat-sdk-image-modal-open {
        opacity: 1;
        visibility: visible;
      }

      .chat-sdk-image-backdrop {
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0, 0, 0, 0.9);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }

      .chat-sdk-image-container {
        position: relative;
        max-width: 90vw;
        max-height: 90vh;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .chat-sdk-image-close {
        position: absolute;
        top: -50px;
        right: 0;
        background: rgba(255, 255, 255, 0.1);
        border: none;
        border-radius: 50%;
        width: 40px;
        height: 40px;
        color: white;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.2s;
        z-index: 1;
      }

      .chat-sdk-image-close:hover {
        background: rgba(255, 255, 255, 0.2);
      }

      .chat-sdk-image-full {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
        border-radius: 8px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
      }

      /* Responsive Design */
      @media (max-width: 640px) {
        .chat-sdk-container {
          border-radius: 0;
          height: 100vh;
          max-height: 100vh;
        }

        .chat-sdk-message-content {
          max-width: 85%;
        }

        .chat-sdk-message-bubble {
          font-size: 14px;
          padding: 8px 12px;
        }

        .chat-sdk-input {
          font-size: 16px; /* Prevent zoom on iOS */
          padding: 10px 14px;
        }

        .chat-sdk-header {
          padding: 8px 12px;
          min-height: 50px;
        }

        .chat-sdk-message-avatar {
          width: 28px;
          height: 28px;
          font-size: 11px;
        }
      }

      @media (min-width: 1024px) {
        .chat-sdk-message-content {
          max-width: 60%;
        }

        .chat-sdk-send-btn:hover:not(:disabled) {
          transform: scale(1.05);
          transition: all 0.2s ease;
        }
      }

    `
  }

  // Simulation control methods
  startSimulation(): void {
    this.simulator.start()
  }

  stopSimulation(): void {
    this.simulator.stop()
  }

  pauseSimulation(): void {
    this.simulator.pause()
  }

  resumeSimulation(): void {
    this.simulator.resume()
  }

  async sendMessage(content: string, messageType: string = 'text'): Promise<void> {
    await this.simulator.sendMessage(content, messageType)
  }

  // State getters
  get isSimulationRunning(): boolean {
    return this.state.isSimulationRunning
  }

  get isSimulationPaused(): boolean {
    return this.state.isSimulationPaused
  }

  get simulationEnded(): boolean {
    return this.state.simulationEnded
  }

  get messageCount(): number {
    return this.state.displayedMessageCount
  }

  get messages(): ChatMessage[] {
    return [...this.state.messages]
  }

  async reinitializeLanguage(language: string): Promise<void> {
    // Update config
    this.config.language = language

    // Show loading placeholder while reloading
    this.setLoading(true)

    // Reset counters and UI
    this.messagesContainer.innerHTML = ''
    this.state.messages = []
    this.state.displayedMessageCount = 0
    this.state.unreadCount = 0
    this.updateUnreadBadge()

    // Clear cached progress before teardown to ensure fresh start with new language
    try {
      this.simulator.clearCachedProgress()
    } catch (_) {
      // no-op
    }

    // Teardown old simulator and listeners
    try {
      this.simulator.destroy()
    } catch (_) {
      // no-op
    }

    // Create a new simulator with updated language
    this.simulator = new ChatSimulator(this.config, this.apiClient)
    this.setupSimulatorEvents()

    // Re-initialize simulation to fetch initial batch in new language
    await this.initializeSimulation()
  }

  // Cleanup
  destroy(): void {
    this.simulator.destroy()
    // Do not remove the host element (container); just clear the shadow root content
    if (this.shadowRoot) {
      // Remove widget DOM inside shadow root
      try {
        while (this.shadowRoot.firstChild) {
          this.shadowRoot.removeChild(this.shadowRoot.firstChild as any)
        }
      } catch (e) {
        // no-op
      }
    }
    this.state.isOpen = false
    this.removeAllListeners()
  }

  // Language switching support methods
  clearMessages(): void {
    this.state.messages = []
    this.state.displayedMessageCount = 0
    this.state.unreadCount = 0
    this.messagesContainer.innerHTML = ''
    this.updateUnreadBadge()
  }

  rerender(): void {
    this.reRenderAllMessages()
  }

  getMessageCount(): number {
    return this.state.displayedMessageCount
  }

  isOpen(): boolean {
    return this.state.isOpen
  }

  updateLanguageElements(language: string): void {
    // Update any language-specific UI elements
    const isChineseLang = language.startsWith('zh')

    // Update placeholder text if input exists
    const inputEl = this.widgetElement?.querySelector('#chat-input') as HTMLInputElement
    if (inputEl) {
      inputEl.placeholder = isChineseLang ? '输入消息...' : 'Type a message...'
    }

    // Update any other language-specific elements
    const sendButton = this.widgetElement?.querySelector('.send-button') as HTMLElement
    if (sendButton && sendButton.textContent) {
      sendButton.textContent = isChineseLang ? '发送' : 'Send'
    }

    // Update header subtitle format
    const suffix = isChineseLang ? '条消息' : 'messages'
    const messageCount = this.getMessageCount()
    const projectName = this.state.currentProject?.name || 'Chat'
    this.setTitle(projectName, `${messageCount} ${suffix}`)
  }
}
