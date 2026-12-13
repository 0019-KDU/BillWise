import { registerModule } from '../router'
import {
  auditRoutes,
  authRoutes,
  backupRoutes,
  filesRoutes,
  settingsRoutes,
  systemRoutes,
  updatesRoutes,
  usersRoutes
} from './core'
import {
  billsRoutes,
  chequesRoutes,
  dashboardRoutes,
  expensesRoutes,
  paymentsRoutes,
  salesRoutes,
  suppliersRoutes,
  taxRoutes
} from './business'
import { reportsRoutes } from './reports'

export function registerAllRoutes(): void {
  registerModule('auth', authRoutes)
  registerModule('users', usersRoutes)
  registerModule('settings', settingsRoutes)
  registerModule('backup', backupRoutes)
  registerModule('audit', auditRoutes)
  registerModule('files', filesRoutes)
  registerModule('system', systemRoutes)
  registerModule('updates', updatesRoutes)
  registerModule('suppliers', suppliersRoutes)
  registerModule('bills', billsRoutes)
  registerModule('payments', paymentsRoutes)
  registerModule('cheques', chequesRoutes)
  registerModule('sales', salesRoutes)
  registerModule('expenses', expensesRoutes)
  registerModule('tax', taxRoutes)
  registerModule('dashboard', dashboardRoutes)
  registerModule('reports', reportsRoutes)
}
