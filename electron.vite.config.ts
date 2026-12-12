import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/**
 * The page's Content-Security-Policy allows `ws:` only for Vite's live reload while
 * developing. Production builds drop it, so the installed app cannot open any socket.
 */
function productionCsp(): Plugin {
  return {
    name: 'billwise-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const out = html.replace("connect-src 'self' ws:", "connect-src 'self'")
      if (out === html) throw new Error('CSP connect-src not found in index.html')
      return out
    }
  }
}

const alias = {
  '@shared': resolve(__dirname, 'src/shared')
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        ...alias,
        '@renderer': resolve(__dirname, 'src/renderer/src')
      }
    },
    plugins: [react(), productionCsp()],
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html')
      }
    }
  }
})
