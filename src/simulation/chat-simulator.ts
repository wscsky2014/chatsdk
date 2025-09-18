import { ChatSDKConfig, ChatMessage, TemplateMessage, VirtualUser } from '../types'
import { SimpleEventEmitter } from '../utils/event-emitter'
import { APIClient } from '../api/client'

export interface SimulationData {
  project: {
    id: string
    name: string
    uiTemplate: string
    initialBurstCount: number
    continuousCount: number
    messageIntervalMin: number
    messageIntervalMax: number
    initialMessageInterval: number
    primaryColor?: string
    backgroundColor?: string
  }
  template: {
    id: string
    name: string
    language: string
  }
  messages: TemplateMessage[]
  session: {
    id: string
    startedAt: string
  }
}

export class ChatSimulator extends SimpleEventEmitter {
  private config: ChatSDKConfig
  private apiClient: APIClient
  private simulationData: SimulationData | null = null
  private displayedMessages: ChatMessage[] = []
  private currentMessageIndex = 0
  private isRunning = false
  private isPaused = false
  private intervalId: NodeJS.Timeout | null = null
  private pollingId: NodeJS.Timeout | null = null
  private burstPhase = true // true for initial burst, false for continuous
  private totalToShow = Infinity
  // Separate timelines to avoid mixing real vs virtual timestamps
  private virtualLastTimestamp: Date | null = null
  private realLastTimestamp: Date | null = null
  private lastTimestamp: Date | null = null // alias kept for virtual timeline compatibility
  private lastDelayMs: number = 0

  private userId: string = ''

  constructor(config: ChatSDKConfig, apiClient: APIClient) {
    super()
    this.config = config
    this.apiClient = apiClient
  }

  async initialize(): Promise<void> {
    try {
      // Resolve stable userId (persist across reloads)
      const language = this.config.language || 'en'
      const storedUserId = this.getPersistedUserId()
      const userId = storedUserId || this.config.userId || this.generateUserId()
      this.userId = userId
      if (!storedUserId) this.persistUserId(userId)

      // Get simulation data
      const response = await this.apiClient.getSimulationData(
        this.config.projectId,
        userId,
        language
      )

      if (!response.success || !response.data) {
        throw new Error('Failed to load simulation data')
      }

      this.simulationData = response.data
      // Calculate total messages to display according to project settings
      const total = this.simulationData!.project.initialBurstCount + this.simulationData!.project.continuousCount
      this.totalToShow = Math.min(total, this.simulationData!.messages.length)

      // Restore persisted progress so refresh keeps latest virtual messages
      const progress = this.loadProgress()
      if (progress && typeof progress.index === 'number') {
        this.currentMessageIndex = progress.index
        if (progress.lastTimestamp) {
          this.virtualLastTimestamp = new Date(progress.lastTimestamp)
          this.lastTimestamp = new Date(progress.lastTimestamp)
        }
      } else {
        // First load: start fresh
        this.currentMessageIndex = 0
        this.virtualLastTimestamp = null
        this.lastTimestamp = null
      }
      // Always reset REAL timeline cursor; will be set by history/polling
      this.realLastTimestamp = null

      // Load existing real messages (user messages + AI responses) first
      await this.loadExistingMessages()

      // Reconstruct virtual history up to current index for display (no duplicates)
      await this.reconstructVirtualHistoryForDisplay()

      this.emit('initialized', this.simulationData)

      // Start polling for new messages (user messages and AI responses)
      this.startPolling()

      if (this.config.autoStart !== false) {
        this.start()
      }
    } catch (error) {
      this.emit('error', error)
      throw error
    }
  }

  start(): void {
    if (!this.simulationData || this.isRunning) return

    this.isRunning = true
    this.isPaused = false
    this.burstPhase = true
    this.emit('simulationStart')

    // Perform initial burst immediately
    this.performInitialBurst()

    // If there are more messages to show, schedule continuous phase
    if (this.currentMessageIndex < this.totalToShow) {
      this.burstPhase = false
      this.scheduleNextMessage()
    } else {
      this.isRunning = false
      this.emit('simulationEnd')
    }
  }

  private performInitialBurst(): void {
    if (!this.simulationData) return
    const { project, messages } = this.simulationData

    const desiredInitial = project.initialBurstCount
    const burstCount = Math.min(desiredInitial, this.totalToShow, messages.length)

    // If we've already generated the initial burst (or more), do nothing
    // This prevents duplicate generation after reconstructVirtualHistoryForDisplay
    if (this.currentMessageIndex >= burstCount) {
      return
    }

    // Check if we already have virtual messages from reconstruction
    const hasVirtualMessages = this.displayedMessages.some(m => m.id.startsWith('sim-'))
    if (hasVirtualMessages && this.currentMessageIndex > 0) {
      // Virtual messages already restored, skip burst generation
      return
    }

    // Generate realistic timestamps: start from current time and go backwards
    // Each message should be 10-20 minutes apart for realistic chat history
    const now = new Date()
    const timestamps: Date[] = new Array(burstCount)

    // Start from current time and work backwards with 10-20 minute intervals
    let cursor = new Date(now)
    for (let j = burstCount - 1; j >= 0; j--) {
      timestamps[j] = new Date(cursor)
      if (j > 0) {
        // Random interval between 10-20 minutes for realistic chat spacing
        const minutesBack = 10 + Math.floor(Math.random() * 11) // 10-20 minutes
        cursor = new Date(cursor.getTime() - minutesBack * 60 * 1000)
      }
    }

    const batch: ChatMessage[] = []
    let generatedAny = false
    for (let i = this.currentMessageIndex; i < burstCount; i++) {
      const templateMessage = messages[i]

      // If message has screenshot, split into two separate messages
      if (templateMessage.hasScreenshot && templateMessage.screenshotUrl) {
        // First message: text content
        const textMessage: ChatMessage = {
          id: `sim-${i}-text-${Date.now()}`,
          content: templateMessage.content,
          messageType: 'text',
          timestamp: timestamps[i],
          isOwnMessage: false,
          virtualUser: templateMessage.virtualUser
        }
        this.displayedMessages.push(textMessage)
        batch.push(textMessage)

        // Second message: screenshot (with slight delay)
        const screenshotTimestamp = new Date(timestamps[i].getTime() + 2000) // 2 seconds later
        const imageMessage: ChatMessage = {
          id: `sim-${i}-image-${Date.now()}`,
          content: templateMessage.screenshotUrl,
          messageType: 'image',
          timestamp: screenshotTimestamp,
          isOwnMessage: false,
          virtualUser: templateMessage.virtualUser
        }
        this.displayedMessages.push(imageMessage)
        batch.push(imageMessage)
      } else {
        // Regular message without screenshot
        const chatMessage: ChatMessage = {
          id: `sim-${i}-${Date.now()}`,
          content: templateMessage.content,
          messageType: templateMessage.messageType,
          timestamp: timestamps[i],
          isOwnMessage: false,
          virtualUser: templateMessage.virtualUser
        }
        this.displayedMessages.push(chatMessage)
        batch.push(chatMessage)
      }

      this.currentMessageIndex = i + 1
      generatedAny = true
    }

    // Remember the last virtual timestamp only if we generated new ones
    if (generatedAny) {
      this.lastTimestamp = timestamps[burstCount - 1]
      this.virtualLastTimestamp = this.lastTimestamp

      // Insert virtual messages at the beginning, maintain chronological order
      this.displayedMessages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

      // Only emit the new virtual messages batch, not all messages
      this.emit('messages-batch', batch)
    }


    // Persist progress so reopen shows already appended messages
    this.saveProgress()
  }

  pause(): void {
    if (!this.isRunning) return

    this.isPaused = true
    if (this.intervalId) {
      clearTimeout(this.intervalId)
      this.intervalId = null
    }
    this.emit('simulationPause')
  }

  resume(): void {
    if (!this.isRunning || !this.isPaused) return

    this.isPaused = false
    this.scheduleNextMessage()
    this.emit('simulationResume')
  }

  stop(): void {
    this.isRunning = false
    this.isPaused = false

    if (this.intervalId) {
      clearTimeout(this.intervalId)
      this.intervalId = null
    }

    this.emit('simulationStop')
  }

  destroy(): void {
    this.stop()
    this.stopPolling()
    this.removeAllListeners()
  }

  private scheduleNextMessage(): void {
    if (!this.simulationData || !this.isRunning || this.isPaused) return

    const { project, messages } = this.simulationData

    // Check if we've displayed all messages according to configured limits
    if (this.currentMessageIndex >= this.totalToShow) {
      this.isRunning = false
      this.emit('simulationEnd')
      return
    }

    let delay: number

    if (this.burstPhase) {
      // Initial burst phase - show messages quickly
      const burstCount = Math.min(project.initialBurstCount, messages.length)
      if (this.currentMessageIndex < burstCount) {
        delay = 500 + Math.random() * 1000 // 0.5-1.5 seconds
      } else {
        // Switch to continuous phase
        this.burstPhase = false
        delay = this.getRandomInterval(project.messageIntervalMin, project.messageIntervalMax)
      }
    } else {
      // Continuous phase - check if we're in the first 5 continuous messages
      const burstCount = Math.min(project.initialBurstCount, messages.length)
      const continuousIndex = this.currentMessageIndex - burstCount

      if (continuousIndex < 5) {
        // First 5 continuous messages use initialMessageInterval
        delay = (project.initialMessageInterval || 10) * 1000 // Convert to milliseconds
      } else {
        // After first 5, use regular random intervals
        delay = this.getRandomInterval(project.messageIntervalMin, project.messageIntervalMax)
      }
    }

    // Remember delay for timestamp progression
    this.lastDelayMs = delay

    this.intervalId = setTimeout(() => {
      this.displayNextMessage()
      this.scheduleNextMessage()
    }, delay)
  }

  private displayNextMessage(): void {
    if (!this.simulationData || this.currentMessageIndex >= this.simulationData.messages.length) {
      return
    }

    const templateMessage = this.simulationData.messages[this.currentMessageIndex]

    // Progress timestamp by the scheduled delay (30-60s), starting from last known time
    const baseTime = this.lastTimestamp || new Date()
    const nextTime = new Date(baseTime.getTime() + (this.lastDelayMs || 0))
    this.lastTimestamp = nextTime

    // If message has screenshot, split into two separate messages
    if (templateMessage.hasScreenshot && templateMessage.screenshotUrl) {
      // First message: text content
      const textMessage: ChatMessage = {
        id: `sim-${this.currentMessageIndex}-text-${Date.now()}`,
        content: templateMessage.content,
        messageType: 'text',
        timestamp: nextTime,
        isOwnMessage: false,
        virtualUser: templateMessage.virtualUser
      }
      this.displayedMessages.push(textMessage)
      this.emit('message', textMessage)

      // Second message: screenshot (with slight delay)
      const screenshotTimestamp = new Date(nextTime.getTime() + 2000) // 2 seconds later
      const imageMessage: ChatMessage = {
        id: `sim-${this.currentMessageIndex}-image-${Date.now()}`,
        content: templateMessage.screenshotUrl,
        messageType: 'image',
        timestamp: screenshotTimestamp,
        isOwnMessage: false,
        virtualUser: templateMessage.virtualUser
      }
      this.displayedMessages.push(imageMessage)
      this.lastTimestamp = screenshotTimestamp // Update to the later timestamp

      // Emit the image message with a small delay to simulate real typing
      setTimeout(() => {
        this.emit('message', imageMessage)
      }, 2000)
    } else {
      // Regular message without screenshot
      const chatMessage: ChatMessage = {
        id: `sim-${this.currentMessageIndex}-${Date.now()}`,
        content: templateMessage.content,
        messageType: templateMessage.messageType,
        timestamp: nextTime,
        isOwnMessage: false,
        virtualUser: templateMessage.virtualUser
      }
      this.displayedMessages.push(chatMessage)
      this.emit('message', chatMessage)
    }

    this.currentMessageIndex++
    this.saveProgress()
  }

  private async loadExistingMessages(): Promise<void> {
    if (!this.simulationData) return

    try {
      const userId = this.userId || this.config.userId || this.generateUserId()

      // Load all existing messages without timestamp filter
      const response = await this.apiClient.getSimulationMessages(
        this.config.projectId,
        userId,
        undefined, // no since filter - get all messages
        100 // reasonable limit for history
      )

      if (response.success && (response as any).messages && (response as any).messages.length > 0) {
        // Sort messages by timestamp (oldest first for proper display order)
        const sortedMessages = (response as any).messages.sort((a: any, b: any) =>
          new Date(a.createdAt || a.timestamp).getTime() - new Date(b.createdAt || b.timestamp).getTime()
        )

        // Check for duplicates before adding messages
        const existingIds = new Set(this.displayedMessages.map(m => m.id))

        for (const message of sortedMessages) {
          // Skip if message already exists
          if (existingIds.has(message.id)) {
            continue
          }

          const chatMessage: ChatMessage = {
            id: message.id,
            content: message.content,
            messageType: message.messageType,
            timestamp: new Date(message.createdAt || message.timestamp),
            isOwnMessage: message.userId === userId,
            virtualUser: message.virtualUser,
            user: message.userId === userId ? {
              id: userId,
              username: this.config.username || 'You'
            } : undefined
          }

          this.displayedMessages.push(chatMessage)
        }

        // Update realLastTimestamp to the most recent REAL message
        if (sortedMessages.length > 0) {
          const lastMessage = sortedMessages[sortedMessages.length - 1]
          this.realLastTimestamp = new Date(lastMessage.createdAt || lastMessage.timestamp)
        }

        // Emit all existing messages as a batch for immediate display
        if (this.displayedMessages.length > 0) {
          this.emit('messages-batch', [...this.displayedMessages])
        }
      }
    } catch (error) {
      console.warn('Failed to load existing messages:', error)
      // Don't throw error - continue with simulation even if history loading fails
    }
  }

  private startPolling(): void {
    const interval = this.config.pollingInterval || 3000

    this.pollingId = setInterval(async () => {
      await this.pollForNewMessages()
    }, interval)
  }

  private stopPolling(): void {
    if (this.pollingId) {
      clearInterval(this.pollingId)
      this.pollingId = null
    }
  }

  private async pollForNewMessages(): Promise<void> {
    if (!this.simulationData) return

    try {
      const userId = this.userId || this.config.userId || this.generateUserId()
      const lastTimestamp = this.getLastMessageTimestamp()

      const response = await this.apiClient.getSimulationMessages(
        this.config.projectId,
        userId,
        lastTimestamp
      )

      if (response.success && (response as any).messages && (response as any).messages.length > 0) {
        // Check for duplicates before adding new messages
        const existingIds = new Set(this.displayedMessages.map(m => m.id))

        let maxTs: Date | null = null
        for (const message of (response as any).messages) {
          // Skip if message already exists
          if (existingIds.has(message.id)) {
            continue
          }

          const createdAt = new Date(message.createdAt)
          const chatMessage: ChatMessage = {
            id: message.id,
            content: message.content,
            messageType: message.messageType,
            timestamp: createdAt,
            isOwnMessage: message.userId === userId,
            virtualUser: message.virtualUser,
            user: message.userId === userId ? {
              id: userId,
              username: this.config.username || 'You'
            } : undefined
          }

          if (!maxTs || createdAt > maxTs) maxTs = createdAt

          this.displayedMessages.push(chatMessage)
          this.emit('message', chatMessage)
        }

        // Update real timeline cursor for next polling
        if (maxTs) this.realLastTimestamp = maxTs
      }
    } catch (error) {
      console.warn('Polling error:', error)
      // Don't emit error for polling failures to avoid disrupting the simulation
    }
  }


  // Rebuild virtual history up to currentMessageIndex for display (used on refresh)
  private async reconstructVirtualHistoryForDisplay(): Promise<void> {
    if (!this.simulationData) return

    const upto = Math.min(
      this.currentMessageIndex,
      this.totalToShow,
      this.simulationData.messages.length
    )
    if (upto <= 0) return

    // Try to restore virtual messages with their original timestamps
    const progress = this.loadProgress()
    const savedVirtualMessages = progress?.virtualMessages || []

    // If we have saved virtual messages, restore them with original timestamps
    if (savedVirtualMessages.length > 0) {
      const batch: ChatMessage[] = []
      const existingIds = new Set(this.displayedMessages.map(m => m.id))

      for (const saved of savedVirtualMessages) {
        if (!existingIds.has(saved.id)) {
          const chatMessage: ChatMessage = {
            id: saved.id,
            content: saved.content,
            messageType: saved.messageType,
            timestamp: new Date(saved.timestamp),
            isOwnMessage: false,
            virtualUser: saved.virtualUser
          }
          batch.push(chatMessage)
        }
      }

      if (batch.length > 0) {
        this.displayedMessages.push(...batch)
        this.displayedMessages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

        // Update virtual timeline cursor to the last virtual message
        const lastVirtual = batch[batch.length - 1]
        this.virtualLastTimestamp = lastVirtual.timestamp
        this.lastTimestamp = lastVirtual.timestamp

        // Emit as a batch so UI will bulk render
        this.emit('messages-batch', batch)
      }
      return
    }

    // Fallback: generate new timestamps if no saved data (first time)
    // Generate realistic timestamps: start from current time and go backwards
    // Each message should be 10-20 minutes apart for realistic chat history
    const now = new Date()
    const stamps: Date[] = new Array(upto)

    // Start from current time and work backwards with 10-20 minute intervals
    let cursor = new Date(now)
    for (let i = upto - 1; i >= 0; i--) {
      stamps[i] = new Date(cursor)
      if (i > 0) {
        // Random interval between 10-20 minutes for realistic chat spacing
        const minutesBack = 10 + Math.floor(Math.random() * 11) // 10-20 minutes
        cursor = new Date(cursor.getTime() - minutesBack * 60 * 1000)
      }
    }

    const batch: ChatMessage[] = []
    const { messages } = this.simulationData

    for (let i = 0; i < upto; i++) {
      const tmpl = messages[i]
      const ts = stamps[i]

      if (tmpl.hasScreenshot && tmpl.screenshotUrl) {
        const textMsg: ChatMessage = {
          id: `sim-${i}-text`,
          content: tmpl.content,
          messageType: 'text',
          timestamp: ts,
          isOwnMessage: false,
          virtualUser: tmpl.virtualUser
        }
        const imgMsg: ChatMessage = {
          id: `sim-${i}-image`,
          content: tmpl.screenshotUrl,
          messageType: 'image',
          timestamp: new Date(ts.getTime() + 2000),
          isOwnMessage: false,
          virtualUser: tmpl.virtualUser
        }
        batch.push(textMsg, imgMsg)
      } else {
        const msg: ChatMessage = {
          id: `sim-${i}`,
          content: tmpl.content,
          messageType: tmpl.messageType,
          timestamp: ts,
          isOwnMessage: false,
          virtualUser: tmpl.virtualUser
        }
        batch.push(msg)
      }
    }

    // Deduplicate against existing displayed messages
    const existingIds = new Set(this.displayedMessages.map(m => m.id))
    const toAdd = batch.filter(m => !existingIds.has(m.id))
    if (toAdd.length === 0) return

    this.displayedMessages.push(...toAdd)
    this.displayedMessages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

    // Update virtual timeline cursor
    const last = toAdd[toAdd.length - 1]
    this.virtualLastTimestamp = last.timestamp
    this.lastTimestamp = last.timestamp

    // Emit as a batch so UI will bulk render
    this.emit('messages-batch', toAdd)
  }

  private getLastMessageTimestamp(): string | undefined {
    // Use the latest REAL message timestamp for polling, not virtual timeline
    if (this.realLastTimestamp) return this.realLastTimestamp.toISOString()
    return undefined
  }

  // Persistence helpers
  private getUserKey(): string {
    return `vcs:user:${this.config.projectId}`
  }
  private getProgressKey(): string {
    const uid = this.userId || this.config.userId || 'anon'
    return `vcs:progress:${this.config.projectId}:${uid}`
  }
  private getPersistedUserId(): string | null {
    try {
      if (typeof window === 'undefined') return null
      return window.localStorage.getItem(this.getUserKey())
    } catch { return null }
  }
  private persistUserId(id: string): void {
    try {
      if (typeof window === 'undefined') return
      window.localStorage.setItem(this.getUserKey(), id)
    } catch {}
  }
  private loadProgress(): { index: number; lastTimestamp?: string; virtualMessages?: any[] } | null {
    try {
      if (typeof window === 'undefined') return null
      const raw = window.localStorage.getItem(this.getProgressKey())
      if (!raw) return null
      return JSON.parse(raw)
    } catch { return null }
  }
  private saveProgress(): void {
    try {
      if (typeof window === 'undefined') return

      // Save virtual messages with their original timestamps
      const virtualMessages = this.displayedMessages
        .filter(m => m.id.startsWith('sim-'))
        .map(m => ({
          id: m.id,
          content: m.content,
          messageType: m.messageType,
          timestamp: m.timestamp.toISOString(),
          virtualUser: m.virtualUser
        }))

      const payload = {
        index: this.currentMessageIndex,
        lastTimestamp: this.lastTimestamp ? this.lastTimestamp.toISOString() : undefined,
        virtualMessages
      }
      window.localStorage.setItem(this.getProgressKey(), JSON.stringify(payload))
    } catch {}
  }
  private clearProgress(): void {
    try {
      if (typeof window === 'undefined') return
      window.localStorage.removeItem(this.getProgressKey())
    } catch {}
  }

  // Public method to clear cached progress (for language switching)
  clearCachedProgress(): void {
    this.clearProgress()
  }


  private getRandomInterval(min: number, max: number): number {
    return (min + Math.random() * (max - min)) * 1000 // Convert to milliseconds
  }

  private generateUserId(): string {
    return `user-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
  }

  // Public getters
  get messages(): ChatMessage[] {
    return [...this.displayedMessages]
  }

  get isSimulationRunning(): boolean {
    return this.isRunning
  }

  get isSimulationPaused(): boolean {
    return this.isPaused
  }

  get data(): SimulationData | null {
    return this.simulationData
  }

  // Send user message
  async sendMessage(content: string, messageType: string = 'text'): Promise<void> {
    if (!this.simulationData) {
      throw new Error('Simulation not initialized')
    }

    const userId = this.userId || this.config.userId || this.generateUserId()
    const username = this.config.username || 'User'

    try {
      // Images are not supported - don't send to backend at all
      if (messageType === 'image' || (typeof content === 'string' && content.startsWith('data:image/'))) {
        // Don't send to server - image upload not supported
        // The UI will show this as a failed message
        return
      }

      // Send and trigger AI reply in parallel for text/emoji
      await Promise.all([
        this.apiClient.sendUserMessage(
          this.config.projectId,
          userId,
          username,
          content,
          messageType
        ),
        this.apiClient.triggerAIReply(
          this.config.projectId,
          userId,
          username,
          content,
          messageType
        )
      ])

      // The message will be picked up by polling
    } catch (error) {
      this.emit('error', error)
      throw error
    }
  }
}
