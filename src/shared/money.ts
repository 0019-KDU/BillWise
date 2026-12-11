/**
 * Money is always stored and passed around as whole cents (integers).
 * LKR 1,250.50 is 125050. Never use floating point for stored money.
 */
export type Cents = number

/** Convert a decimal amount typed by a user (at most 2 decimals) to whole cents. */
export function toCents(amount: number | string | null | undefined): Cents {
  if (amount === null || amount === undefined || amount === '') return 0
  const value = typeof amount === 'string' ? Number(amount.replace(/,/g, '')) : amount
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100)
}

/** Convert cents to a decimal number for display in an input. */
export function fromCents(cents: Cents | null | undefined): number {
  return (cents ?? 0) / 100
}

export interface MoneyFormat {
  currency: string
  decimals: number
}

export const DEFAULT_MONEY_FORMAT: MoneyFormat = { currency: 'LKR', decimals: 2 }

/** Format cents as text, e.g. `LKR 1,250.50`. */
export function formatMoney(
  cents: Cents | null | undefined,
  format: MoneyFormat = DEFAULT_MONEY_FORMAT,
  withCurrency = true
): string {
  const value = (cents ?? 0) / 100
  const text = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: format.decimals,
    maximumFractionDigits: format.decimals
  }).format(value)
  return withCurrency && format.currency ? `${format.currency} ${text}` : text
}

/** Sum a list of cent values safely. */
export function sumCents(values: Array<Cents | null | undefined>): Cents {
  return values.reduce<number>((acc, v) => acc + (v ?? 0), 0)
}

/**
 * Tax contained in, or added to, an amount at a percentage rate.
 * inclusive=true: the amount already includes tax (tax = amount * r / (100 + r)).
 * inclusive=false: tax is charged on top (tax = amount * r / 100).
 */
export function taxFromAmount(amount: Cents, ratePercent: number, inclusive: boolean): Cents {
  if (!ratePercent || amount <= 0) return 0
  const tax = inclusive
    ? (amount * ratePercent) / (100 + ratePercent)
    : (amount * ratePercent) / 100
  return Math.round(tax)
}
