import { EventEmitter } from '../types';
export declare class SimpleEventEmitter implements EventEmitter {
    private events;
    on(event: string, callback: Function): void;
    off(event: string, callback?: Function): void;
    emit(event: string, data?: any): void;
    getEventNames(): string[];
    listenerCount(event: string): number;
    removeAllListeners(): void;
}
//# sourceMappingURL=event-emitter.d.ts.map