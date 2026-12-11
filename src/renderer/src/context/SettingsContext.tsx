import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { api } from '../api'
import { formatMoney, type Cents } from '@shared/money'
import type { AppSettings } from '@shared/types'

interface SettingsValue {
  settings: AppSettings | null
  reload: () => Promise<void>
  money: (cents: Cents | null | undefined, withCurrency?: boolean) => string
  currency: string
}

const SettingsContext = createContext<SettingsValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }): JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)

  const reload = useCallback(async () => {
    setSettings(await api.settings.get())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const value = useMemo<SettingsValue>(() => {
    const format = { currency: settings?.currency ?? 'LKR', decimals: settings?.decimals ?? 2 }
    return {
      settings,
      reload,
      currency: format.currency,
      money: (cents, withCurrency = true) => formatMoney(cents, format, withCurrency)
    }
  }, [settings, reload])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsValue {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}
