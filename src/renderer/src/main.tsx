import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'

// Record errors that escape React (event handlers, timers, failed promises) in the log file.
const route = (): string => window.location.hash.slice(0, 200)
window.addEventListener('error', (e) => {
  window.billwise.reportError({
    kind: 'error',
    message: e.message || 'Script error',
    stack: e.error instanceof Error ? e.error.stack : undefined,
    route: route()
  })
})
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason as unknown
  window.billwise.reportError({
    kind: 'unhandledrejection',
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
    route: route()
  })
})

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
