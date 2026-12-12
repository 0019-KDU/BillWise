import {
  CalendarOutlined,
  FileAddOutlined,
  TransactionOutlined,
  WalletOutlined
} from '@ant-design/icons'
import { Button, Card, Col, Empty, List, Row, Statistic, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../api'
import { BillTable } from '../../components/BillTable'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { ExpenseFormModal } from '../expenses/ExpenseFormModal'
import { PaymentFormModal } from '../payments/PaymentFormModal'
import { formatDate } from '@shared/dates'
import type { Cheque } from '@shared/types'
import { monthName, t } from '../../i18n'

function ChequeList({
  cheques,
  empty,
  note
}: {
  cheques: Cheque[]
  empty: string
  note: string
}): JSX.Element {
  if (!cheques.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />
  return (
    <List
      size="small"
      dataSource={cheques}
      renderItem={(c) => (
        <List.Item extra={<Money value={c.amount} strong />}>
          <List.Item.Meta
            title={`${c.partyName} · ${c.chequeNo}`}
            description={`${c.bank} · ${note} ${formatDate(c.chequeDate)}`}
          />
        </List.Item>
      )}
    />
  )
}

export function DashboardPage(): JSX.Element {
  const navigate = useNavigate()
  const { isOwner } = useAuth()
  const { money, settings } = useSettings()
  const [paying, setPaying] = useState<number | null | undefined>(undefined)
  const [addingExpense, setAddingExpense] = useState(false)
  const { data: d, loading, reload } = useQuery(() => api.dashboard.get(), [])

  const chartData = (d?.salesChart ?? []).map((p) => ({
    date: p.date.slice(5).split('-').reverse().join('/'),
    total: p.total / 100
  }))

  return (
    <>
      <PageHeader
        title={settings?.shopName || t('Dashboard')}
        subtitle={d && t('Today is {date}', { date: formatDate(d.today) })}
        extra={
          <>
            <Button icon={<FileAddOutlined />} onClick={() => navigate('/bills?new=1')}>
              {t('Add bill')}
            </Button>
            {isOwner && (
              <Button icon={<TransactionOutlined />} onClick={() => setPaying(null)}>
                {t('Record payment')}
              </Button>
            )}
            <Button icon={<WalletOutlined />} onClick={() => setAddingExpense(true)}>
              {t('Add expense')}
            </Button>
            <Button
              type="primary"
              icon={<CalendarOutlined />}
              onClick={() => navigate('/sales/day')}
            >
              {t('End-of-day entry')}
            </Button>
          </>
        }
      />

      <Row gutter={16}>
        {[
          { title: t("Today's sales"), value: d?.todaySales },
          { title: t("Today's expenses"), value: d?.todayExpenses },
          { title: t('Total unpaid bills'), value: d?.totalUnpaid, link: '/bills/next' },
          {
            title: t('Overdue amount'),
            value: d?.overdueAmount,
            danger: true,
            link: '/bills?status=overdue'
          }
        ].map((s) => (
          <Col span={6} key={s.title}>
            <Card
              className="stat-card"
              loading={loading}
              hoverable={Boolean(s.link)}
              onClick={() => s.link && navigate(s.link)}
            >
              <Statistic
                title={s.title}
                value={money(s.value)}
                valueStyle={{ color: s.danger && (s.value ?? 0) > 0 ? '#cf1322' : undefined }}
              />
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col span={14}>
          <Card
            title={t('Bills due in the next {days} days', { days: d?.reminderDays ?? 7 })}
            extra={
              <Typography.Link onClick={() => navigate('/bills/next')}>
                {t('All unpaid')}
              </Typography.Link>
            }
            style={{ marginBottom: 16 }}
          >
            <BillTable
              bills={d?.dueSoon}
              loading={loading}
              compact
              pageSize={false}
              onPay={isOwner ? (b) => setPaying(b.id) : undefined}
            />
          </Card>
          <Card title={<Typography.Text type="danger">{t('Overdue bills')}</Typography.Text>}>
            <BillTable
              bills={d?.overdue}
              loading={loading}
              compact
              pageSize={8}
              onPay={isOwner ? (b) => setPaying(b.id) : undefined}
            />
          </Card>
        </Col>
        <Col span={10}>
          <Card
            title={d ? t('{month} so far', { month: monthName(d.month.month) }) : t('This month')}
            loading={loading}
            style={{ marginBottom: 16 }}
          >
            <Row gutter={[16, 16]}>
              <Col span={12}>
                <Statistic title={t('Sales')} value={money(d?.month.sales)} />
              </Col>
              <Col span={12}>
                <Statistic title={t('Expenses')} value={money(d?.month.expenses)} />
              </Col>
              <Col span={12}>
                <Statistic title={t('Bills paid')} value={money(d?.month.billsPaid)} />
              </Col>
              <Col span={12}>
                <Statistic
                  title={t('Net profit')}
                  value={money(d?.month.netProfit)}
                  valueStyle={{ color: (d?.month.netProfit ?? 0) < 0 ? '#cf1322' : '#389e0d' }}
                />
              </Col>
            </Row>
          </Card>
          <Card
            title={t('Cheques to watch')}
            loading={loading}
            extra={
              <Typography.Link onClick={() => navigate('/cheques')}>
                {t('All cheques')}
              </Typography.Link>
            }
          >
            <Typography.Text strong>{t('Ready to deposit')}</Typography.Text>
            <ChequeList
              cheques={d?.chequesToDeposit ?? []}
              empty={t('Nothing to deposit')}
              note={t('dated')}
            />
            <Typography.Text strong style={{ display: 'block', marginTop: 12 }}>
              {t('Keep funds ready')}
            </Typography.Text>
            <ChequeList
              cheques={d?.chequesToFund ?? []}
              empty={t('No issued cheques clearing soon')}
              note={t('clears')}
            />
          </Card>
        </Col>
      </Row>

      <Card title={t('Daily sales, last 30 days')} style={{ marginTop: 16 }} loading={loading}>
        <div style={{ width: '100%', height: 260 }}>
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} interval={2} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
              />
              <Tooltip
                formatter={(v: number) => money(Math.round(v * 100))}
                labelFormatter={(l) => `Date ${l}`}
              />
              <Bar dataKey="total" name="Sales" fill="#1f6feb" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <PaymentFormModal
        open={paying !== undefined}
        billId={paying}
        onClose={() => setPaying(undefined)}
        onSaved={() => {
          setPaying(undefined)
          void reload()
        }}
      />
      <ExpenseFormModal
        open={addingExpense}
        onClose={() => setAddingExpense(false)}
        onSaved={() => {
          setAddingExpense(false)
          void reload()
        }}
      />
    </>
  )
}
