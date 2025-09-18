import { ChatSDKConfig, ChatMessage, TemplateMessage } from '../types';
import { SimpleEventEmitter } from '../utils/event-emitter';
import { APIClient } from '../api/client';
export interface SimulationData {
    project: {
        id: string;
        name: string;
        uiTemplate: string;
        initialBurstCount: number;
        continuousCount: number;
        messageIntervalMin: number;
        messageIntervalMax: number;
        initialMessageInterval: number;
        primaryColor?: string;
        backgroundColor?: string;
    };
    template: {
        id: string;
        name: string;
        language: string;
    };
    messages: TemplateMessage[];
    session: {
        id: string;
        startedAt: string;
    };
}
export declare class ChatSimulator extends SimpleEventEmitter {
    private config;
    private apiClient;
    private simulationData;
    private displayedMessages;
    private currentMessageIndex;
    private isRunning;
    private isPaused;
    private intervalId;
    private pollingId;
    private burstPhase;
    private totalToShow;
    private virtualLastTimestamp;
    private realLastTimestamp;
    private lastTimestamp;
    private lastDelayMs;
    private userId;
    constructor(config: ChatSDKConfig, apiClient: APIClient);
    initialize(): Promise<void>;
    start(): void;
    private performInitialBurst;
    pause(): void;
    resume(): void;
    stop(): void;
    destroy(): void;
    private scheduleNextMessage;
    private displayNextMessage;
    private loadExistingMessages;
    private startPolling;
    private stopPolling;
    private pollForNewMessages;
    private reconstructVirtualHistoryForDisplay;
    private getLastMessageTimestamp;
    private getUserKey;
    private getProgressKey;
    private getPersistedUserId;
    private persistUserId;
    private loadProgress;
    private saveProgress;
    private clearProgress;
    clearCachedProgress(): void;
    private getRandomInterval;
    private generateUserId;
    get messages(): ChatMessage[];
    get isSimulationRunning(): boolean;
    get isSimulationPaused(): boolean;
    get data(): SimulationData | null;
    sendMessage(content: string, messageType?: string): Promise<void>;
}
//# sourceMappingURL=chat-simulator.d.ts.map