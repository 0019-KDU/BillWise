import type { BillWiseApi } from '../../src/shared/api'
import { addDays, todayIso } from '../../src/shared/dates'
import type { Bill } from '../../src/shared/types'

/**
 * Example data for a small hardware shop, entered through the real API so every
 * business rule runs. Dates are relative to today, so the dashboard always has
 * bills due soon, overdue bills, pending cheques and a full 30-day sales chart.
 */

export const DEMO_LOGINS = {
  owner: { username: 'owner', pin: '123456' },
  staff: { username: 'nimal', pin: '5678' }
} as const

export const VAT_PERCENT = 18

/** Whole rupees to cents. */
export const lkr = (rupees: number): number => Math.round(rupees * 100)

/** VAT added on top of an amount before tax, as on a supplier invoice. */
export const vatOn = (subtotal: number): number => Math.round((subtotal * VAT_PERCENT) / 100)

/** Same numbers on every run. */
function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const isSunday = (iso: string): boolean => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0
const dayOfMonth = (iso: string): number => Number(iso.slice(8, 10))
const weekday = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay()

export interface DemoIds {
  suppliers: Record<SupplierKey, number>
  bills: Record<BillKey, number>
  cheques: { received: Record<string, number>; issued: Record<string, number> }
  salesFrom: string
  today: string
}

type SupplierKey = 'cement' | 'steel' | 'paints' | 'electricals' | 'timber' | 'tools'
type BillKey =
  | 'cementOld'
  | 'cementPaid'
  | 'cementPart'
  | 'steelOverdue'
  | 'steelNew'
  | 'paintsCheque'
  | 'paintsVoided'
  | 'paintsReissued'
  | 'electricalsBounced'
  | 'electricalsStaff'
  | 'timberCash'
  | 'toolsOld'

const SUPPLIERS: Record<SupplierKey, Parameters<BillWiseApi['suppliers']['save']>[0]> = {
  cement: {
    name: 'Tokyo Cement Distributors',
    contactPerson: 'Ruwan Perera',
    phone: '011 245 6789',
    email: 'orders@tokyocement-dist.lk',
    address: '45 Baseline Road, Colombo 09',
    taxRegNo: '114567890-7000',
    creditDays: 30
  },
  steel: {
    name: 'Lanka Steel Traders',
    contactPerson: 'Sanjeewa Fernando',
    phone: '011 268 1122',
    email: 'accounts@lankasteel.lk',
    address: '12 Kelani Valley Road, Wellampitiya',
    taxRegNo: '114998877-7000',
    creditDays: 45
  },
  paints: {
    name: 'Colombo Paints & Chemicals',
    contactPerson: 'Dilani Jayasinghe',
    phone: '011 290 4455',
    email: 'sales@colombopaints.lk',
    address: '210 High Level Road, Nugegoda',
    taxRegNo: '114223344-7000',
    creditDays: 30
  },
  electricals: {
    name: 'Ceylon Electricals',
    contactPerson: 'Asanka Wijeratne',
    phone: '081 222 3344',
    email: null,
    address: '8 Peradeniya Road, Kandy',
    taxRegNo: null,
    creditDays: 14
  },
  timber: {
    name: 'Kandy Timber Mart',
    contactPerson: 'Mohamed Rizwan',
    phone: '077 345 6789',
    email: null,
    address: 'Katugastota Road, Kandy',
    taxRegNo: null,
    creditDays: 0
  },
  tools: {
    name: 'Galle Tools Agency',
    contactPerson: 'Priyantha Silva',
    phone: '091 223 4567',
    email: null,
    address: 'Main Street, Galle',
    taxRegNo: null,
    creditDays: 30
  }
}

export async function seedDemoData(api: BillWiseApi, today = todayIso()): Promise<DemoIds> {
  const day = (daysAgo: number): string => addDays(today, -daysAgo)
  const rand = random(20260101)

  // ---------- Owner, shop and settings ----------
  await api.auth.setupOwner({
    username: DEMO_LOGINS.owner.username,
    pin: DEMO_LOGINS.owner.pin,
    shopName: 'Lanka Hardware Stores'
  })
  await api.settings.update({
    shopName: 'Lanka Hardware Stores',
    shopAddress: '123 Galle Road, Colombo 03',
    shopPhone: '011 234 5678',
    shopTaxRegNo: '102345678-7000',
    currency: 'LKR',
    decimals: 2,
    reminderDays: 7,
    salesTaxInclusive: true,
    expensePaymentMethods: ['Cash', 'Card', 'Bank transfer', 'Cheque'],
    autoBackup: true
  })
  await api.settings.saveTaxRate({
    name: 'VAT',
    ratePercent: VAT_PERCENT,
    effectiveFrom: '2024-01-01'
  })
  await api.users.create({
    username: DEMO_LOGINS.staff.username,
    pin: DEMO_LOGINS.staff.pin,
    role: 'staff'
  })

  // ---------- Suppliers ----------
  const suppliers = {} as Record<SupplierKey, number>
  for (const key of Object.keys(SUPPLIERS) as SupplierKey[]) {
    suppliers[key] = (await api.suppliers.save(SUPPLIERS[key])).id
  }

  // ---------- Bills ----------
  const bills = {} as Record<BillKey, number>
  const addBill = async (
    key: BillKey,
    supplier: SupplierKey,
    invoiceNo: string,
    daysAgo: number,
    subtotalRupees: number,
    notes: string | null = null
  ): Promise<Bill> => {
    const invoiceDate = day(daysAgo)
    const subtotal = lkr(subtotalRupees)
    const taxAmount = vatOn(subtotal)
    const bill = await api.bills.save({
      supplierId: suppliers[supplier],
      invoiceNo,
      invoiceDate,
      receivedDate: daysAgo > 0 ? day(daysAgo - 1) : invoiceDate,
      dueDate: addDays(invoiceDate, SUPPLIERS[supplier].creditDays),
      subtotal,
      taxAmount,
      total: subtotal + taxAmount,
      notes
    })
    bills[key] = bill.id
    return bill
  }

  const toolsOld = await addBill('toolsOld', 'tools', 'GT-0077', 90, 42_500, 'Hand tools restock')
  const cementOld = await addBill('cementOld', 'cement', 'TC-0988', 75, 310_000, '500 bags OPC')
  const steelOverdue = await addBill(
    'steelOverdue',
    'steel',
    'LS-5521',
    60,
    486_000,
    'Tor steel 10mm/12mm'
  )
  const cementPaid = await addBill('cementPaid', 'cement', 'TC-1001', 50, 248_000)
  const electricalsBounced = await addBill(
    'electricalsBounced',
    'electricals',
    'CE-3301',
    35,
    96_400,
    'Cables and switches'
  )
  const paintsCheque = await addBill(
    'paintsCheque',
    'paints',
    'CP-0778',
    28,
    132_750,
    'Emulsion 4L x 60'
  )
  const paintsVoided = await addBill('paintsVoided', 'paints', 'CP-0801', 27, 58_200)
  await addBill(
    'paintsReissued',
    'paints',
    'CP-0802',
    26,
    56_900,
    'Re-issued for CP-0801 with corrected prices'
  )
  const cementPart = await addBill('cementPart', 'cement', 'TC-1042', 20, 275_500)
  await addBill('steelNew', 'steel', 'LS-5590', 10, 352_000, 'Roofing sheets')
  const timberCash = await addBill(
    'timberCash',
    'timber',
    'KT-0210',
    5,
    38_600,
    'Rafters and planks'
  )

  // ---------- Payments to suppliers ----------
  await api.payments.create({
    billId: toolsOld.id,
    paymentDate: day(85),
    amount: toolsOld.total,
    method: 'cash',
    notes: 'Paid at delivery'
  })
  const cementOldPayment = await api.payments.create({
    billId: cementOld.id,
    paymentDate: day(50),
    amount: cementOld.total,
    method: 'cheque',
    cheque: {
      chequeNo: '000451',
      bank: 'Bank of Ceylon',
      branch: 'Colombo Fort',
      chequeDate: day(46)
    }
  })
  await api.cheques.setStatus({ id: cementOldPayment.chequeId!, status: 'cleared', date: day(44) })

  await api.payments.create({
    billId: cementPaid.id,
    paymentDate: day(25),
    amount: cementPaid.total,
    method: 'bank_transfer',
    referenceNo: 'TT-88231'
  })
  await api.payments.create({
    billId: steelOverdue.id,
    paymentDate: day(30),
    amount: lkr(150_000),
    method: 'bank_transfer',
    referenceNo: 'TT-87410',
    notes: 'First instalment'
  })
  await api.payments.create({
    billId: cementPart.id,
    paymentDate: day(5),
    amount: Math.round(cementPart.total / 2),
    method: 'cash',
    notes: 'Half now, rest on due date'
  })
  await api.payments.create({
    billId: timberCash.id,
    paymentDate: day(5),
    amount: timberCash.total,
    method: 'cash'
  })

  // Post-dated cheque that has not cleared yet: the bill shows Paid, the cheque shows "to fund".
  const paintsPayment = await api.payments.create({
    billId: paintsCheque.id,
    paymentDate: day(2),
    amount: paintsCheque.total,
    method: 'cheque',
    cheque: {
      chequeNo: '000468',
      bank: 'Bank of Ceylon',
      branch: 'Colombo Fort',
      chequeDate: addDays(today, 3)
    }
  })

  // A cheque that bounced: its payment is reversed and the bill is open again.
  const electricalsPayment = await api.payments.create({
    billId: electricalsBounced.id,
    paymentDate: day(21),
    amount: electricalsBounced.total,
    method: 'cheque',
    cheque: {
      chequeNo: '000459',
      bank: 'Bank of Ceylon',
      branch: 'Colombo Fort',
      chequeDate: day(20)
    }
  })
  await api.cheques.setStatus({
    id: electricalsPayment.chequeId!,
    status: 'bounced',
    date: day(17),
    reason: 'Insufficient funds in current account'
  })

  // A bill entered twice by mistake is voided, never deleted.
  await api.bills.void({
    id: paintsVoided.id,
    reason: 'Wrong prices; supplier re-issued it as CP-0802'
  })

  // ---------- Cheques received from credit customers ----------
  const received: Record<string, number> = {}
  const addReceived = async (
    key: string,
    partyName: string,
    chequeNo: string,
    bank: string,
    chequeDate: string,
    rupees: number,
    receivedDate: string
  ): Promise<number> => {
    const c = await api.cheques.save({
      direction: 'received',
      partyName,
      chequeNo,
      bank,
      branch: null,
      chequeDate,
      amount: lkr(rupees),
      receivedDate,
      notes: null
    })
    received[key] = c.id
    return c.id
  }
  const sunil = await addReceived(
    'cleared',
    'Sunil Constructions',
    '100234',
    'Bank of Ceylon',
    day(12),
    85_000,
    day(14)
  )
  await api.cheques.setStatus({ id: sunil, status: 'deposited', date: day(10) })
  await api.cheques.setStatus({ id: sunil, status: 'cleared', date: day(7) })

  const ranjith = await addReceived(
    'bounced',
    'Ranjith Silva',
    '900111',
    'Hatton National Bank',
    day(20),
    42_300,
    day(21)
  )
  await api.cheques.setStatus({ id: ranjith, status: 'deposited', date: day(18) })
  await api.cheques.setStatus({
    id: ranjith,
    status: 'bounced',
    date: day(15),
    reason: 'Account closed'
  })

  await addReceived(
    'toDeposit',
    'Perera Builders',
    '556677',
    'Sampath Bank',
    day(3),
    64_750,
    day(4)
  )
  await addReceived(
    'postDated',
    'Mahesh Enterprises',
    '771020',
    'Commercial Bank',
    addDays(today, 5),
    120_000,
    day(1)
  )

  // ---------- Daily sales and expenses ----------
  const categories = await api.settings.categories()
  const cat = (name: string): number => {
    const found = categories.find((c) => c.name === name)
    if (!found) throw new Error(`Missing expense category ${name}`)
    return found.id
  }
  const expense = (
    daysAgoOrDate: string,
    category: string,
    rupees: number,
    method: string,
    description: string
  ) =>
    api.expenses.save({
      expenseDate: daysAgoOrDate,
      categoryId: cat(category),
      amount: lkr(rupees),
      method,
      description
    })

  const salesFrom = day(44)
  for (let d = salesFrom; d < today; d = addDays(d, 1)) {
    const dom = dayOfMonth(d)
    if (dom === 1) await expense(d, 'Rent', 75_000, 'Bank transfer', 'Shop rent')
    if (dom === 10) await expense(d, 'Electricity', 18_450, 'Bank transfer', 'CEB bill')
    if (dom === 12) await expense(d, 'Water', 2_300, 'Cash', 'Water board bill')
    if (dom === 15) await expense(d, 'Phone/Internet', 4_990, 'Card', 'Fibre and mobile')
    if (dom === 25) await expense(d, 'Salaries', 120_000, 'Bank transfer', 'Salaries for 2 staff')
    if (isSunday(d)) continue

    const weekend = weekday(d) === 6
    const total = Math.round((weekend ? 220_000 : 140_000) + rand() * 90_000)
    const card = Math.round(total * (0.2 + rand() * 0.1))
    const bankTransfer = Math.round(total * rand() * 0.1)
    const cheque = rand() < 0.2 ? Math.round(total * 0.08) : 0
    const credit = rand() < 0.35 ? Math.round(total * 0.06) : 0
    const cash = total - card - bankTransfer - cheque - credit
    await api.sales.save({
      saleDate: d,
      cash: lkr(cash),
      card: lkr(card),
      bankTransfer: lkr(bankTransfer),
      cheque: lkr(cheque),
      credit: lkr(credit),
      billCount: 40 + Math.round(rand() * 60),
      notes: weekend ? 'Busy Saturday' : null,
      lock: d < day(1)
    })

    if (weekday(d) === 1 || weekday(d) === 4)
      await expense(d, 'Transport', 3_500, 'Cash', 'Lorry hire for deliveries')
    if (rand() < 0.5)
      await expense(d, 'Tea/Food', 450 + Math.round(rand() * 700), 'Cash', 'Tea for staff')
  }
  await expense(day(18), 'Maintenance', 12_500, 'Cash', 'Roller door repair')
  await expense(day(9), 'Other', 2_150, 'Cash', 'Receipt books and stationery')

  // Supplier no longer used: kept for history, hidden from new bills.
  await api.suppliers.setActive({ id: suppliers.tools, isActive: false })

  // ---------- Staff does today's work ----------
  await api.auth.logout()
  await api.auth.login(DEMO_LOGINS.staff)
  await addBill('electricalsStaff', 'electricals', 'CE-3350', 3, 64_200, 'Entered by staff')
  await api.sales.save({
    saleDate: today,
    cash: lkr(98_500),
    card: lkr(31_200),
    bankTransfer: lkr(12_000),
    cheque: 0,
    credit: lkr(6_400),
    billCount: 52,
    notes: 'Entered by staff, not locked yet'
  })
  await expense(today, 'Tea/Food', 850, 'Cash', 'Tea and biscuits')

  // ---------- Owner pays part of the staff bill ----------
  await api.auth.logout()
  await api.auth.login(DEMO_LOGINS.owner)
  const staffBill = await api.bills.get({ id: bills.electricalsStaff })
  await api.payments.create({
    billId: staffBill.id,
    paymentDate: today,
    amount: lkr(30_000),
    method: 'cash',
    notes: 'Advance'
  })

  return {
    suppliers,
    bills,
    cheques: {
      received,
      issued: {
        cleared: cementOldPayment.chequeId!,
        toFund: paintsPayment.chequeId!,
        bounced: electricalsPayment.chequeId!
      }
    },
    salesFrom,
    today
  }
}
