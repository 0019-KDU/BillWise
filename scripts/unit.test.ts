import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readZipEntries, readZipEntry, ZipWriter } from '../src/main/archive'
import { formatLine, redact } from '../src/main/log-format'
import { lockoutDelayMs, MAX_LOCK_MS, waitText } from '../src/main/lockout-policy'
import { addDays, todayIso } from '../src/shared/dates'
import { translate, translateMessage } from '../src/shared/i18n'
import { SI } from '../src/shared/i18n/si'
import { formatMoney, taxFromAmount, toCents } from '../src/shared/money'
import {
  billPageInput,
  expenseInput,
  paymentInput,
  settingsInput,
  setupOwnerInput,
  userCreateInput
} from '../src/shared/schemas'

/** Fast checks of the pure modules. Run with `npm run test:unit`. */

const dir = mkdtempSync(join(tmpdir(), 'billwise-unit-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))

test('zip: files written are read back byte for byte', () => {
  const path = join(dir, 'a.zip')
  const big = Buffer.alloc(300_000, 7)
  const random = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7919) % 256))
  const zip = new ZipWriter(path)
  zip.add('billwise.db', big, true)
  zip.add('attachments/bills/scan 1.pdf', random, false)
  zip.add('attachments/logo/ලාංඡනය.png', Buffer.from('logo'), false)
  zip.close()
  const entries = readZipEntries(path)
  assert.deepEqual(
    entries.map((e) => e.name),
    ['billwise.db', 'attachments/bills/scan 1.pdf', 'attachments/logo/ලාංඡනය.png']
  )
  assert.ok(entries[0].compressedSize < big.length, 'database is compressed')
  assert.deepEqual(readZipEntry(path, entries[0]), big)
  assert.deepEqual(readZipEntry(path, entries[1]), random)
  assert.equal(readZipEntry(path, entries[2]).toString(), 'logo')
})

test('zip: a damaged file is detected by its checksum', () => {
  const path = join(dir, 'b.zip')
  const zip = new ZipWriter(path)
  zip.add('attachments/x.bin', Buffer.alloc(1000, 1), false)
  zip.close()
  const bytes = readFileSync(path)
  bytes[100] ^= 0xff
  writeFileSync(path, bytes)
  const [entry] = readZipEntries(path)
  assert.throws(() => readZipEntry(path, entry), /damaged/)
})

test('zip: a file that is not a zip is refused', () => {
  const path = join(dir, 'c.zip')
  writeFileSync(path, Buffer.alloc(500, 3))
  assert.throws(() => readZipEntries(path), /not a backup/)
})

test('lockout: 4 free tries, then 30 s doubling up to 30 min', () => {
  assert.equal(lockoutDelayMs(1), 0)
  assert.equal(lockoutDelayMs(4), 0)
  assert.equal(lockoutDelayMs(5), 30_000)
  assert.equal(lockoutDelayMs(6), 60_000)
  assert.equal(lockoutDelayMs(7), 120_000)
  assert.equal(lockoutDelayMs(11), MAX_LOCK_MS)
  assert.equal(lockoutDelayMs(50), MAX_LOCK_MS)
  assert.equal(waitText(1_000), '1 second')
  assert.equal(waitText(29_500), '30 seconds')
  assert.equal(waitText(61_000), '2 minutes')
})

test('log: PINs, hashes and tokens are never written', () => {
  const masked = redact({
    username: 'owner',
    pin: '123456',
    newPin: '654321',
    pinHash: '$2a$10$abc',
    attachmentToken: 'uuid',
    nested: { currentPin: '1', amount: 100 }
  }) as Record<string, unknown>
  assert.equal(masked.username, 'owner')
  for (const k of ['pin', 'newPin', 'pinHash', 'attachmentToken'])
    assert.equal(masked[k], '[redacted]')
  assert.deepEqual(masked.nested, { currentPin: '[redacted]', amount: 100 })
  const line = formatLine('WARN', 'main', 'Wrong PIN\nsecond line', { pin: '9999' }, new Date(0))
  assert.equal(
    line,
    '1970-01-01T00:00:00.000Z WARN  [main] Wrong PIN second line {"pin":"[redacted]"}\n'
  )
  assert.ok(!line.includes('9999'))
})

test('validation: no future payment, expense or status dates', () => {
  const tomorrow = addDays(todayIso(), 1)
  const pay = { billId: 1, amount: 100, method: 'cash' as const }
  assert.equal(paymentInput.safeParse({ ...pay, paymentDate: todayIso() }).success, true)
  assert.equal(paymentInput.safeParse({ ...pay, paymentDate: tomorrow }).success, false)
  const exp = { categoryId: 1, amount: 100, method: 'Cash' }
  assert.equal(expenseInput.safeParse({ ...exp, expenseDate: tomorrow }).success, false)
})

test('validation: owner PINs need 6 to 8 digits, staff PINs 4 to 8', () => {
  assert.equal(
    setupOwnerInput.safeParse({ username: 'owner', pin: '1234', shopName: 'S' }).success,
    false
  )
  assert.equal(
    setupOwnerInput.safeParse({ username: 'owner', pin: '123456', shopName: 'S' }).success,
    true
  )
  assert.equal(
    userCreateInput.safeParse({ username: 'boss', pin: '1234', role: 'owner' }).success,
    false
  )
  assert.equal(
    userCreateInput.safeParse({ username: 'kasun', pin: '1234', role: 'staff' }).success,
    true
  )
})

test('validation: idle time defaults to 15 minutes and is limited', () => {
  const base = {
    shopName: 'S',
    shopAddress: '',
    shopPhone: '',
    shopTaxRegNo: '',
    currency: 'LKR',
    decimals: 2,
    reminderDays: 7,
    salesTaxInclusive: true,
    expensePaymentMethods: ['Cash'],
    autoBackup: true
  }
  assert.equal(settingsInput.parse(base).idleMinutes, 15)
  assert.equal(settingsInput.safeParse({ ...base, idleMinutes: 0 }).success, true)
  assert.equal(settingsInput.safeParse({ ...base, idleMinutes: 241 }).success, false)
  assert.equal(
    settingsInput.safeParse({ ...base, expensePaymentMethods: Array(21).fill('x') }).success,
    false
  )
})

test('validation: bill pages are 10 to 100 rows', () => {
  assert.equal(billPageInput.safeParse({ page: 1, pageSize: 25 }).success, true)
  assert.equal(billPageInput.safeParse({ page: 0, pageSize: 25 }).success, false)
  assert.equal(billPageInput.safeParse({ page: 1, pageSize: 1000 }).success, false)
})

test('money: cents and tax rounding', () => {
  assert.equal(toCents('1,250.50'), 125050)
  assert.equal(toCents(0.1 + 0.2), 30)
  assert.equal(formatMoney(125050), 'LKR 1,250.50')
  assert.equal(formatMoney(125050, { currency: 'LKR', decimals: 0 }), 'LKR 1,251')
  assert.equal(taxFromAmount(11800, 18, true), 1800)
  assert.equal(taxFromAmount(10000, 18, false), 1800)
})

test('i18n: every text BillWise can show has a Sinhala translation', () => {
  const missing = execFileSync(process.execPath, ['scripts/i18n-keys.cjs', '--missing'])
    .toString()
    .trim()
  assert.equal(missing, '', `Missing Sinhala texts:\n${missing}`)
})

test('i18n: translations keep every {value} placeholder', () => {
  const names = (s: string): string =>
    [...s.matchAll(/\{(\w+)\}/g)]
      .map((m) => m[1])
      .sort()
      .join(',')
  for (const [en, si] of Object.entries(SI)) assert.equal(names(si), names(en), en)
})

test('i18n: screen texts are translated and filled in, English stays as written', () => {
  assert.equal(translate('en', 'Save bill'), 'Save bill')
  assert.equal(translate('si', 'Save bill'), 'බිල්පත සුරකින්න')
  assert.equal(
    translate('si', 'Edit bill {invoiceNo}', { invoiceNo: 'INV-7' }),
    'බිල්පත INV-7 සංස්කරණය කරන්න'
  )
  assert.equal(translate('si', 'Not in the dictionary'), 'Not in the dictionary')
})

test('i18n: messages from the main process are translated with their values', () => {
  assert.equal(
    translateMessage('si', 'The payment is more than the balance left to pay (LKR 1,000.00).'),
    'ගෙවීම, ගෙවීමට ඉතිරි ශේෂයට (LKR 1,000.00) වඩා වැඩියි.'
  )
  assert.equal(
    translateMessage('si', 'Too many wrong PINs. Try again in 30 seconds.'),
    'වැරදි PIN අංක ඕනෑවට වඩා ඇතුළත් කර ඇත. තත්පර 30කින් නැවත උත්සාහ කරන්න.'
  )
  assert.equal(translateMessage('si', 'Bill was not found.'), 'බිල්පත හමු නොවීය.')
  assert.equal(
    translateMessage('si', 'This date cannot be in the future'),
    'මෙම දිනය අනාගතයේ විය නොහැක'
  )
  assert.equal(translateMessage('si', 'Some new message'), 'Some new message')
  assert.equal(translateMessage('en', 'Wrong username or PIN.'), 'Wrong username or PIN.')
})
