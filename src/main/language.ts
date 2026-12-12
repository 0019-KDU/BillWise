import { translate, type Language, type Params } from '../shared/i18n'

/**
 * The language the screens are showing, so the main process's own dialogs (crash
 * prompts, file pickers) match. Errors returned to the screens stay in English and
 * are translated there.
 */
let current: Language = 'en'

export function setMainLanguage(language: Language): void {
  current = language
}

export function tr(text: string, params?: Params): string {
  return translate(current, text, params)
}
