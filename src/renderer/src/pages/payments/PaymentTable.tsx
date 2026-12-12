import { App, Button, Table, Tag, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../../api'
import { Money } from '../../components/Money'
import { ReasonModal } from '../../components/ReasonModal'
import { useAuth } from '../../context/AuthContext'
import { PAYMENT_METHOD_LABELS } from '@shared/constants'
import { formatDate } from '@shared/dates'
import type { Payment } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  payments: Payment[] | undefined
  loading?: boolean
  hideBill?: boolean
  onChanged?: () => void
}

export function PaymentTable({ payments, loading, hideBill, onChanged }: Props): JSX.Element {
  const { isOwner } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [reversing, setReversing] = useState<Payment | null>(null)

  return (
    <>
      <Table<Payment>
        rowKey="id"
        size="middle"
        loading={loading}
        dataSource={payments}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        rowClassName={(p) => (p.isReversed ? 'row-void' : '')}
        columns={[
          { title: t('Date'), dataIndex: 'paymentDate', render: (v) => formatDate(v) },
          ...(hideBill
            ? []
            : [
                { title: t('Supplier'), dataIndex: 'supplierName' },
                {
                  title: t('Invoice'),
                  dataIndex: 'invoiceNo',
                  render: (v: string, p: Payment) => (
                    <Typography.Link onClick={() => navigate(`/bills/${p.billId}`)}>
                      {v}
                    </Typography.Link>
                  )
                }
              ]),
          {
            title: t('Method'),
            dataIndex: 'method',
            render: (m: Payment['method']) => t(PAYMENT_METHOD_LABELS[m])
          },
          {
            title: t('Cheque / ref'),
            key: 'ref',
            render: (_, p) => (p.chequeNo ? `${p.chequeNo} (${p.chequeBank})` : p.referenceNo)
          },
          {
            title: t('Amount'),
            dataIndex: 'amount',
            align: 'right',
            render: (v) => <Money value={v} strong />
          },
          {
            title: '',
            key: 'state',
            render: (_, p) =>
              p.isReversed ? (
                <Tooltip title={p.reverseReason}>
                  <Tag color="red">{t('Reversed')}</Tag>
                </Tooltip>
              ) : isOwner ? (
                <Button size="small" danger onClick={() => setReversing(p)}>
                  {t('Reverse')}
                </Button>
              ) : null
          }
        ]}
      />
      <ReasonModal
        open={Boolean(reversing)}
        title={t('Reverse payment')}
        okText={t('Reverse payment')}
        description={t(
          "The payment stays in history, marked reversed, and the bill's balance goes back up. A pending cheque linked to it is cancelled."
        )}
        onCancel={() => setReversing(null)}
        onConfirm={async (reason) => {
          try {
            await api.payments.reverse({ id: reversing!.id, reason })
            message.success(t('Payment reversed.'))
            setReversing(null)
            onChanged?.()
          } catch (err) {
            message.error(errorMessage(err))
          }
        }}
      />
    </>
  )
}
