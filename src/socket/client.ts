import { io, Socket } from 'socket.io-client'
import { ChatSDKConfig, SocketEvents, ChatSDKError } from '../types'
import { SimpleEventEmitter } from '../utils/event-emitter'

export class SocketClient extends SimpleEventEmitter {
  private socket: Socket | null = null
  private config: ChatSDKConfig
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5
  private reconnectDelay = 1000

  constructor(config: ChatSDKConfig) {
    super()
    this.config = config
  }

  connect(): void {
    if (this.socket?.connected) {
      return
    }

    // Prefer explicit socketUrl; fall back to apiBaseUrl; finally to current origin
    const socketUrl = this.config.socketUrl || this.config.apiBaseUrl || window.location.origin

    try {
      this.socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        timeout: 10000,
        forceNew: true
      })

      this.setupEventListeners()
    } catch (error) {
      this.emit('error', new ChatSDKError(
        'Failed to connect to socket server',
        'SOCKET_CONNECTION_ERROR',
        error
      ))
    }
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect()
      this.socket = null
    }
    this.reconnectAttempts = 0
  }

  isConnected(): boolean {
    return this.socket?.connected || false
  }

  joinRoom(projectId: string, userId: string, username: string): void {
    if (!this.socket?.connected) {
      throw new ChatSDKError('Socket not connected', 'SOCKET_NOT_CONNECTED')
    }

    this.socket.emit('join-project', {
      projectId,
      userId,
      username
    })
  }

  leaveRoom(projectId: string, userId: string): void {
    if (!this.socket?.connected) {
      return
    }

    this.socket.emit('leave-project', {
      projectId,
      userId
    })
  }

  sendMessage(projectId: string, userId: string, content: string, messageType: string = 'text'): void {
    if (!this.socket?.connected) {
      throw new ChatSDKError('Socket not connected', 'SOCKET_NOT_CONNECTED')
    }

    this.socket.emit('send-message', {
      projectId,
      userId,
      content,
      messageType,
      timestamp: new Date().toISOString()
    })
  }

  startTyping(projectId: string, userId: string): void {
    if (!this.socket?.connected) {
      return
    }

    this.socket.emit('start-typing', {
      projectId,
      userId
    })
  }

  stopTyping(projectId: string, userId: string): void {
    if (!this.socket?.connected) {
      return
    }

    this.socket.emit('stop-typing', {
      projectId,
      userId
    })
  }

  private setupEventListeners(): void {
    if (!this.socket) return

    // Connection events
    this.socket.on('connect', () => {
      this.reconnectAttempts = 0
      this.emit('connected')
    })

    this.socket.on('disconnect', (reason) => {
      this.emit('disconnected', reason)
      
      if (reason === 'io server disconnect') {
        // Server disconnected, try to reconnect
        this.handleReconnect()
      }
    })

    this.socket.on('connect_error', (error) => {
      this.emit('error', new ChatSDKError(
        'Socket connection error',
        'SOCKET_CONNECTION_ERROR',
        error
      ))
      this.handleReconnect()
    })

    // Chat events
    this.socket.on('user-joined', (data) => {
      this.emit('user-joined', data)
    })

    this.socket.on('user-left', (data) => {
      this.emit('user-left', data)
    })

    this.socket.on('new-message', (message) => {
      this.emit('new-message', message)
    })

    this.socket.on('user-typing', (data) => {
      this.emit('user-typing', data)
    })

    this.socket.on('user-stopped-typing', (data) => {
      this.emit('user-stopped-typing', data)
    })

    this.socket.on('simulation-ended', (data) => {
      this.emit('simulation-ended', data)
    })

    // Error handling
    this.socket.on('error', (error) => {
      this.emit('error', new ChatSDKError(
        'Socket error',
        'SOCKET_ERROR',
        error
      ))
    })
  }

  private handleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emit('error', new ChatSDKError(
        'Max reconnection attempts reached',
        'SOCKET_RECONNECT_FAILED'
      ))
      return
    }

    this.reconnectAttempts++
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1)

    setTimeout(() => {
      if (!this.socket?.connected) {
        this.connect()
      }
    }, delay)
  }
}
