import { useEffect, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api'
import { useSettings } from '../context/SettingsContext'
import { MonthlyReportView } from './MonthlyReportView'
import {
  ChequeRegisterView,
  OutstandingView,
  ProfitLossView,
  SupplierStatementView
} from './OtherReportViews'
import { shopFrom } from './ReportParts'
import type { ReportKind } from '@shared/api'
import type { AppSettings } from '@shared/types'

async function loadReport(
  kind: ReportKind,
  p: URLSearchParams,
  settings: AppSettings
): Promise<ReactNode> {
  const from = p.get('from') ?? ''
  const to = p.get('to') ?? ''
  if (kind === 'monthly')
    return <MonthlyReportView data={await api.reports.monthly({ month: p.get('month') ?? '' })} />
  const shop = shopFrom(settings, await api.settings.logoDataUrl())
  switch (kind) {
    case 'supplier-statement':
      return (
        <SupplierStatementView
          shop={shop}
          data={await api.reports.supplierStatement({
            supplierId: Number(p.get('supplierId')),
            from,
            to
          })}
        />
      )
    case 'outstanding':
      return <OutstandingView shop={shop} bills={await api.reports.outstanding()} />
    case 'cheque-register':
      return (
        <ChequeRegisterView
          shop={shop}
          from={from}
          to={to}
          cheques={await api.reports.chequeRegister({ from, to })}
        />
      )
    case 'profit-loss':
      return <ProfitLossView shop={shop} data={await api.reports.profitAndLoss({ from, to })} />
    default:
      throw new Error(`Unknown report: ${kind}`)
  }
}

/**
 * Rendered only inside the hidden PDF window. It loads the report's data, renders it,
 * then tells the main process it is ready to print.
 */
export function PrintPage(): JSX.Element {
  const { kind } = useParams()
  const [params] = useSearchParams()
  const { settings } = useSettings()
  const [content, setContent] = useState<ReactNode>(null)

  useEffect(() => {
    document.body.style.background = '#fff'
  }, [])

  useEffect(() => {
    if (!settings) return
    loadReport(kind as ReportKind, params, settings)
      .then(setContent)
      .catch((err) => window.billwise.printReady(false, errorMessage(err)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, settings])

  useEffect(() => {
    if (!content) return
    // Wait two frames so layout and images are done before printing.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setTimeout(() => window.billwise.printReady(true), 100))
    )
  }, [content])

  return <div style={{ background: '#fff' }}>{content}</div>
}
