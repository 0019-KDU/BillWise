import type { ReactNode } from 'react'
import { useSettings } from '../context/SettingsContext'
import { formatDate } from '@shared/dates'
import type { Cents } from '@shared/money'
import type { AppSettings } from '@shared/types'
import './report.css'
import { locale, t } from '../i18n'
import { COMPANY } from '../components/MadeBy'

export interface ShopInfo {
  shopName: string
  shopAddress: string
  shopPhone: string
  shopTaxRegNo: string
  logoDataUrl: string | null
}

export function shopFrom(settings: AppSettings | null, logoDataUrl: string | null): ShopInfo {
  return {
    shopName: settings?.shopName ?? '',
    shopAddress: settings?.shopAddress ?? '',
    shopPhone: settings?.shopPhone ?? '',
    shopTaxRegNo: settings?.shopTaxRegNo ?? '',
    logoDataUrl
  }
}

export function ReportHeader({
  shop,
  title,
  period,
  generatedAt
}: {
  shop: ShopInfo
  title: string
  period?: string
  generatedAt?: string
}): JSX.Element {
  return (
    <div className="report-header">
      <div className="shop">
        {shop.logoDataUrl && <img src={shop.logoDataUrl} alt="" />}
        <div>
          <h1>{shop.shopName || t('BillWise')}</h1>
          {shop.shopAddress && <div className="muted">{shop.shopAddress}</div>}
          <div className="muted">
            {[
              shop.shopPhone && `Tel: ${shop.shopPhone}`,
              shop.shopTaxRegNo && `Tax reg. no: ${shop.shopTaxRegNo}`
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      </div>
      <div className="title-block">
        <h1>{title}</h1>
        {period && <div>{period}</div>}
        <div className="muted">
          {t('Generated')} {formatDate((generatedAt ?? new Date().toISOString()).slice(0, 10))}{' '}
          {new Date(generatedAt ?? Date.now()).toLocaleTimeString(locale(), {
            hourCycle: 'h23',
            hour: '2-digit',
            minute: '2-digit'
          })}{' '}
          · {t('BillWise by {company}', { company: COMPANY })}
        </div>
      </div>
    </div>
  )
}

/** Money cell, no currency symbol (the currency is stated in the header row). */
export function useMoneyText(): (c: Cents | null | undefined) => string {
  const { money } = useSettings()
  return (c) => money(c, false)
}

export function Num({ value }: { value: Cents | null | undefined }): JSX.Element {
  const m = useMoneyText()
  return <td className={`num${(value ?? 0) < 0 ? ' neg' : ''}`}>{m(value)}</td>
}

export function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

export function Empty({ text }: { text: string }): JSX.Element {
  return <div className="empty">{text}</div>
}

export function SummaryGrid({
  items
}: {
  items: Array<{ label: string; value: Cents }>
}): JSX.Element {
  const { money } = useSettings()
  return (
    <div className="summary-grid">
      {items.map((i) => (
        <div className="cell" key={i.label}>
          <div className="label">{i.label}</div>
          <div className={`value${i.value < 0 ? ' neg' : ''}`}>{money(i.value)}</div>
        </div>
      ))}
    </div>
  )
}
