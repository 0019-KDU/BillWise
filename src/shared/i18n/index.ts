import { SI } from './si'

/**
 * BillWise is written in English. Other languages are dictionaries keyed by the
 * English text, so a missing entry shows the English text instead of breaking.
 * `{name}` in a text is filled from `params`.
 */

export const LANGUAGES = ['en', 'si'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', si: 'සිංහල' }

/** Locale for dates and numbers (Intl). */
export const LANGUAGE_LOCALE: Record<Language, string> = { en: 'en-GB', si: 'si-LK' }

const DICTIONARIES: Record<Language, Record<string, string>> = { en: {}, si: SI }

export type Params = Record<string, string | number>

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
}

function fill(text: string, params?: Params): string {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole
  )
}

/** Translate an English UI text, then fill in `{name}` values. */
export function translate(language: Language, text: string, params?: Params): string {
  return fill(DICTIONARIES[language][text] ?? text, params)
}

// ---------- Messages that arrive already filled in (errors from the main process, Zod) ----------

interface Pattern {
  regex: RegExp
  names: string[]
  translation: string
}

const patternCache = new Map<Language, Pattern[]>()

function patterns(language: Language): Pattern[] {
  let list = patternCache.get(language)
  if (list) return list
  list = []
  for (const [english, translation] of Object.entries(DICTIONARIES[language])) {
    if (!/\{\w+\}/.test(english)) continue
    const names: string[] = []
    const source = english
      .split(/(\{\w+\})/)
      .map((part) => {
        const m = /^\{(\w+)\}$/.exec(part)
        if (!m) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        names.push(m[1])
        return '([\\s\\S]*?)'
      })
      .join('')
    list.push({ regex: new RegExp(`^${source}$`), names, translation })
  }
  // Longer (more specific) English texts first.
  list.sort((a, b) => b.regex.source.length - a.regex.source.length)
  patternCache.set(language, list)
  return list
}

/**
 * Translate a message whose values are already filled in, such as
 * "The payment is more than the balance left to pay (LKR 1,000.00)." Exact texts
 * are looked up first; then texts with `{name}` parts are matched as patterns.
 */
export function translateMessage(language: Language, message: string): string {
  if (language === 'en' || !message) return message
  const dict = DICTIONARIES[language]
  if (dict[message]) return dict[message]
  for (const p of patterns(language)) {
    const m = p.regex.exec(message)
    if (!m) continue
    const params: Params = {}
    p.names.forEach((name, i) => (params[name] = translateMessage(language, m[i + 1])))
    return fill(p.translation, params)
  }
  return message
}
