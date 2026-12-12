import Database from 'better-sqlite3'
import { app, type WebContents } from 'electron'
import { existsSync, renameSync } from 'fs'
import { join } from 'path'
import { closeDatabase, databasePath, getSqlite, openDatabase } from '../src/main/db/client'
import { registerAllRoutes } from '../src/main/ipc/routes'
import { createClient } from './lib/client'
import { DEMO_LOGINS, seedDemoData } from './lib/demo-data'

/**
 * Load the example data into the real BillWise database (%APPDATA%\BillWise\billwise.db).
 *
 *   npm run demo:seed            only when BillWise has not been set up yet
 *   npm run demo:seed -- --reset rename the current database aside, then load the example data
 */

app.setPath('userData', join(app.getPath('appData'), 'BillWise'))

const reset = process.argv.includes('--reset')

function userCount(path: string): number {
  const db = new Database(path, { readonly: true, fileMustExist: true })
  try {
    const hasUsers = db
      .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
      .get()
    return hasUsers ? (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n : 0
  } finally {
    db.close()
  }
}

async function main(): Promise<number> {
  if (!app.requestSingleInstanceLock()) {
    console.error('BillWise is running. Close it, then run this again.')
    return 1
  }

  const dbPath = databasePath()
  if (existsSync(dbPath) && userCount(dbPath) > 0) {
    if (!reset) {
      console.error(`BillWise already has data in ${dbPath}`)
      console.error('Nothing was changed. To set it aside and load the example data, run:')
      console.error('  npm run demo:seed -- --reset')
      return 2
    }
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
    const aside = `${dbPath}.before-demo-${stamp}`
    for (const suffix of ['-wal', '-shm', '']) {
      if (existsSync(dbPath + suffix)) renameSync(dbPath + suffix, aside + suffix)
    }
    console.log(`Your previous database was kept as ${aside}`)
  }

  openDatabase()
  registerAllRoutes()
  const api = createClient({} as WebContents)
  const ids = await seedDemoData(api)
  await api.auth.logout()

  const bills = countRows('bills')
  const sales = countRows('daily_sales')
  const expenses = countRows('expenses')
  const cheques = countRows('cheques')
  closeDatabase()

  console.log('')
  console.log('Example data loaded into', dbPath)
  console.log(
    `  Suppliers: ${Object.keys(ids.suppliers).length}  Bills: ${bills}  Cheques: ${cheques}`
  )
  console.log(
    `  Sales days: ${sales}  Expenses: ${expenses}  (from ${ids.salesFrom} to ${ids.today})`
  )
  console.log('')
  console.log('Sign in with:')
  console.log(`  Owner  username ${DEMO_LOGINS.owner.username}  PIN ${DEMO_LOGINS.owner.pin}`)
  console.log(`  Staff  username ${DEMO_LOGINS.staff.username}  PIN ${DEMO_LOGINS.staff.pin}`)
  console.log('')
  console.log('Start the app with: npm run dev')
  return 0
}

function countRows(table: string): number {
  return (getSqlite().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
}

app
  .whenReady()
  .then(main)
  .then((code) => app.exit(code))
  .catch((err) => {
    console.error('Loading the example data failed:', err)
    closeDatabase()
    app.exit(1)
  })
