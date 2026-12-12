import { Empty, Num, ReportHeader, Section, SummaryGrid, type ShopInfo } from './ReportParts'
import { BILL_STATUS_LABELS, CHEQUE_STATUS_LABELS } from '@shared/constants'
import { daysBetween, formatDate, todayIso } from '@shared/dates'
import { sumCents } from '@shared/money'
import type { Bill, Cheque, ProfitAndLoss, SupplierStatement } from '@shared/types'
import { t } from '../i18n'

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
      <ReportHeader
        shop={shop}
        title={t('Supplier statement')}
        period={period(data.from, data.to)}
      />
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
      <Section title={t('Bills and payments')}>
        <table>
          <thead>
            <tr>
              <th>{t('Date')}</th>
              <th>{t('Invoice no.')}</th>
              <th>{t('Details')}</th>
              <th className="num">{t('Billed')}</th>
              <th className="num">{t('Paid')}</th>
              <th className="num">{t('Balance owed')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{formatDate(data.from)}</td>
              <td />
              <td>{t('Opening balance')}</td>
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
              <td colSpan={3}>
                {t('Closing balance at')} {formatDate(data.to)}
              </td>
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
      <ReportHeader
        shop={shop}
        title={t('Outstanding bills')}
        period={`As of ${formatDate(today)}`}
      />
      <Section title={t('Summary')}>
        <SummaryGrid
          items={[
            { label: t('Total unpaid'), value: sumCents(bills.map((b) => b.balance)) },
            {
              label: t('Overdue'),
              value: sumCents(bills.filter((b) => b.isOverdue).map((b) => b.balance))
            },
            {
              label: t('Not yet due'),
              value: sumCents(bills.filter((b) => !b.isOverdue).map((b) => b.balance))
            }
          ]}
        />
      </Section>
      <Section title={t('Unpaid bills by due date')}>
        {bills.length ? (
          <table>
            <thead>
              <tr>
                <th>{t('Due date')}</th>
                <th>{t('Days')}</th>
                <th>{t('Supplier')}</th>
                <th>{t('Invoice no.')}</th>
                <th>{t('Status')}</th>
                <th className="num">{t('Total')}</th>
                <th className="num">{t('Paid')}</th>
                <th className="num">{t('Balance')}</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => {
                const days = daysBetween(today, b.dueDate)
                return (
                  <tr key={b.id}>
                    <td>{formatDate(b.dueDate)}</td>
                    <td className={days < 0 ? 'neg' : ''}>
                      {days < 0
                        ? t('{days} late', { days: -days })
                        : days === 0
                          ? t('today')
                          : t('in {days}', { days })}
                    </td>
                    <td>{b.supplierName}</td>
                    <td>{b.invoiceNo}</td>
                    <td>{t(BILL_STATUS_LABELS[b.status])}</td>
                    <Num value={b.total} />
                    <Num value={b.paidAmount} />
                    <Num value={b.balance} />
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={7}>{t('Total')}</td>
                <Num value={sumCents(bills.map((b) => b.balance))} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <Empty text={t('Nothing is unpaid.')} />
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
            <th>{t('Cheque date')}</th>
            <th>{t('Cheque no.')}</th>
            <th>{party}</th>
            <th>{t('Bank')}</th>
            <th>{t('Status')}</th>
            <th>{t('Status date')}</th>
            <th className="num">{t('Amount')}</th>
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
                {t(CHEQUE_STATUS_LABELS[c.status])}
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
            <td colSpan={6}>{t('Total')}</td>
            <Num value={sumCents(list.map((c) => c.amount))} />
          </tr>
        </tfoot>
      </table>
    ) : (
      <Empty text={t('None in this period.')} />
    )
  return (
    <div className="report">
      <ReportHeader shop={shop} title={t('Cheque register')} period={period(from, to)} />
      <Section title={t('Received cheques')}>
        {table(
          cheques.filter((c) => c.direction === 'received'),
          t('Customer')
        )}
      </Section>
      <Section title={t('Issued cheques')}>
        {table(
          cheques.filter((c) => c.direction === 'issued'),
          t('Payee')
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
      <ReportHeader shop={shop} title={t('Profit and loss')} period={period(data.from, data.to)} />
      <Section title={t('Income')}>
        <table style={{ width: '60%' }}>
          <tbody>
            {row(t('Sales (as entered)'), data.sales)}
            {row(t('Less: sales tax collected'), -data.salesTax)}
            {row(t('Net sales'), data.netSales, true)}
          </tbody>
        </table>
      </Section>
      <Section title={t('Costs')}>
        <table style={{ width: '60%' }}>
          <tbody>
            {row(t('Supplier bills received'), data.purchases)}
            {row(t('Less: tax on supplier bills'), -data.purchaseTax)}
            {row(t('Net purchases'), data.netPurchases, true)}
            {data.expensesByCategory.map((c) => (
              <tr key={c.categoryId}>
                <td style={{ paddingLeft: 18 }}>
                  {t('Expenses:')} {c.categoryName}
                </td>
                <Num value={c.total} />
              </tr>
            ))}
            {row(t('Total expenses'), data.expenses, true)}
            {row(t('Total costs'), data.totalCosts, true)}
          </tbody>
        </table>
      </Section>
      <Section title={t('Result')}>
        <SummaryGrid
          items={[
            { label: t('Net sales'), value: data.netSales },
            { label: t('Total costs'), value: data.totalCosts },
            { label: data.netProfit >= 0 ? t('Net profit') : t('Net loss'), value: data.netProfit }
          ]}
        />
        <p className="muted">
          {t(
            'Purchases are counted by invoice date. For the income tax return, check the figures with your accountant.'
          )}
        </p>
      </Section>
    </div>
  )
}
