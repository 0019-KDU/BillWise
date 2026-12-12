export const ROLES = ['owner', 'staff'] as const
export type Role = (typeof ROLES)[number]

/** How a supplier bill can be paid. Cheque creates an issued cheque record. */
export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'cheque'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque'
}

/** Status shown for a bill. Always calculated from payments and the due date, never typed. */
export const BILL_STATUSES = ['unpaid', 'partly_paid', 'paid', 'overdue', 'void'] as const
export type BillStatus = (typeof BILL_STATUSES)[number]
export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  unpaid: 'Unpaid',
  partly_paid: 'Partly paid',
  paid: 'Paid',
  overdue: 'Overdue',
  void: 'Void'
}

export const CHEQUE_DIRECTIONS = ['received', 'issued'] as const
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number]

export const CHEQUE_STATUSES = ['pending', 'deposited', 'cleared', 'bounced', 'cancelled'] as const
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number]
export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  pending: 'Pending',
  deposited: 'Deposited',
  cleared: 'Cleared',
  bounced: 'Bounced',
  cancelled: 'Cancelled'
}

/**
 * Allowed cheque status changes.
 * Received: Pending -> Deposited -> Cleared | Bounced. Issued: Pending -> Cleared | Bounced.
 * A pending cheque of either kind can be cancelled.
 */
export const CHEQUE_TRANSITIONS: Record<ChequeDirection, Record<ChequeStatus, ChequeStatus[]>> = {
  received: {
    pending: ['deposited', 'bounced', 'cancelled'],
    deposited: ['cleared', 'bounced'],
    cleared: [],
    bounced: [],
    cancelled: []
  },
  issued: {
    pending: ['cleared', 'bounced', 'cancelled'],
    deposited: [],
    cleared: [],
    bounced: [],
    cancelled: []
  }
}

export const SALES_CHANNELS = ['cash', 'card', 'bankTransfer', 'cheque', 'credit'] as const
export type SalesChannel = (typeof SALES_CHANNELS)[number]
export const SALES_CHANNEL_LABELS: Record<SalesChannel, string> = {
  cash: 'Cash',
  card: 'Card',
  bankTransfer: 'Bank transfer',
  cheque: 'Cheque',
  credit: 'Credit'
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Water',
  'Phone/Internet',
  'Transport',
  'Salaries',
  'Maintenance',
  'Tea/Food',
  'Other'
]

export const DEFAULT_EXPENSE_PAYMENT_METHODS = ['Cash', 'Card', 'Bank transfer', 'Cheque']

export const DEFAULT_REMINDER_DAYS = 7
export const DEFAULT_IDLE_MINUTES = 15
export const AUTO_BACKUP_KEEP = 30
