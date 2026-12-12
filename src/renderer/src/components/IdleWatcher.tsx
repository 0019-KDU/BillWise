import { App } from 'antd'
import { useEffect, useRef } from 'react'
import { api } from '../api'
import { t } from '../i18n'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'

const EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'] as const
const TOUCH_EVERY_MS = 30_000
const CHECK_EVERY_MS = 10_000

/**
 * Signs the user out after the idle time set in Settings. Mouse and keyboard use
 * keeps the session alive in the main process, which also enforces the limit on
 * every action, so the timeout holds even if this screen is frozen.
 */
export function IdleWatcher(): null {
  const { settings } = useSettings()
  const { logout } = useAuth()
  const { message } = App.useApp()
  const minutes = settings?.idleMinutes ?? 0
  const lastActive = useRef(Date.now())
  const lastTouch = useRef(Date.now())

  useEffect(() => {
    if (!minutes) return
    const onActivity = (): void => {
      const now = Date.now()
      lastActive.current = now
      if (now - lastTouch.current > TOUCH_EVERY_MS) {
        lastTouch.current = now
        api.auth.touch().catch(() => undefined)
      }
    }
    for (const e of EVENTS) window.addEventListener(e, onActivity, { capture: true, passive: true })
    const timer = window.setInterval(() => {
      if (Date.now() - lastActive.current > minutes * 60_000) {
        window.clearInterval(timer)
        void logout().then(() =>
          message.info(
            t(
              minutes === 1
                ? 'Signed out after {minutes} minute without activity.'
                : 'Signed out after {minutes} minutes without activity.',
              { minutes }
            ),
            8
          )
        )
      }
    }, CHECK_EVERY_MS)
    return () => {
      for (const e of EVENTS) window.removeEventListener(e, onActivity, { capture: true })
      window.clearInterval(timer)
    }
  }, [minutes, logout, message])

  return null
}
