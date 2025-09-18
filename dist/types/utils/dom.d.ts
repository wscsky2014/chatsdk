export declare function createElement(tag: string, className?: string, attributes?: Record<string, string>): HTMLElement;
export declare function getElement(selector: string | HTMLElement): HTMLElement | null;
export declare function removeElement(element: HTMLElement): void;
export declare function addStyles(element: HTMLElement, styles: Record<string, string>): void;
export declare function createShadowRoot(element: HTMLElement): ShadowRoot;
export declare function injectCSS(shadowRoot: ShadowRoot | Document, css: string): void;
export declare function sanitizeHTML(html: string): string;
export declare function escapeHTML(text: string): string;
export declare function formatTimestamp(date: Date, language?: string): string;
export declare function debounce<T extends (...args: any[]) => any>(func: T, wait: number): (...args: Parameters<T>) => void;
export declare function throttle<T extends (...args: any[]) => any>(func: T, limit: number): (...args: Parameters<T>) => void;
export declare function generateId(): string;
export declare function isElementInViewport(element: HTMLElement): boolean;
export declare function scrollToBottom(element: HTMLElement, smooth?: boolean): void;
//# sourceMappingURL=dom.d.ts.map