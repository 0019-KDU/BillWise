import { Empty, Num, ReportHeader, Section, SummaryGrid, type ShopInfo } from './ReportParts'
import { BILL_STATUS_LABELS, CHEQUE_STATUS_LABELS } from '@shared/constants'
import { daysBetween, formatDate, todayIso } from '@shared/dates'
import { sumCents } from '@shared/money'
import type { Bill, Cheque, ProfitAndLoss, SupplierStatement } from '@shared/types'

const period = (from: string, to: string): string => `${formatDate(from)} to ${formatDate(to)}`

export function SupplierStatementView({
  shop,
  data
}: {
  shop: ShopInfo
  data: SupplierStatement
}): JSX.Element {
  const s = data.supplier
  return (
    <div className="report">
      <ReportHeader shop={shop} title="Supplier statement" period={period(data.from, data.to)} />
      <Section title={s.name}>
        <div className="muted">
          {[
            s.contactPerson,
            s.phone,
            s.email,
            s.address,
            s.taxRegNo && `Tax reg. no: ${s.taxRegNo}`
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </Section>
      <Section title="Bills and payments">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Invoice no.</th>
              <th>Details</th>
              <th className="num">Billed</th>
              <th className="num">Paid</th>
              <th className="num">Balance owed</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{formatDate(data.from)}</td>
              <td />
              <td>Opening balance</td>
              <td />
              <td />
              <Num value={data.openingBalance} />
            </tr>
            {data.lines.map((l, i) => (
              <tr key={i}>
                <td>{formatDate(l.date)}</td>
                <td>{l.reference}</td>
                <td>{l.description}</td>
                {l.debit ? <Num value={l.debit} /> : <td />}
                {l.credit ? <Num value={l.credit} /> : <td />}
                <Num value={l.balance} />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Closing balance at {formatDate(data.to)}</td>
              <Num value={sumCents(data.lines.map((l) => l.debit))} />
              <Num value={sumCents(data.lines.map((l) => l.credit))} />
              <Num value={data.closingBalance} />
            </tr>
          </tfoot>
        </table>
      </Section>
    </div>
  )
}

export function OutstandingView({ shop, bills }: { shop: ShopInfo; bills: Bill[] }): JSX.Element {
  const today = todayIso()
  return (
    <div className="report">
      <ReportHeader shop={shop} title="Outstanding bills" period={`As of ${formatDate(today)}`} />
      <Section title="Summary">
        <SummaryGrid
          items={[
            { label: 'Total unpaid', value: sumCents(bills.map((b) => b.balance)) },
            {
              label: 'Overdue',
              value: sumCents(bills.filter((b) => b.isOverdue).map((b) => b.balance))
            },
            {
              label: 'Not yet due',
              value: sumCents(bills.filter((b) => !b.isOverdue).map((b) => b.balance))
            }
          ]}
        />
      </Section>
      <Section title="Unpaid bills by due date">
        {bills.length ? (
          <table>
            <thead>
              <tr>
                <th>Due date</th>
                <th>Days</th>
                <th>Supplier</th>
                <th>Invoice no.</th>
                <th>Status</th>
                <th className="num">Total</th>
                <th className="num">Paid</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => {
                const days = daysBetween(today, b.dueDate)
                return (
                  <tr key={b.id}>
                    <td>{formatDate(b.dueDate)}</td>
                    <td className={days < 0 ? 'neg' : ''}>
                      {days < 0 ? `${-days} late` : days === 0 ? 'today' : `in ${days}`}
                    </td>
                    <td>{b.supplierName}</td>
                    <td>{b.invoiceNo}</td>
                    <td>{BILL_STATUS_LABELS[b.status]}</td>
                    <Num value={b.total} />
                    <Num value={b.paidAmount} />
                    <Num value={b.balance} />
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={7}>Total</td>
                <Num value={sumCents(bills.map((b) => b.balance))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text="Nothing is unpaid." />
        )}
      </Section>
    </div>
  )
}

export function ChequeRegisterView({
  shop,
  cheques,
  from,
  to
}: {
  shop: ShopInfo
  cheques: Cheque[]
  from: string
  to: string
}): JSX.Element {
  const table = (list: Cheque[], party: string): JSX.Element =>
    list.length ? (
      <table>
        <thead>
          <tr>
            <th>Cheque date</th>
            <th>Cheque no.</th>
            <th>{party}</th>
            <th>Bank</th>
            <th>Status</th>
            <th>Status date</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <td>{formatDate(c.chequeDate)}</td>
              <td>{c.chequeNo}</td>
              <td>{c.partyName}</td>
              <td>{[c.bank, c.branch].filter(Boolean).join(', ')}</td>
              <td>
                {CHEQUE_STATUS_LABELS[c.status]}
                {c.bounceReason ? ` (${c.bounceReason})` : ''}
              </td>
              <td>
                {formatDate(c.clearedDate ?? c.bouncedDate ?? c.depositedDate ?? c.cancelledDate)}
              </td>
              <Num value={c.amount} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={6}>Total</td>
            <Num value={sumCents(list.map((c) => c.amount))} />
          </tr>
        </tfoot>
      </table>
    ) : (
      <Empty text="None in this period." />
    )
  return (
    <div className="report">
      <ReportHeader shop={shop} title="Cheque register" period={period(from, to)} />
      <Section title="Received cheques">
        {table(
          cheques.filter((c) => c.direction === 'received'),
          'Customer'
        )}
      </Section>
      <Section title="Issued cheques">
        {table(
          cheques.filter((c) => c.direction === 'issued'),
          'Payee'
        )}
      </Section>
    </div>
  )
}

export function ProfitLossView({
  shop,
  data
}: {
  shop: ShopInfo
  data: ProfitAndLoss
}): JSX.Element {
  const row = (label: string, value: number, strong = false): JSX.Element => (
    <tr style={strong ? { fontWeight: 700 } : undefined}>
      <td>{label}</td>
      <Num value={value} />
    </tr>
  )
  return (
    <div className="report">
      <ReportHeader shop={shop} title="Profit and loss" period={period(data.from, data.to)} />
      <Section title="Income">
        <table style={{ width: '60%' }}>
          <tbody>
            {row('Sales (as entered)', data.sales)}
            {row('Less: sales tax collected', -data.salesTax)}
            {row('Net sales', data.netSales, true)}
          </tbody>
        </table>
      </Section>
      <Section title="Costs">
        <table style={{ width: '60%' }}>
          <tbody>
            {row('Supplier bills received', data.purchases)}
            {row('Less: tax on supplier bills', -data.purchaseTax)}
            {row('Net purchases', data.netPurchases, true)}
            {data.expensesByCategory.map((c) => (
              <tr key={c.categoryId}>
                <td style={{ paddingLeft: 18 }}>Expenses: {c.categoryName}</td>
                <Num value={c.total} />
              </tr>
            ))}
            {row('Total expenses', data.expenses, true)}
            {row('Total costs', data.totalCosts, true)}
          </tbody>
        </table>
      </Section>
      <Section title="Result">
        <SummaryGrid
          items={[
            { label: 'Net sales', value: data.netSales },
            { label: 'Total costs', value: data.totalCosts },
            { label: data.netProfit >= 0 ? 'Net profit' : 'Net loss', value: data.netProfit }
          ]}
        />
        <p className="muted">
          Purchases are counted by invoice date. For the income tax return, check the figures with
          your accountant.
        </p>
      </Section>
    </div>
  )
}
