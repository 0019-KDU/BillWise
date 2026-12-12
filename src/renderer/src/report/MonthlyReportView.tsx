import { Empty, Num, ReportHeader, Section, SummaryGrid, useMoneyText } from './ReportParts'
import {
  BILL_STATUS_LABELS,
  CHEQUE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  SALES_CHANNELS,
  SALES_CHANNEL_LABELS
} from '@shared/constants'
import { formatDate } from '@shared/dates'
import { sumCents } from '@shared/money'
import type { Cheque, MonthlyReport } from '@shared/types'
import { useSettings } from '../context/SettingsContext'
import { monthName, t } from '../i18n'

function ChequeTable({
  cheques,
  partyLabel
}: {
  cheques: Cheque[]
  partyLabel: string
}): JSX.Element {
  if (!cheques.length) return <Empty text={t('None this month.')} />
  return (
    <table>
      <thead>
        <tr>
          <th>{t('Cheque no.')}</th>
          <th>{partyLabel}</th>
          <th>{t('Bank')}</th>
          <th>{t('Cheque date')}</th>
          <th>{t('Status')}</th>
          <th className="num">{t('Amount')}</th>
        </tr>
      </thead>
      <tbody>
        {cheques.map((c) => (
          <tr key={c.id}>
            <td>{c.chequeNo}</td>
            <td>{c.partyName}</td>
            <td>{[c.bank, c.branch].filter(Boolean).join(', ')}</td>
            <td>{formatDate(c.chequeDate)}</td>
            <td>
              {t(CHEQUE_STATUS_LABELS[c.status])}
              {c.bounceReason ? ` (${c.bounceReason})` : ''}
            </td>
            <Num value={c.amount} />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={5}>{t('Total')}</td>
          <Num value={sumCents(cheques.map((c) => c.amount))} />
        </tr>
      </tfoot>
    </table>
  )
}

/** The monthly report: every figure for the month, in the order the owner reads it. */
export function MonthlyReportView({ data }: { data: MonthlyReport }): JSX.Element {
  const m = useMoneyText()
  const { currency } = useSettings()
  const s = data.summary
  const expenseTotal = sumCents(data.expenses.map((e) => e.amount))

  return (
    <div className="report">
      <ReportHeader
        shop={data.shop}
        title={t('Monthly report')}
        period={monthName(data.month)}
        generatedAt={data.generatedAt}
      />
      <div className="muted" style={{ marginBottom: 6 }}>
        {t('All amounts in')} {currency}.
      </div>

      <Section title={t('1. Summary')}>
        <SummaryGrid
          items={[
            { label: t('Total sales'), value: s.totalSales },
            { label: t('Total expenses'), value: s.totalExpenses },
            { label: t('Bills received'), value: s.billsReceived },
            { label: t('Bills paid'), value: s.billsPaid },
            { label: t('Tax payable'), value: s.taxPayable },
            { label: t('Net profit (excluding tax)'), value: s.netProfit }
          ]}
        />
      </Section>

      <Section title={t('2. Daily sales')}>
        {data.dailySales.length ? (
          <table>
            <thead>
              <tr>
                <th>{t('Date')}</th>
                {SALES_CHANNELS.map((c) => (
                  <th key={c} className="num">
                    {t(SALES_CHANNEL_LABELS[c])}
                  </th>
                ))}
                <th className="num">{t('Total')}</th>
                <th className="num">{t('Tax')}</th>
              </tr>
            </thead>
            <tbody>
              {data.dailySales.map((d) => (
                <tr key={d.id}>
                  <td>{formatDate(d.saleDate)}</td>
                  {SALES_CHANNELS.map((c) => (
                    <Num key={c} value={d[c]} />
                  ))}
                  <Num value={d.total} />
                  <Num value={d.taxAmount} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{t('Total')}</td>
                {SALES_CHANNELS.map((c) => (
                  <Num key={c} value={sumCents(data.dailySales.map((d) => d[c]))} />
                ))}
                <Num value={sumCents(data.dailySales.map((d) => d.total))} />
                <Num value={sumCents(data.dailySales.map((d) => d.taxAmount))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text={t('No sales entered this month.')} />
        )}
      </Section>

      <Section title={t('3. Expenses')}>
        {data.expenses.length ? (
          <>
            <table>
              <thead>
                <tr>
                  <th>{t('Date')}</th>
                  <th>{t('Category')}</th>
                  <th>{t('Description')}</th>
                  <th>{t('Paid by')}</th>
                  <th className="num">{t('Amount')}</th>
                </tr>
              </thead>
              <tbody>
                {data.expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{formatDate(e.expenseDate)}</td>
                    <td>{e.categoryName}</td>
                    <td>{e.description}</td>
                    <td>{e.method}</td>
                    <Num value={e.amount} />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>{t('Total')}</td>
                  <Num value={expenseTotal} />
                </tr>
              </tfoot>
            </table>
            <table style={{ width: '50%', marginTop: 6 }}>
              <thead>
                <tr>
                  <th>{t('Category')}</th>
                  <th className="num">{t('Total')}</th>
                </tr>
              </thead>
              <tbody>
                {data.expensesByCategory.map((c) => (
                  <tr key={c.categoryId}>
                    <td>{c.categoryName}</td>
                    <Num value={c.total} />
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <Empty text={t('No expenses this month.')} />
        )}
      </Section>

      <Section title={t('4. Bills received')}>
        {data.billsReceived.length ? (
          <table>
            <thead>
              <tr>
                <th>{t('Invoice no.')}</th>
                <th>{t('Supplier')}</th>
                <th>{t('Invoice date')}</th>
                <th>{t('Due date')}</th>
                <th>{t('Status')}</th>
                <th className="num">{t('Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {data.billsReceived.map((b) => (
                <tr key={b.id}>
                  <td>{b.invoiceNo}</td>
                  <td>{b.supplierName}</td>
                  <td>{formatDate(b.invoiceDate)}</td>
                  <td>{formatDate(b.dueDate)}</td>
                  <td>{t(BILL_STATUS_LABELS[b.status])}</td>
                  <Num value={b.total} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>{t('Total')}</td>
                <Num value={sumCents(data.billsReceived.map((b) => b.total))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text={t('No bills received this month.')} />
        )}
      </Section>

      <Section title={t('5. Payments made')}>
        {data.payments.length ? (
          <table>
            <thead>
              <tr>
                <th>{t('Date')}</th>
                <th>{t('Supplier')}</th>
                <th>{t('Invoice no.')}</th>
                <th>{t('Method')}</th>
                <th>{t('Cheque no.')}</th>
                <th className="num">{t('Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.paymentDate)}</td>
                  <td>{p.supplierName}</td>
                  <td>{p.invoiceNo}</td>
                  <td>{t(PAYMENT_METHOD_LABELS[p.method])}</td>
                  <td>{p.chequeNo}</td>
                  <Num value={p.amount} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>{t('Total')}</td>
                <Num value={sumCents(data.payments.map((p) => p.amount))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text={t('No payments made this month.')} />
        )}
      </Section>

      <Section title={t('6. Cheques')}>
        <h3 style={{ fontSize: 11, margin: '6px 0 3px' }}>{t('Received')}</h3>
        <ChequeTable cheques={data.chequesReceived} partyLabel={t('Customer')} />
        <h3 style={{ fontSize: 11, margin: '8px 0 3px' }}>{t('Issued')}</h3>
        <ChequeTable cheques={data.chequesIssued} partyLabel={t('Payee')} />
      </Section>

      <Section title={t('7. Unpaid bills at month end ({date})', { date: formatDate(data.to) })}>
        {data.unpaidAtMonthEnd.length ? (
          <table>
            <thead>
              <tr>
                <th>{t('Due date')}</th>
                <th>{t('Supplier')}</th>
                <th>{t('Invoice no.')}</th>
                <th>{t('Invoice date')}</th>
                <th className="num">{t('Total')}</th>
                <th className="num">{t('Unpaid')}</th>
              </tr>
            </thead>
            <tbody>
              {data.unpaidAtMonthEnd.map((b) => (
                <tr key={b.id}>
                  <td>{formatDate(b.dueDate)}</td>
                  <td>{b.supplierName}</td>
                  <td>{b.invoiceNo}</td>
                  <td>{formatDate(b.invoiceDate)}</td>
                  <Num value={b.total} />
                  <Num value={b.balanceAtMonthEnd} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>{t('Total unpaid')}</td>
                <Num value={sumCents(data.unpaidAtMonthEnd.map((b) => b.balanceAtMonthEnd))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text={t('Every bill was paid at month end.')} />
        )}
      </Section>

      <Section title={t('8. Tax summary')}>
        <table style={{ width: '50%' }}>
          <tbody>
            <tr>
              <td>{t('Output tax (on sales)')}</td>
              <td className="num">{m(data.tax.outputTax)}</td>
            </tr>
            <tr>
              <td>{t('Input tax (on supplier bills)')}</td>
              <td className="num">{m(data.tax.inputTax)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>{data.tax.payable >= 0 ? t('Tax payable') : t('Tax credit')}</td>
              <td className="num">{m(Math.abs(data.tax.payable))}</td>
            </tr>
          </tfoot>
        </table>
      </Section>
    </div>
  )
}
