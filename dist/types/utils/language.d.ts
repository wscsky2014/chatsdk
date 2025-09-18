export declare const SUPPORTED_LANGUAGES: Record<string, string>;
/**
 * Normalize language code to supported format
 * Handles various input formats and returns a standardized language code
 */
export declare function normalizeLanguageCode(input: string | undefined | null): string;
/**
 * Check if a language code represents Chinese (any variant)
 */
export declare function isChineseLanguage(languageCode: string): boolean;
/**
 * Get display name for a language code
 */
export declare function getLanguageDisplayName(languageCode: string): string;
/**
 * Get all supported language codes
 */
export declare function getSupportedLanguages(): string[];
/**
 * Validate if a language code is supported
 */
export declare function isLanguageSupported(languageCode: string): boolean;
//# sourceMappingURL=language.d.ts.map