// DOM Utility Functions

export function createElement(tag: string, className?: string, attributes?: Record<string, string>): HTMLElement {
  const element = document.createElement(tag)
  
  if (className) {
    element.className = className
  }
  
  if (attributes) {
    Object.entries(attributes).forEach(([key, value]) => {
      element.setAttribute(key, value)
    })
  }
  
  return element
}

export function getElement(selector: string | HTMLElement): HTMLElement | null {
  if (typeof selector === 'string') {
    return document.querySelector(selector)
  }
  return selector
}

export function removeElement(element: HTMLElement): void {
  if (element && element.parentNode) {
    element.parentNode.removeChild(element)
  }
}

export function addStyles(element: HTMLElement, styles: Record<string, string>): void {
  Object.entries(styles).forEach(([property, value]) => {
    element.style.setProperty(property, value)
  })
}

export function createShadowRoot(element: HTMLElement): ShadowRoot {
  return element.attachShadow({ mode: 'closed' })
}

export function injectCSS(shadowRoot: ShadowRoot | Document, css: string): void {
  const style = document.createElement('style')
  style.textContent = css
  shadowRoot.appendChild(style)
}

export function sanitizeHTML(html: string): string {
  const div = document.createElement('div')
  div.textContent = html
  return div.innerHTML
}

export function escapeHTML(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

export function formatTimestamp(date: Date, language?: string): string {
  const now = new Date()
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)
  const lang = (language || (typeof navigator !== 'undefined' ? navigator.language : 'en')).toLowerCase()
  const isZh = lang.startsWith('zh')

  if (diffSec < 60) {
    return isZh ? '刚刚' : 'just now'
  }

  if (diffSec < 3600) {
    const minutes = Math.floor(diffSec / 60)
    return isZh ? `${minutes} 分钟前` : `${minutes}m ago`
  }

  if (diffSec < 86400) {
    const hours = Math.floor(diffSec / 3600)
    return isZh ? `${hours} 小时前` : `${hours}h ago`
  }

  // Yesterday
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfYesterday = new Date(startOfToday.getTime() - 86400000)
  if (date >= startOfYesterday && date < startOfToday) {
    const hm = date.toLocaleTimeString(isZh ? 'zh-CN' : undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
    return isZh ? `昨天 ${hm}` : `yesterday ${hm}`
  }

  // Within 7 days
  if ((now.getTime() - date.getTime()) < 7 * 86400000) {
    return date.toLocaleString(isZh ? 'zh-CN' : undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  }

  // Fallback full date
  return date.toLocaleString(isZh ? 'zh-CN' : undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null
  
  return (...args: Parameters<T>) => {
    if (timeout) {
      clearTimeout(timeout)
    }
    
    timeout = setTimeout(() => {
      func(...args)
    }, wait)
  }
}

export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false
  
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args)
      inThrottle = true
      setTimeout(() => {
        inThrottle = false
      }, limit)
    }
  }
}

export function generateId(): string {
  return Math.random().toString(36).substr(2, 9)
}

export function isElementInViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  )
}

export function scrollToBottom(element: HTMLElement, smooth = true): void {
  // Force immediate scroll to bottom
  element.scrollTop = element.scrollHeight

  // Also use scrollTo for better browser compatibility
  if (element.scrollTo) {
    element.scrollTo({
      top: element.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    })
  }
}
