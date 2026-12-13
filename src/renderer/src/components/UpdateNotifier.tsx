import { App, Button, Space } from 'antd'
import { useEffect, useRef } from 'react'
import { api } from '../api'
import { t } from '../i18n'

const POLL_MS = 60_000
const KEY = 'billwise-update-ready'

/**
 * Shows "Update ready" once a new version has downloaded in the background.
 * "Later" hides it for this run; the update then installs when BillWise closes.
 */
export function UpdateNotifier(): null {
  const { notification } = App.useApp()
  const shown = useRef<string | null>(null)

  useEffect(() => {
    let stopped = false
    const poll = async (): Promise<void> => {
      try {
        const s = await api.updates.status()
        if (stopped || s.state !== 'ready' || !s.version || shown.current === s.version) return
        shown.current = s.version
        notification.info({
          key: KEY,
          message: t('Update ready'),
          description: t(
            'BillWise {version} has been downloaded. Restart now to install it, or it will be installed the next time BillWise is closed.',
            { version: s.version }
          ),
          duration: 0,
          placement: 'bottomRight',
          actions: (
            <Space>
              <Button size="small" onClick={() => notification.destroy(KEY)}>
                {t('Later')}
              </Button>
              <Button
                size="small"
                type="primary"
                onClick={() => {
                  notification.destroy(KEY)
                  void api.updates.installNow()
                }}
              >
                {t('Restart now')}
              </Button>
            </Space>
          )
        })
      } catch {
        // Status is local and cheap; a failed poll is simply tried again later.
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [notification])

  return null
}
