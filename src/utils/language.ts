// Language utilities for the SDK

// Top 20 most used languages on the internet (based on web content and user statistics)
export const SUPPORTED_LANGUAGES: Record<string, string> = {
  // Top tier - Most widely used
  'en': 'English',                    // #1 - 60%+ of web content
  'zh': 'Chinese (Simplified)',       // #2 - 1.4B+ speakers
  'es': 'Spanish',                    // #3 - 500M+ speakers
  'ar': 'Arabic',                     // #4 - 400M+ speakers
  'pt': 'Portuguese',                 // #5 - 260M+ speakers
  'ru': 'Russian',                    // #6 - 250M+ speakers
  'ja': 'Japanese',                   // #7 - 125M+ speakers
  'fr': 'French',                     // #8 - 280M+ speakers
  'de': 'German',                     // #9 - 100M+ speakers
  'hi': 'Hindi',                      // #10 - 600M+ speakers

  // Second tier - Significant internet presence
  'it': 'Italian',                    // #11 - 65M+ speakers
  'ko': 'Korean',                     // #12 - 77M+ speakers
  'tr': 'Turkish',                    // #13 - 80M+ speakers
  'pl': 'Polish',                     // #14 - 45M+ speakers
  'nl': 'Dutch',                      // #15 - 24M+ speakers
  'th': 'Thai',                       // #16 - 69M+ speakers
  'vi': 'Vietnamese',                 // #17 - 95M+ speakers
  'id': 'Indonesian',                 // #18 - 270M+ speakers
  'uk': 'Ukrainian',                  // #19 - 40M+ speakers
  'fa': 'Persian (Farsi)',            // #20 - 70M+ speakers

  // Special variants
  'zh-TW': 'Chinese (Traditional)',   // Traditional Chinese
  'pt-BR': 'Portuguese (Brazil)',     // Brazilian Portuguese
}

// Language code normalization mapping
const LANGUAGE_NORMALIZATION: Record<string, string> = {
  // Common locale formats to base language codes
  'en-US': 'en',
  'en-GB': 'en',
  'en-CA': 'en',
  'en-AU': 'en',
  'en-IN': 'en',
  'zh-CN': 'zh',
  'zh-Hans': 'zh',
  'zh-Hant': 'zh-TW',
  'zh-TW': 'zh-TW',
  'zh-HK': 'zh-TW',
  'zh-MO': 'zh-TW',
  'es-ES': 'es',
  'es-MX': 'es',
  'es-AR': 'es',
  'es-CO': 'es',
  'es-CL': 'es',
  'ar-SA': 'ar',
  'ar-EG': 'ar',
  'ar-AE': 'ar',
  'ar-MA': 'ar',
  'pt-BR': 'pt-BR',
  'pt-PT': 'pt',
  'ru-RU': 'ru',
  'ru-UA': 'ru',
  'ja-JP': 'ja',
  'fr-FR': 'fr',
  'fr-CA': 'fr',
  'fr-BE': 'fr',
  'de-DE': 'de',
  'de-AT': 'de',
  'de-CH': 'de',
  'hi-IN': 'hi',
  'it-IT': 'it',
  'ko-KR': 'ko',
  'tr-TR': 'tr',
  'pl-PL': 'pl',
  'nl-NL': 'nl',
  'nl-BE': 'nl',
  'th-TH': 'th',
  'vi-VN': 'vi',
  'id-ID': 'id',
  'uk-UA': 'uk',
  'fa-IR': 'fa',
  'fa-AF': 'fa',

  // Alternative formats with underscores
  'zh_CN': 'zh',
  'zh_TW': 'zh-TW',
  'en_US': 'en',
  'en_GB': 'en',
  'fr_FR': 'fr',
  'de_DE': 'de',
  'es_ES': 'es',
  'ja_JP': 'ja',
  'ko_KR': 'ko',
  'pt_BR': 'pt-BR',
  'pt_PT': 'pt',
  'ru_RU': 'ru',
  'ar_SA': 'ar',
  'hi_IN': 'hi',
  'it_IT': 'it',
  'tr_TR': 'tr',
  'pl_PL': 'pl',
  'nl_NL': 'nl',
  'th_TH': 'th',
  'vi_VN': 'vi',
  'id_ID': 'id',
  'uk_UA': 'uk',
  'fa_IR': 'fa',
  
  // Common alternative names
  'chinese': 'zh',
  'english': 'en',
  'spanish': 'es',
  'arabic': 'ar',
  'portuguese': 'pt',
  'russian': 'ru',
  'japanese': 'ja',
  'french': 'fr',
  'german': 'de',
  'hindi': 'hi',
  'italian': 'it',
  'korean': 'ko',
  'turkish': 'tr',
  'polish': 'pl',
  'dutch': 'nl',
  'thai': 'th',
  'vietnamese': 'vi',
  'indonesian': 'id',
  'ukrainian': 'uk',
  'persian': 'fa',
  'farsi': 'fa',

  // Case variations
  'ZH': 'zh',
  'EN': 'en',
  'ES': 'es',
  'AR': 'ar',
  'PT': 'pt',
  'RU': 'ru',
  'JA': 'ja',
  'FR': 'fr',
  'DE': 'de',
  'HI': 'hi',
  'IT': 'it',
  'KO': 'ko',
  'TR': 'tr',
  'PL': 'pl',
  'NL': 'nl',
  'TH': 'th',
  'VI': 'vi',
  'ID': 'id',
  'UK': 'uk',
  'FA': 'fa'
}

/**
 * Normalize language code to supported format
 * Handles various input formats and returns a standardized language code
 */
export function normalizeLanguageCode(input: string | undefined | null): string {
  if (!input || typeof input !== 'string') {
    return 'en' // Default fallback
  }
  
  // Clean the input
  const cleaned = input.trim()
  if (!cleaned) {
    return 'en'
  }
  
  // Direct match (most common case)
  if (SUPPORTED_LANGUAGES[cleaned]) {
    return cleaned
  }
  
  // Check normalization mapping
  if (LANGUAGE_NORMALIZATION[cleaned]) {
    return LANGUAGE_NORMALIZATION[cleaned]
  }
  
  // Try lowercase version
  const lowercase = cleaned.toLowerCase()
  if (SUPPORTED_LANGUAGES[lowercase]) {
    return lowercase
  }
  
  if (LANGUAGE_NORMALIZATION[lowercase]) {
    return LANGUAGE_NORMALIZATION[lowercase]
  }
  
  // Extract base language from locale format (e.g., 'fr-FR' -> 'fr')
  const baseLang = lowercase.split(/[-_]/)[0]
  if (baseLang && SUPPORTED_LANGUAGES[baseLang]) {
    return baseLang
  }
  
  // Special handling for Chinese variants
  if (baseLang === 'zh' || cleaned.toLowerCase().includes('chinese')) {
    // Check if it's traditional Chinese
    const traditionalIndicators = ['tw', 'hk', 'mo', 'hant', 'traditional']
    const isTraditional = traditionalIndicators.some(indicator => 
      lowercase.includes(indicator)
    )
    return isTraditional ? 'zh-TW' : 'zh'
  }
  
  // Log warning for unsupported language
  console.warn(`[ChatSDK] Unsupported language code: "${input}", falling back to English`)
  
  return 'en' // Final fallback
}

/**
 * Check if a language code represents Chinese (any variant)
 */
export function isChineseLanguage(languageCode: string): boolean {
  const normalized = normalizeLanguageCode(languageCode)
  return normalized === 'zh' || normalized === 'zh-TW'
}

/**
 * Get display name for a language code
 */
export function getLanguageDisplayName(languageCode: string): string {
  const normalized = normalizeLanguageCode(languageCode)
  return SUPPORTED_LANGUAGES[normalized] || 'English'
}

/**
 * Get all supported language codes
 */
export function getSupportedLanguages(): string[] {
  return Object.keys(SUPPORTED_LANGUAGES)
}

/**
 * Validate if a language code is supported
 */
export function isLanguageSupported(languageCode: string): boolean {
  const normalized = normalizeLanguageCode(languageCode)
  return SUPPORTED_LANGUAGES.hasOwnProperty(normalized)
}
