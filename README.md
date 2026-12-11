# BillWise

BillWise is an offline Windows desktop app for a hardware shop. It tracks supplier bills, payments, cheques, daily sales, expenses and tax, and exports a monthly PDF report.

- **Runs fully offline.** One SQLite file on the PC. No server, no internet, no external connections.
- **For the owner and a few staff on one PC**, with username + PIN sign-in and two roles.
- **Installs like any Windows app** (NSIS `.exe`). The database is created on first launch.
- **Currency:** LKR by default, configurable in Settings.

The full functional specification is in [docs/functional-specification.md](docs/functional-specification.md).

## Features

| Module | What it does |
| --- | --- |
| Dashboard | Today's sales and expenses, total unpaid, overdue amount, bills due soon, overdue bills, cheques to deposit or fund, month-to-date figures, 30-day sales chart, quick actions |
| Suppliers | Add, edit, search, outstanding balance per supplier, detail with bills/payments/cheques, deactivate without losing history |
| Bills | Auto due date from credit days, attach a scan, calculated status (Unpaid, Partly paid, Paid, Overdue), filters, next bills to pay with running total, edit and void |
| Payments | Cash, bank transfer or cheque; partial payments; paying by cheque creates the issued cheque; reverse with reason |
| Cheques | Received and issued; Pending → Deposited → Cleared/Bounced, or Cancelled; a bounced issued cheque reverses its payment and reopens the bill |
| End of day | One entry per day split by cash/card/bank/cheque/credit, sales tax, that day's expenses and net, lock (owner-only unlock), history list and calendar |
| Expenses | Categories, payment methods, receipts, per-category totals |
| Tax | Input tax (bills), output tax (sales), payable per month; rate history with start dates; yearly income summary |
| Reports | Monthly report, supplier statement, outstanding bills, cheque register, profit and loss, each exportable to an A4 PDF |
| Settings | Shop profile and logo, currency and decimals, reminder window, tax rates, categories, payment methods, users, backup and restore |
| Security | bcrypt-hashed PINs, Owner/Staff roles enforced in the main process, audit log of every change |

## Tech stack

| Layer | Choice |
| --- | --- |
| Desktop shell | Electron |
| Build tool | electron-vite (main + preload + renderer) |
| UI | React 18 + TypeScript, Ant Design 5, Recharts |
| Database | SQLite via better-sqlite3 (WAL mode) |
| Schema / query layer | Drizzle ORM table definitions, versioned SQL migrations, prepared statements |
| Validation | Zod schemas shared by forms and IPC handlers |
| PDF | Hidden window + `webContents.printToPDF` (A4, page numbers) |
| Installer | electron-builder (NSIS) |

## How the parts talk

```
React screens ──window.billwise.invoke('bills.list', input)──▶ preload (contextBridge)
      ▲                                                              │ ipcRenderer.invoke
      │ { ok, data } | { ok: false, error }                          ▼
      └──────────────────────────────────────────────── main process: router
                                                          ├─ checks session and role
                                                          ├─ validates input with Zod
                                                          └─ service → SQLite (one transaction)
```

1. The renderer never touches the database. It uses the typed client in `src/renderer/src/api.ts` (`api.bills.list(...)`), built from the contract in `src/shared/api.ts`.
2. The preload script exposes a single `invoke(method, input)` bridge. The window is sandboxed with context isolation on and Node integration off.
3. The main process looks up the route, checks the signed-in user's role, validates the input with the same Zod schema the form used, and runs the service.
4. Services enforce the business rules and write to the audit log inside the same SQLite transaction.

## Data

| What | Where |
| --- | --- |
| Database | `%APPDATA%\BillWise\billwise.db` |
| Bill scans, receipts, logo | `%APPDATA%\BillWise\attachments\` |
| Backups | `Documents\BillWise Backups\` by default; choose a USB drive or a Google Drive synced folder in Settings |
| Safety copy before a restore | `%APPDATA%\BillWise\restore-safety-copies\` |

- **Money** is stored as whole cents in `INTEGER` columns (LKR 1,250.50 → `125050`). No floating point for money.
- **Dates** are ISO text `YYYY-MM-DD`.
- **Bill status** is never typed: the `v_bills` view works it out from payments and today's date.
- **Reports** are always calculated from the raw records, never from stored totals.

### Backups

- **Back up now** writes `BillWise-backup-YYYY-MM-DD.db` to the backup folder.
- **Auto backup** runs when the app closes and keeps the last 30 copies.
- Backups use SQLite's online backup API and are written to a `.partial` file that is renamed only when complete, so a copy is never half-written.
- **Restore** checks the file (integrity, schema version, tables), saves a copy of the current database, replaces it and restarts.
- Backups contain the database only. Copy `%APPDATA%\BillWise\attachments` too if you want the scans.

## Roles

| Action | Owner | Staff |
| --- | :-: | :-: |
| View dashboard, suppliers, bills, payments, cheques, sales, expenses | ✓ | ✓ |
| Add bills, end-of-day sales and expenses | ✓ | ✓ |
| Edit sales and expenses on an unlocked day | ✓ | ✓ |
| Change a locked day | ✓ | |
| Lock a day | ✓ | ✓ |
| Unlock a day | ✓ | |
| Add/edit suppliers, edit or void bills | ✓ | |
| Record or reverse payments, manage cheques | ✓ | |
| Delete expenses | ✓ | |
| Tax, reports, settings, users, backup, audit log | ✓ | |

## Business rules enforced in the main process

- The same supplier cannot have two live bills with the same invoice number.
- Due date and received date cannot be before the invoice date; total = amount before tax + tax.
- A payment cannot be more than the bill's remaining balance.
- Status: Paid if the balance is 0, Partly paid if some is paid, Overdue if unpaid and past due, otherwise Unpaid.
- Cheque numbers are unique per bank and direction; only allowed status moves are accepted.
- A bounced (or cancelled) issued cheque reverses its payment and reopens the bill automatically.
- Staff cannot change sales or expenses on a locked day.
- Bills and payments are never deleted: bills are voided, payments are reversed.
- Saving a payment, its cheque and the bill status happens in one transaction.
- Sales cannot be entered for future dates. At least one active owner must remain.

## Getting started (development)

Requirements: Node.js 20 or later. On Windows, better-sqlite3 is rebuilt for Electron on install (prebuilt binaries are used when available).

```bash
npm install
```

```bash
npm run dev
```

On first launch BillWise asks for the shop name and creates the owner account.

Other scripts:

```bash
npm run typecheck
```

```bash
npm run build
```

## Building the Windows installer

Build on Windows (or let the GitHub Actions workflow do it) so better-sqlite3 is compiled for Windows:

```bash
npm run dist:win
```

The installer is written to `dist/BillWise-Setup-<version>.exe`. Put a 256×256 `build/icon.ico` in place to use your own app icon; otherwise Electron's default icon is used.

## Project structure

```
src/
  shared/          Types, constants, money/date helpers, Zod schemas, API contract (used by both sides)
  main/
    index.ts       App lifecycle, single-instance lock, auto backup on close
    window.ts      Sandboxed BrowserWindow setup
    db/            SQLite connection, Drizzle schema, SQL migrations, query helpers
    ipc/           Router (auth, roles, validation) and route modules
    services/      Business logic: suppliers, bills, payments, cheques, sales, expenses,
                   tax, dashboard, reports, PDF, backup, settings, users, audit, files
  preload/         contextBridge: invoke() and printReady()
  renderer/src/
    api.ts         Typed client over the bridge
    pages/         Screens for each module
    components/    Layout, money/date inputs, tables, tags, file picker
    report/        Report views shared by the on-screen preview and the PDF print page
```

## Adding a database change

Add a new SQL string to `MIGRATIONS` in `src/main/db/migrations.ts` (never edit one that has shipped), mirror the change in `src/main/db/schema.ts`, and update the types in `src/shared/types.ts`. The app applies pending migrations at start-up using `PRAGMA user_version`.
