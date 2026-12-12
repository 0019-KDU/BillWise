import { Segmented } from 'antd'
import dayjs from 'dayjs'
import 'dayjs/locale/en-gb'
import 'dayjs/locale/si'
import { useSyncExternalStore } from 'react'
import {
  isLanguage,
  LANGUAGE_LOCALE,
  LANGUAGE_NAMES,
  LANGUAGES,
  translate,
  translateMessage,
  type Language,
  type Params
} from '@shared/i18n'

/**
 * The screen language, chosen per computer and kept in local storage. Changing it
 * re-creates the screens (App keys on the language), so every `t()` runs again.
 */

const STORAGE_KEY = 'billwise.language'

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isLanguage(saved)) return saved
  } catch {
    // storage unavailable: use English
  }
  return 'en'
}

let current: Language = initialLanguage()
const listeners = new Set<() => void>()

function apply(language: Language): void {
  dayjs.locale(language === 'si' ? 'si' : 'en-gb')
  document.documentElement.lang = language
  void window.billwise?.invoke('system.setLanguage', { language }).catch(() => undefined)
}
apply(current)

export function getLanguage(): Language {
  return current
}

export function setLanguage(language: Language): void {
  if (language === current) return
  current = language
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // not saved; still switch for this session
  }
  apply(language)
  for (const l of listeners) l()
}

export function useLanguage(): Language {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current
  )
}

/** Translate an English screen text: `t('Save')`, `t('{count} bills', { count })`. */
export function t(text: string, params?: Params): string {
  return translate(current, text, params)
}

/** Translate a message that came from the main process or a validation rule. */
export function tMessage(message: string): string {
  return translateMessage(current, message)
}

/** Locale for Intl date and number formatting. */
export function locale(): string {
  return LANGUAGE_LOCALE[current]
}

// Electron's built-in date data has no Sinhala month names, so they are listed here.
const SI_MONTHS = [
  'ජනවාරි',
  'පෙබරවාරි',
  'මාර්තු',
  'අප්‍රේල්',
  'මැයි',
  'ජූනි',
  'ජූලි',
  'අගෝස්තු',
  'සැප්තැම්බර්',
  'ඔක්තෝබර්',
  'නොවැම්බර්',
  'දෙසැම්බර්'
]

/** "December 2026" or "දෙසැම්බර් 2026". */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  if (current === 'si') return `${SI_MONTHS[m - 1]} ${y}`
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

export function LanguageSwitch({ size }: { size?: 'small' | 'middle' }): JSX.Element {
  const language = useLanguage()
  return (
    <Segmented
      size={size}
      value={language}
      onChange={(v) => setLanguage(v as Language)}
      options={LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] }))}
      aria-label="Language / භාෂාව"
    />
  )
}
