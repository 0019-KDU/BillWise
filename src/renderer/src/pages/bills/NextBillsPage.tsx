import { Button, Card, Table, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../api'
import { dueText } from '../../components/BillTable'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { BillStatusTag } from '../../components/tags'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { PaymentFormModal } from '../payments/PaymentFormModal'
import { formatDate } from '@shared/dates'
import type { BillToPay } from '@shared/api'
import { t } from '../../i18n'

/** Unpaid bills by due date with a running total, so the owner can plan cash. */
export function NextBillsPage(): JSX.Element {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const [paying, setPaying] = useState<number | null>(null)
  const { data, loading, reload } = useQuery(() => api.bills.nextToPay(), [])
  const total = data?.length ? data[data.length - 1].runningTotal : 0

  return (
    <>
      <PageHeader
        title={t('Next bills to pay')}
        subtitle={
          <>
            {data?.length ?? 0} {t('unpaid bills · total')} <Money value={total} strong />
          </>
        }
      />
      <Card>
        <Table<BillToPay>
          rowKey="id"
          loading={loading}
          dataSource={data}
          pagination={false}
          rowClassName={(b) => (b.isOverdue ? 'row-overdue' : '')}
          columns={[
            {
              title: t('Due date'),
              dataIndex: 'dueDate',
              render: (v, b) => (
                <span>
                  {formatDate(v)}{' '}
                  <Typography.Text
                    type={b.isOverdue ? 'danger' : 'secondary'}
                    style={{ fontSize: 12 }}
                  >
                    {dueText(b)}
                  </Typography.Text>
                </span>
              )
            },
            { title: t('Supplier'), dataIndex: 'supplierName' },
            {
              title: t('Invoice'),
              dataIndex: 'invoiceNo',
              render: (v, b) => (
                <Typography.Link onClick={() => navigate(`/bills/${b.id}`)}>{v}</Typography.Link>
              )
            },
            {
              title: t('Status'),
              dataIndex: 'status',
              render: (s, b) => <BillStatusTag status={s} overdue={b.isOverdue} />
            },
            {
              title: t('Balance'),
              dataIndex: 'balance',
              align: 'right',
              render: (v) => <Money value={v} />
            },
            {
              title: t('Running total'),
              dataIndex: 'runningTotal',
              align: 'right',
              render: (v) => <Money value={v} strong />
            },
            ...(isOwner
              ? [
                  {
                    title: '',
                    key: 'pay',
                    width: 80,
                    render: (_: unknown, b: BillToPay) => (
                      <Button size="small" type="primary" onClick={() => setPaying(b.id)}>
                        {t('Pay')}
                      </Button>
                    )
                  }
                ]
              : [])
          ]}
        />
      </Card>
      <PaymentFormModal
        open={paying !== null}
        billId={paying}
        onClose={() => setPaying(null)}
        onSaved={() => {
          setPaying(null)
          void reload()
        }}
      />
    </>
  )
}
