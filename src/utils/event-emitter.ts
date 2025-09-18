import { EventEmitter } from '../types'

export class SimpleEventEmitter implements EventEmitter {
  private events: Map<string, Function[]> = new Map()

  on(event: string, callback: Function): void {
    if (!this.events.has(event)) {
      this.events.set(event, [])
    }
    this.events.get(event)!.push(callback)
  }

  off(event: string, callback?: Function): void {
    if (!this.events.has(event)) return

    if (!callback) {
      // Remove all listeners for this event
      this.events.delete(event)
      return
    }

    const callbacks = this.events.get(event)!
    const index = callbacks.indexOf(callback)
    if (index > -1) {
      callbacks.splice(index, 1)
    }

    // Clean up empty event arrays
    if (callbacks.length === 0) {
      this.events.delete(event)
    }
  }

  emit(event: string, data?: any): void {
    if (!this.events.has(event)) return

    const callbacks = this.events.get(event)!
    callbacks.forEach(callback => {
      try {
        callback(data)
      } catch (error) {
        console.error(`Error in event callback for "${event}":`, error)
      }
    })
  }

  // Get all event names
  getEventNames(): string[] {
    return Array.from(this.events.keys())
  }

  // Get listener count for an event
  listenerCount(event: string): number {
    return this.events.get(event)?.length || 0
  }

  // Remove all listeners
  removeAllListeners(): void {
    this.events.clear()
  }
}
