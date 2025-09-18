// Main SDK Entry Point
import { ChatSDK } from './chat-sdk'
import { 
  ChatSDKConfig, 
  ChatSDKInstance, 
  ChatMessage,
  ChatSDKError 
} from './types'

// Export types for TypeScript users
export {
  ChatSDKConfig,
  ChatSDKInstance,
  ChatMessage,
  ChatSDKError
}

// Main SDK Factory Function
export function init(config: ChatSDKConfig): ChatSDKInstance {
  return new ChatSDK(config)
}

// Default export for UMD builds
export default {
  init,
  ChatSDK,
  ChatSDKError
}

// Global registration for UMD builds
if (typeof window !== 'undefined') {
  (window as any).ChatSDK = {
    init,
    ChatSDK,
    ChatSDKError
  }
}
