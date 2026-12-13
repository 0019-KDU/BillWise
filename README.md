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
| Schema / query layer | Versioned SQL migrations and prepared statements (no ORM) |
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
| Safety copy before a restore | `%APPDATA%\BillWise\restore-safety-copies\` (last 10) |
| Safety copy before a database update | `%APPDATA%\BillWise\pre-update-backups\` (last 5) |
| Log files | `%APPDATA%\BillWise\logs\` (Settings → About and support → Open logs) |

- **Money** is stored as whole cents in `INTEGER` columns (LKR 1,250.50 → `125050`). No floating point for money.
- **Dates** are ISO text `YYYY-MM-DD`.
- **Bill status** is never typed: the `v_bills` view works it out from payments and today's date.
- **Reports** are always calculated from the raw records, never from stored totals.

### Backups

- A backup is one `.zip` file holding the database, every bill scan and receipt, the logo, and a `manifest.json` with each file's size and SHA-256.
- **Back up now** writes `BillWise-backup-YYYY-MM-DD-HHMMSS.zip`, so several backups a day are all kept.
- **Auto backup** runs when the app closes and keeps the last 30 copies (`BillWise-autobackup-…zip`).
- The database is copied with SQLite's online backup API. The zip is written to a `.partial` file, read back and checked in full, and only then renamed, so a backup that exists is complete.
- **Restore** accepts a `.zip` or an older database-only `.db` backup. It checks every file against the manifest, checks the database (integrity, schema version, tables) and refuses unsafe file names. It then makes a full safety copy of the current data and swaps the files in. If any step fails, for example because antivirus has a file open, everything is put back and the current data is kept.
- **Before a database update** (a new BillWise version with a schema change), a checked copy of the database is made first. If the copy cannot be made, or the update fails, nothing is changed.
- A zip backup can hold at most 4 GB.

### Sign-in and security

- Owner PINs are 6 to 8 digits; staff PINs are 4 to 8 digits. Existing shorter owner PINs keep working until changed.
- After 4 wrong PINs, the name is locked for 30 seconds, doubling with each further wrong PIN up to 30 minutes. Wrong PINs are stored in the database, so restarting BillWise does not reset the lock.
- BillWise signs out after 15 minutes without mouse or keyboard activity. Change this in Settings → General → Security (0 = never).
- The log never contains PINs, PIN hashes or file tokens.

## Languages

BillWise runs in **English** or **Sinhala (සිංහල)**. Pick the language with the switch on the sign-in screen or in the top bar; each computer remembers its choice. Every screen, message, error and PDF report follows it. Data you type (supplier names, notes, categories) is shown as entered.

- Translations live in `src/shared/i18n/si.ts`, keyed by the English text. A text without an entry shows in English.
- Screens use `t('English text')` from `src/renderer/src/i18n.tsx`; values go in as `t('Edit bill {invoiceNo}', { invoiceNo })`.
- Errors from the main process stay in English in the code and are translated on screen, values included.
- `node scripts/i18n-keys.cjs --missing` lists texts with no Sinhala entry. `npm run test:unit` fails if any is missing or a translation drops a `{value}`.
- Sinhala uses the Nirmala UI font that comes with Windows 8.1 and later.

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
- Status: Paid if the balance is 0, Partly paid if some is paid, Overdue if unpaid and past due, otherwise Unpaid. A partly paid bill past its due date is also counted as overdue everywhere (dashboard, Bills page filter, reports) and shows an Overdue tag.
- Payment, expense and cheque status dates cannot be in the future; a payment cannot be dated before its invoice.
- Cheque numbers are unique per bank and direction; only allowed status moves are accepted.
- A bounced (or cancelled) issued cheque reverses its payment and reopens the bill automatically.
- Staff cannot change sales or expenses on a locked day.
- Bills and payments are never deleted: bills are voided, payments are reversed.
- Saving a payment, its cheque and the bill status happens in one transaction.
- Sales cannot be entered for future dates. At least one active owner must remain.

## Getting started (development)

Requirements: Node.js 22 or later. better-sqlite3 13 ships prebuilt Node-API binaries, so no compiler or Visual Studio is needed.

```bash
npm install
```

```bash
npm run dev
```

On first launch BillWise asks for the shop name and creates the owner account.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Type-checks the main, preload, renderer and scripts code |
| `npm run build` | Type-checks and builds the app into `out/` |
| `npm run test:unit` | Fast tests of the backup format, lockout rule, log redaction, validation and money helpers |
| `npm run e2e` | The full end-to-end test (see below) |
| `npm test` | All of the above checks in turn |
| `npm run icon` | Regenerates `build/icon.ico` and `build/icon.png` from `build/icon.svg` |

To run BillWise against a separate data folder (for example to try something without touching your data), set `BILLWISE_DATA_DIR` to a folder path before starting it.

## Example data and end-to-end test

Load a realistic hardware-shop history (suppliers, bills, payments, cheques, two months of sales and expenses) into the app. Close BillWise first.

```bash
npm run demo:seed
```

If BillWise was already set up, add `-- --reset`. Your current database is renamed to `billwise.db.before-demo-<time>` in the same folder, not deleted.

```bash
npm run demo:seed -- --reset
```

Sign in as `owner` with PIN `123456`, or as staff `nimal` with PIN `5678`.

Run the end-to-end test. It loads the same example data into a fresh database in `%TEMP%\billwise-e2e`, then checks every module, role, report and PDF export through the real main-process router. It also checks backups with attachments, restore (including a failed restore being rolled back), database updates, the stored PIN lockout across a restart, idle sign-out, the log file, and recovery after the screen crashes. It never touches your own data.

```bash
npm run e2e
```

The scripts are in `scripts/`. They run inside Electron because better-sqlite3 is built for Electron.

## Building the Windows installer

Build on Windows. `dist:win` only builds; it never uploads anything:

```bash
npm run dist:win
```

The installer is written to `dist/BillWise-Setup-<version>.exe`. It lets the customer choose the install folder and creates desktop and Start menu shortcuts. Uninstalling removes the program but keeps the data in `%APPDATA%\BillWise`. Installing a newer version over an older one keeps the data, and the database is updated (after a safety copy) on first start.

The packaged app turns off developer tools, and its Electron fuses block running it as plain Node, Node options and inspector flags, and loading code from outside the signed `app.asar`.

### Releases and automatic updates

Installers are published to this repo's GitHub **Releases**, and the app updates itself from there: it downloads a new version in the background, asks **Restart now / Later**, and otherwise installs it when BillWise closes, after the closing backup. To release, run `npm version patch`, push the commit and the tag; CircleCI tests, builds and uploads a **draft** release, which you test and then publish. Setup and the full steps are in [docs/release-process.md](docs/release-process.md).

### Code signing

An unsigned installer works, but Windows SmartScreen warns "Windows protected your PC" on first run. To sign it, get a code-signing certificate (OV or EV) from a certificate authority and set these before `npm run dist:win`:

```powershell
$env:CSC_LINK = "C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "the certificate password"
```

In CircleCI, store them as project environment variables with the same names. electron-builder signs the app and installer with SHA-256 and a timestamp. EV certificates kept on a hardware token or in a cloud signing service need that vendor's signing tool instead.

## Project structure

```
src/
  shared/          Types, constants, money/date helpers, Zod schemas, API contract (used by both sides)
  main/
    index.ts       App lifecycle, single-instance lock, crash handling, auto backup on close
    window.ts      Sandboxed BrowserWindow setup, screen crash recovery
    logger.ts      Rotating log file (2 MB × 6 files)
    archive.ts     Zip reader and writer for backups
    db/            SQLite connection, SQL migrations with a safety copy, query helpers
    ipc/           Router (auth, roles, validation) and route modules
    services/      Business logic: suppliers, bills, payments, cheques, sales, expenses,
                   tax, dashboard, reports, PDF, backup, settings, users, audit, files
  preload/         contextBridge: invoke(), printReady() and reportError()
  renderer/src/
    api.ts         Typed client over the bridge
    pages/         Screens for each module
    components/    Layout, money/date inputs, tables, tags, file picker
    report/        Report views shared by the on-screen preview and the PDF print page
scripts/           Example data, end-to-end and unit tests, icon generator
build/             App icon (icon.svg is the source)
```

## Adding a database change

Add a new SQL string to `MIGRATIONS` in `src/main/db/migrations.ts` (never edit one that has shipped) and update the types in `src/shared/types.ts`. At start-up the app copies the database, then applies all pending migrations in one transaction using `PRAGMA user_version`. If one fails, the database is left exactly as it was.
