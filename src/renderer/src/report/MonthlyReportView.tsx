import { Empty, Num, ReportHeader, Section, SummaryGrid, useMoneyText } from './ReportParts'
import {
  BILL_STATUS_LABELS,
  CHEQUE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  SALES_CHANNELS,
  SALES_CHANNEL_LABELS
} from '@shared/constants'
import { formatDate, monthLabel } from '@shared/dates'
import { sumCents } from '@shared/money'
import type { Cheque, MonthlyReport } from '@shared/types'
import { useSettings } from '../context/SettingsContext'

function ChequeTable({
  cheques,
  partyLabel
}: {
  cheques: Cheque[]
  partyLabel: string
}): JSX.Element {
  if (!cheques.length) return <Empty text="None this month." />
  return (
    <table>
      <thead>
        <tr>
          <th>Cheque no.</th>
          <th>{partyLabel}</th>
          <th>Bank</th>
          <th>Cheque date</th>
          <th>Status</th>
          <th className="num">Amount</th>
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
              {CHEQUE_STATUS_LABELS[c.status]}
              {c.bounceReason ? ` (${c.bounceReason})` : ''}
            </td>
            <Num value={c.amount} />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={5}>Total</td>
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
        title="Monthly report"
        period={monthLabel(data.month)}
        generatedAt={data.generatedAt}
      />
      <div className="muted" style={{ marginBottom: 6 }}>
        All amounts in {currency}.
      </div>

      <Section title="1. Summary">
        <SummaryGrid
          items={[
            { label: 'Total sales', value: s.totalSales },
            { label: 'Total expenses', value: s.totalExpenses },
            { label: 'Bills received', value: s.billsReceived },
            { label: 'Bills paid', value: s.billsPaid },
            { label: 'Tax payable', value: s.taxPayable },
            { label: 'Net profit (excluding tax)', value: s.netProfit }
          ]}
        />
      </Section>

      <Section title="2. Daily sales">
        {data.dailySales.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {SALES_CHANNELS.map((c) => (
                  <th key={c} className="num">
                    {SALES_CHANNEL_LABELS[c]}
                  </th>
                ))}
                <th className="num">Total</th>
                <th className="num">Tax</th>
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
                <td>Total</td>
                {SALES_CHANNELS.map((c) => (
                  <Num key={c} value={sumCents(data.dailySales.map((d) => d[c]))} />
                ))}
                <Num value={sumCents(data.dailySales.map((d) => d.total))} />
                <Num value={sumCents(data.dailySales.map((d) => d.taxAmount))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text="No sales entered this month." />
        )}
      </Section>

      <Section title="3. Expenses">
        {data.expenses.length ? (
          <>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Paid by</th>
                  <th className="num">Amount</th>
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
                  <td colSpan={4}>Total</td>
                  <Num value={expenseTotal} />
                </tr>
              </tfoot>
            </table>
            <table style={{ width: '50%', marginTop: 6 }}>
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="num">Total</th>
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
          <Empty text="No expenses this month." />
        )}
      </Section>

      <Section title="4. Bills received">
        {data.billsReceived.length ? (
          <table>
            <thead>
              <tr>
                <th>Invoice no.</th>
                <th>Supplier</th>
                <th>Invoice date</th>
                <th>Due date</th>
                <th>Status</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.billsReceived.map((b) => (
                <tr key={b.id}>
                  <td>{b.invoiceNo}</td>
                  <td>{b.supplierName}</td>
                  <td>{formatDate(b.invoiceDate)}</td>
                  <td>{formatDate(b.dueDate)}</td>
                  <td>{BILL_STATUS_LABELS[b.status]}</td>
                  <Num value={b.total} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Total</td>
                <Num value={sumCents(data.billsReceived.map((b) => b.total))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text="No bills received this month." />
        )}
      </Section>

      <Section title="5. Payments made">
        {data.payments.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Supplier</th>
                <th>Invoice no.</th>
                <th>Method</th>
                <th>Cheque no.</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.paymentDate)}</td>
                  <td>{p.supplierName}</td>
                  <td>{p.invoiceNo}</td>
                  <td>{PAYMENT_METHOD_LABELS[p.method]}</td>
                  <td>{p.chequeNo}</td>
                  <Num value={p.amount} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Total</td>
                <Num value={sumCents(data.payments.map((p) => p.amount))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text="No payments made this month." />
        )}
      </Section>

      <Section title="6. Cheques">
        <h3 style={{ fontSize: 11, margin: '6px 0 3px' }}>Received</h3>
        <ChequeTable cheques={data.chequesReceived} partyLabel="Customer" />
        <h3 style={{ fontSize: 11, margin: '8px 0 3px' }}>Issued</h3>
        <ChequeTable cheques={data.chequesIssued} partyLabel="Payee" />
      </Section>

      <Section title={`7. Unpaid bills at month end (${formatDate(data.to)})`}>
        {data.unpaidAtMonthEnd.length ? (
          <table>
            <thead>
              <tr>
                <th>Due date</th>
                <th>Supplier</th>
                <th>Invoice no.</th>
                <th>Invoice date</th>
                <th className="num">Total</th>
                <th className="num">Unpaid</th>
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
                <td colSpan={5}>Total unpaid</td>
                <Num value={sumCents(data.unpaidAtMonthEnd.map((b) => b.balanceAtMonthEnd))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text="Every bill was paid at month end." />
        )}
      </Section>

      <Section title="8. Tax summary">
        <table style={{ width: '50%' }}>
          <tbody>
            <tr>
              <td>Output tax (on sales)</td>
              <td className="num">{m(data.tax.outputTax)}</td>
            </tr>
            <tr>
              <td>Input tax (on supplier bills)</td>
              <td className="num">{m(data.tax.inputTax)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>{data.tax.payable >= 0 ? 'Tax payable' : 'Tax credit'}</td>
              <td className="num">{m(Math.abs(data.tax.payable))}</td>
            </tr>
          </tfoot>
        </table>
      </Section>
    </div>
  )
}
