# BillWise functional specification

Dec 11, 2026 · @Dilan

## Overview

BillWise is an offline Windows desktop app for a hardware shop. It tracks supplier bills, payments, cheques, daily sales, expenses and tax, then exports a monthly PDF report.

- **Users:** the shop owner and up to a few staff, all on one PC.
- **Runs fully offline:** the database lives inside the app's data folder. No server, no internet, no external connections.
- **Install:** a standard Windows installer (.exe). The database is created automatically on first launch.
- **Currency:** LKR by default, configurable in Settings.

## Tech stack

BillWise uses Electron with React and TypeScript, and an embedded SQLite database file stored on the PC.

| Layer | Choice | Why |
| --- | --- | --- |
| Desktop shell | Electron | Windows app built with web tech |
| Build tool | electron-vite | Fast dev server, builds main + preload + renderer |
| UI | React + TypeScript | Typed forms and screens |
| UI kit | Ant Design (or MUI) | Ready tables, forms, date pickers |
| Database | SQLite via better-sqlite3 | One local file, fast, no server |
| Query layer | SQL with prepared statements | Versioned migrations, no ORM |
| Validation | Zod | Same rules for forms and IPC |
| Charts | Recharts | Dashboard charts |
| PDF | Electron `webContents.printToPDF` | Render an HTML report page, save as PDF |
| Installer | electron-builder (NSIS) | Standard Windows .exe installer |

**How the parts talk:**

1. The React screens (renderer) never touch the database directly.
2. They call functions exposed by the preload script (`window.api.bills.list()` and so on).
3. The preload script sends these calls to the main process over IPC.
4. The main process runs the SQLite query and returns the result.

**Database location:** `%APPDATA%\BillWise\billwise.db` (from `app.getPath('userData')`).

## Dashboard

The dashboard is the home screen. It shows what needs action today at a glance.

- **Summary cards:** today's sales, today's expenses, total unpaid bills, overdue amount.
- **Bills due soon:** bills due in the next 7 days, sorted by due date, with a "Pay" button.
- **Overdue bills:** bills with money still owed (unpaid or partly paid) past their due date, shown in red. The overdue amount here matches the Overdue filter on the Bills page.
- **Cheques to watch:** received cheques ready to deposit, and issued cheques that will clear in the next 7 days.
- **This month so far:** total sales, expenses, bills paid and net profit.
- **Sales chart:** daily sales for the last 30 days.
- **Quick actions:** Add bill, Record payment, End-of-day entry, Add expense.

## Suppliers

Suppliers are the companies that send bills to the shop. Every bill belongs to one supplier.

- **Add / edit supplier:** name, contact person, phone, email, address, tax registration number, default credit days (for example 30).
- **Supplier list:** search by name, and see the outstanding balance for each supplier.
- **Supplier detail:** all bills, payments and cheques for that supplier, plus the total owed.
- **Deactivate:** hide old suppliers without deleting their history.

## Bills and invoices

This module records every supplier bill and tracks whether it has been paid.

- **Add bill:** supplier, invoice number, invoice date, date received, due date, amount before tax, tax amount, total, notes.
- **Auto due date:** when a supplier is picked, due date = invoice date + that supplier's credit days. The user can change it.
- **Attach a scan:** optionally attach a photo or PDF of the bill. The file is copied into the app's data folder.
- **Status:** Unpaid, Partly paid, Paid or Overdue, worked out from payments and the due date.
- **Bill list:** filter by supplier, status, month or due date range; search by invoice number; sort by due date.
- **Bill detail:** bill info, payment history and balance left to pay.
- **Next bills to pay:** a view of unpaid bills sorted by due date, with a running total so the owner can plan cash.
- **Edit / void:** editing is allowed; a bill with payments can be voided but not deleted.

## Payments

A payment settles all or part of one bill. A bill can have many payments.

- **Record payment:** bill, payment date, amount, method (Cash, Bank transfer, Cheque), reference number, notes.
- **Pay by cheque:** choosing Cheque creates an issued cheque record (number, bank, cheque date) linked to this payment.
- **Partial payments:** the bill's balance and status update after every payment.
- **Payment history:** list of all payments, filtered by date, supplier or method.
- **Undo:** a wrong payment can be reversed, which puts the bill balance back.

## Cheques

This module tracks two kinds of cheques: those the shop receives from customers, and those it issues to suppliers.

- **Received cheques:** customer name, cheque number, bank, branch, cheque date, amount, date received. Post-dated cheques are allowed.
- **Issued cheques:** created from a payment, or entered by hand: payee, cheque number, bank, cheque date, amount.
- **Status flow:** Pending, then Deposited (received only), then Cleared or Bounced. Cancelled is also allowed.
- **Bounced cheque:** asks for a reason. For an issued cheque, the linked payment is reversed and the bill becomes unpaid again.
- **Cheque list:** tabs for Received and Issued; filter by status and date; total pending amount shown at the top.
- **Reminders:** received cheques whose date has arrived show on the dashboard as "ready to deposit". Issued cheques clearing in the next 7 days show as "keep funds ready".

## Daily sales (end of day)

At closing time the owner enters one total per day, split by how the money came in.

- **End-of-day form:** date (defaults to today), cash sales, card sales, bank transfer sales, cheque sales, credit sales, total (calculated), number of bills issued (optional), notes.
- **Tax on sales:** sales tax collected that day, entered or calculated from the tax rate in Settings.
- **Same screen, same day's expenses:** the form also lists that day's expenses so the owner sees the full picture before saving.
- **Day summary:** total sales minus total expenses = net for the day.
- **One entry per day:** if the day already has an entry, the form opens it for editing.
- **Lock day:** after saving, the day can be locked so staff cannot change it. Only the owner can unlock it.
- **Sales history:** list and calendar views, filtered by month.

## Expenses

Expenses are shop running costs that are not supplier bills, such as electricity, transport or wages.

- **Add expense:** date, category, amount, payment method, description, optional receipt image.
- **Categories:** editable list in Settings. Defaults: Rent, Electricity, Water, Phone/Internet, Transport, Salaries, Maintenance, Tea/Food, Other.
- **Expense list:** filter by date range and category, with totals per category.
- **Link to the day:** each expense counts in that date's end-of-day summary.

## Tax tracking

BillWise tracks tax paid on purchases and tax collected on sales, so the owner can see the tax payable each month.

- **Input tax:** the tax amount on each supplier bill.
- **Output tax:** the tax amount on each day's sales.
- **Tax payable for the month:** output tax minus input tax.
- **Tax rate:** set in Settings, never hard-coded, because rates change. Keep a history of rates with start dates so old months still calculate correctly.
- **Tax summary screen:** month picker, input tax, output tax, payable amount, and the bills behind each number.
- **Income summary:** monthly gross sales, total costs and net profit, as a basis for income tax. BillWise shows the figures; the accountant files the return.

## Reports and monthly PDF export

The owner picks a month and BillWise saves one PDF with every figure for that month.

**Monthly PDF contents, in order:**

1. Header: shop name, address, phone, logo, report month, date generated.
2. Summary: total sales, total expenses, bills received, bills paid, tax payable, net profit.
3. Daily sales table: one row per day with the sales split and total.
4. Expenses table: by date, plus totals per category.
5. Bills received: invoice number, supplier, invoice date, due date, amount, status.
6. Payments made: date, supplier, invoice number, method, cheque number, amount.
7. Cheques: received and issued, with status.
8. Unpaid bills at month end, sorted by due date.
9. Tax summary: input tax, output tax, payable.

**Other reports (on screen, each also exportable to PDF):**

- Supplier statement: all bills and payments for one supplier in a date range.
- Outstanding bills: everything unpaid today.
- Cheque register: all cheques in a date range.
- Profit and loss for any date range.

**How the PDF is made:** the main process opens a hidden window with a print-styled React report page, loads the month's data, calls `printToPDF` (A4), and saves the file where the user chooses. Page numbers go in the footer.

## Settings, backup and security

Settings hold the shop's details and rules; backup protects the database and every attached file.

**Settings**

- Shop profile: name, address, phone, tax registration number, logo (used in PDFs).
- Tax rates with start dates.
- Currency and number format (default LKR, two decimals).
- Expense categories and payment methods.
- Reminder window: how many days ahead to show bills and cheques (default 7).

**Backup and restore**

- **Manual backup:** one click writes a zip with the database, bill scans, receipts and logo to a chosen folder (USB drive or a Google Drive synced folder) as `BillWise-backup-YYYY-MM-DD-HHMMSS.zip`. A manifest records each file's size and SHA-256.
- **Auto backup:** on app close, the same zip in the backup folder; keep the last 30 copies.
- **Safe copy:** use SQLite's backup API, not a plain file copy; the zip is read back and checked before it is kept, so a backup is never half-written.
- **Restore:** pick a backup (.zip, or an older .db); the app checks every file, saves a full copy of the current data first, then replaces it and restarts. If the swap fails, the current data is put back unchanged.
- **Before a database update:** a checked copy is made first; if it cannot be made, or the update fails, nothing is changed.

**Users and security**

- Login with username and PIN. Two roles: **Owner** (everything) and **Staff** (add bills, sales and expenses only; no delete, no unlock, no settings).
- PINs are stored hashed (bcrypt), never as plain text. Owner PINs are 6 to 8 digits, staff PINs 4 to 8.
- After 4 wrong PINs a name is locked for 30 seconds, doubling up to 30 minutes. The count is stored, so a restart does not clear it.
- The app signs out after a set time without activity (15 minutes by default, 0 = never).
- Problems are written to a log file (no PINs or customer records), which the owner can open from Settings.
- **Audit log:** every create, edit, void and delete is recorded with user and time.

## Database tables

All tables live in one SQLite file. Every table also has `id`, `created_at`, `updated_at` and `created_by`.

| Table | Main columns |
| --- | --- |
| `suppliers` | name, contact\_person, phone, email, address, tax\_reg\_no, credit\_days, is\_active |
| `bills` | supplier\_id, invoice\_no, invoice\_date, received\_date, due\_date, subtotal, tax\_amount, total, status, attachment\_path, notes, is\_void |
| `payments` | bill\_id, payment\_date, amount, method, reference\_no, cheque\_id, notes, is\_reversed |
| `cheques` | direction (received / issued), party\_name, cheque\_no, bank, branch, cheque\_date, amount, status, received\_date, deposited\_date, cleared\_date, bounce\_reason |
| `daily_sales` | sale\_date (unique), cash, card, bank\_transfer, cheque, credit, total, tax\_amount, bill\_count, notes, is\_locked |
| `expenses` | expense\_date, category\_id, amount, method, description, receipt\_path |
| `expense_categories` | name, is\_active |
| `tax_rates` | name, rate\_percent, effective\_from |
| `users` | username, pin\_hash, role, is\_active |
| `settings` | key, value |
| `audit_log` | user\_id, action, table\_name, record\_id, old\_value, new\_value, created\_at |

**Money:** store amounts as whole cents in `INTEGER` columns (LKR 1,250.50 is stored as 125050). Never use floating point for money.

**Dates:** store as ISO text `YYYY-MM-DD`.

## Business rules and validation

These rules keep the numbers correct and must be enforced in the main process, not only in the forms.

- **Duplicate invoice:** the same supplier cannot have two bills with the same invoice number.
- **Dates:** due date cannot be before invoice date; received date cannot be before invoice date.
- **Overpayment:** a payment cannot be more than the bill's remaining balance.
- **Bill status:** calculated, never typed. Paid if balance is 0; Partly paid if some is paid; Overdue if nothing is paid and the due date is before today; otherwise Unpaid. A partly paid bill past its due date keeps the Partly paid status but is also flagged and counted as overdue.
- **Cheque numbers:** unique per bank and direction.
- **Bounced issued cheque:** reverses its payment automatically and reopens the bill.
- **Locked days:** sales and expenses on a locked day cannot be changed by Staff.
- **No hard deletes for money records:** bills and payments are voided or reversed so history and reports stay correct.
- **Transactions:** saving a payment, its cheque and the bill status happens in one database transaction; if any part fails, nothing is saved.
- **Month totals:** reports always calculate from the raw records, never from stored totals.
