# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2024-09-17

### Added
- 🎈 **Floating Button Mode**: New default display mode with non-intrusive floating button
- 📦 **npm Package Support**: Published as `@virtual-chat/sdk` on npm registry
- 🔧 **Simplified Configuration**: Only `apiBaseUrl` required (auto-handles WebSocket)
- 📱 **Enhanced Mobile Support**: Better responsive design and touch interactions
- 🎨 **Improved Animations**: Smooth expand/collapse transitions for floating button
- 🔒 **Shadow DOM Isolation**: Prevents CSS conflicts with host website

### Changed
- **BREAKING**: Default mode is now `floating` instead of `fullscreen`
- **BREAKING**: `socketUrl` is now optional (defaults to `apiBaseUrl`)
- **BREAKING**: Removed `mode` configuration option (always floating)
- Improved container setup to avoid blocking page content
- Updated TypeScript definitions for better IntelliSense
- Enhanced error handling and validation

### Fixed
- Fixed issue where SDK would block original page content on initialization
- Fixed WebSocket connection fallback logic
- Fixed responsive design issues on mobile devices
- Fixed z-index conflicts with other floating elements

### Deprecated
- `socketUrl` configuration option (use `apiBaseUrl` instead)
- `mode` configuration option (floating is now the only mode)

## [1.0.0] - 2024-09-10

### Added
- Initial release of Virtual Chat SDK
- WhatsApp and Telegram UI themes
- Real-time WebSocket messaging
- TypeScript support
- Multi-language support
- Customizable colors and positioning
- Event-driven architecture
- Shadow DOM for style isolation

### Features
- Full-screen chat interface
- Virtual user simulation
- Message history and persistence
- Emoji support
- Image sharing capabilities
- Responsive design
- Cross-browser compatibility
