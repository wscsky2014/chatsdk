# @virtual-chat/sdk

[![npm version](https://badge.fury.io/js/%40virtual-chat%2Fsdk.svg)](https://badge.fury.io/js/%40virtual-chat%2Fsdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A modern JavaScript/TypeScript SDK for embedding floating chat widgets into web applications. Features real-time messaging, virtual chat simulations, and seamless integration.

## ✨ Features

- 🎈 **Floating Button Mode** - Non-intrusive chat widget with smooth expand/collapse animations
- 🎨 **Multiple UI Templates** - WhatsApp and Telegram-style themes with dark mode support
- ⚡ **Real-time Communication** - WebSocket-based messaging with automatic reconnection
- 📱 **Responsive Design** - Optimized for desktop, tablet, and mobile devices
- 🔧 **Highly Customizable** - Configurable positioning, colors, and behavior
- 📦 **TypeScript Support** - Full type definitions and IntelliSense support
- 🚀 **Zero Config** - Works out of the box with minimal setup
- 🔒 **Secure** - Built-in XSS protection and Shadow DOM isolation

## 📦 Installation

### npm/yarn (Recommended)

```bash
# npm
npm install @virtual-chat/sdk

# yarn
yarn add @virtual-chat/sdk

# pnpm
pnpm add @virtual-chat/sdk
```

### CDN (Browser)

```html
<script src="https://unpkg.com/@virtual-chat/sdk@latest/dist/chat-sdk.umd.js"></script>
```

## 🚀 Quick Start

### ES Modules (Modern)

```javascript
import { ChatSDK } from '@virtual-chat/sdk'

const chat = ChatSDK.init({
  container: document.body,
  projectId: 'your-project-id',
  username: 'Visitor',
  language: 'en',
  uiTemplate: 'telegram',
  autoJoin: true,
  apiBaseUrl: 'https://your-server.com'
})
```

### UMD (Browser)

```html
<!DOCTYPE html>
<html>
<head>
  <title>Chat Widget Example</title>
</head>
<body>
  <h1>My Website</h1>
  <p>Content here won't be blocked by the floating chat button!</p>
  
  <script src="https://unpkg.com/@virtual-chat/sdk@latest/dist/chat-sdk.umd.js"></script>
  <script>
    const chat = ChatSDK.init({
      container: document.body,
      projectId: 'your-project-id',
      username: 'Visitor',
      language: 'en',
      uiTemplate: 'telegram',
      autoJoin: true,
      apiBaseUrl: 'https://your-server.com'
    })
  </script>
</body>
</html>
```

## ⚙️ Configuration Options

### Basic Configuration

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `container` | `string \| HTMLElement` | **Required** | DOM selector or element to mount the widget |
| `projectId` | `string` | **Required** | Your project ID from the admin panel |
| `apiBaseUrl` | `string` | `window.location.origin` | Base URL for API requests (auto-handles WebSocket) |
| `username` | `string` | `'User' + random` | Display name for the user |
| `language` | `string` | `'en'` | Language code (en, zh, es, fr, etc.) |
| `uiTemplate` | `string` | `'whatsapp'` | UI theme: 'whatsapp' or 'telegram' |
| `autoJoin` | `boolean` | `false` | Automatically join the chat on load |

### Floating Button Configuration

```javascript
const chat = ChatSDK.init({
  // ... basic config
  floatingButton: {
    position: 'bottom-right',        // 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
    offset: { bottom: 20, right: 20 }, // Distance from edges in pixels
    zIndex: 2147483000              // CSS z-index for layering
  }
})
```

## 🎨 UI Templates

### WhatsApp Theme
```javascript
ChatSDK.init({
  uiTemplate: 'whatsapp',
  // ... other options
})
```

### Telegram Theme (with Dark Mode)
```javascript
ChatSDK.init({
  uiTemplate: 'telegram',
  theme: 'dark', // 'light' | 'dark'
  // ... other options
})
```

## 📡 API Methods

```javascript
// Control the chat widget
chat.open()           // Open the chat interface
chat.close()          // Close the chat interface
chat.destroy()        // Clean up and remove the widget

// Send messages programmatically
chat.sendMessage('Hello!', 'text')

// Update configuration
chat.setLanguage('zh')
chat.setTheme('dark')
chat.setUITemplate('telegram')

// Get current state
chat.getConfig()      // Get current configuration
chat.getMessages()    // Get all messages
chat.isOpen()         // Check if chat is open
```

## 🎯 Event Handling

```javascript
const chat = ChatSDK.init({
  // ... config
  onReady: () => console.log('Chat SDK ready'),
  onOpen: () => console.log('Chat opened'),
  onClose: () => console.log('Chat closed'),
  onMessage: (message) => console.log('New message:', message),
  onError: (error) => console.error('Chat error:', error)
})

// Or use event listeners
chat.on('ready', () => console.log('Ready!'))
chat.on('message', (message) => console.log(message))
```

## 🔧 Advanced Usage

### Custom Positioning

```javascript
ChatSDK.init({
  container: document.body,
  projectId: 'your-project-id',
  apiBaseUrl: 'https://your-server.com',
  floatingButton: {
    position: 'top-left',
    offset: { top: 24, left: 24 },
    zIndex: 999999
  }
})
```

### TypeScript Usage

```typescript
import { ChatSDK, ChatSDKConfig, ChatMessage } from '@virtual-chat/sdk'

const config: ChatSDKConfig = {
  container: document.body,
  projectId: 'your-project-id',
  apiBaseUrl: 'https://your-server.com',
  onMessage: (message: ChatMessage) => {
    console.log(`${message.user.username}: ${message.content}`)
  }
}

const chat = ChatSDK.init(config)
```

## 🌐 Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+
- Mobile browsers (iOS Safari, Chrome Mobile)

## 📄 License

MIT © Virtual Chat Team

## 🤝 Contributing

Issues and pull requests are welcome! Please check our [contributing guidelines](CONTRIBUTING.md).

## 📞 Support

- 📧 Email: support@virtual-chat.com
- 📖 Documentation: https://docs.virtual-chat.com
- 🐛 Issues: https://github.com/your-org/virtual-chat-sdk/issues
