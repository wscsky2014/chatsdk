import { ChatSDKConfig } from '../types';
import { SimpleEventEmitter } from '../utils/event-emitter';
export declare class SocketClient extends SimpleEventEmitter {
    private socket;
    private config;
    private reconnectAttempts;
    private maxReconnectAttempts;
    private reconnectDelay;
    constructor(config: ChatSDKConfig);
    connect(): void;
    disconnect(): void;
    isConnected(): boolean;
    joinRoom(projectId: string, userId: string, username: string): void;
    leaveRoom(projectId: string, userId: string): void;
    sendMessage(projectId: string, userId: string, content: string, messageType?: string): void;
    startTyping(projectId: string, userId: string): void;
    stopTyping(projectId: string, userId: string): void;
    private setupEventListeners;
    private handleReconnect;
}
//# sourceMappingURL=client.d.ts.map