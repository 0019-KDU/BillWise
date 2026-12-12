import { Button, Result, Space } from 'antd'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../i18n'

interface Props {
  children: ReactNode
  /** When this changes (for example the page address), the boundary tries again. */
  resetKey?: string
  /** Full-window layout for the top-level boundary; card layout inside a page. */
  fullScreen?: boolean
}

interface State {
  error: Error | null
}

/**
 * Catches a rendering error so one broken screen shows a friendly message
 * instead of a blank window. The error goes to the log file. Nothing reloads
 * by itself, so a screen that always fails cannot cause a reload loop.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    window.billwise.reportError({
      kind: 'react',
      message: error.message,
      stack: error.stack,
      componentStack: info.componentStack ?? undefined,
      route: window.location.hash.slice(0, 200)
    })
  }

  componentDidUpdate(prev: Props): void {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className={this.props.fullScreen ? 'auth-screen' : undefined}>
        <Result
          status="error"
          title={t('Something went wrong on this screen')}
          subTitle={t('The problem was recorded in the log file. Everything you saved is safe.')}
          extra={
            <Space>
              <Button type="primary" onClick={() => window.location.reload()}>
                {t('Reload BillWise')}
              </Button>
              <Button
                onClick={() => {
                  window.location.hash = '#/'
                  this.setState({ error: null })
                }}
              >
                {t('Go to dashboard')}
              </Button>
            </Space>
          }
        />
      </div>
    )
  }
}
