import { registerModule } from '../router'
import {
  auditRoutes,
  authRoutes,
  backupRoutes,
  filesRoutes,
  settingsRoutes,
  systemRoutes,
  usersRoutes
} from './core'

export function registerAllRoutes(): void {
  registerModule('auth', authRoutes)
  registerModule('users', usersRoutes)
  registerModule('settings', settingsRoutes)
  registerModule('backup', backupRoutes)
  registerModule('audit', auditRoutes)
  registerModule('files', filesRoutes)
  registerModule('system', systemRoutes)
}
