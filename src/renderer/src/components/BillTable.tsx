import { Button, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useNavigate } from 'react-router-dom'
import { Money } from './Money'
import { BillStatusTag } from './tags'
import { formatDate, daysBetween, todayIso } from '@shared/dates'
import type { Bill } from '@shared/types'

interface Props {
  bills: Bill[] | undefined
  loading?: boolean
  hideSupplier?: boolean
  compact?: boolean
  onPay?: (bill: Bill) => void
  extraColumns?: ColumnsType<Bill>
  pageSize?: number | false
}

export function dueText(bill: Bill): string {
  if (bill.isVoid || bill.balance <= 0) return ''
  const days = daysBetween(todayIso(), bill.dueDate)
  if (days === 0) return 'due today'
  return days > 0
    ? `in ${days} day${days === 1 ? '' : 's'}`
    : `${-days} day${days === -1 ? '' : 's'} late`
}

export function BillTable({
  bills,
  loading,
  hideSupplier,
  compact,
  onPay,
  extraColumns,
  pageSize = 20
}: Props): JSX.Element {
  const navigate = useNavigate()
  const columns: ColumnsType<Bill> = [
    {
      title: 'Invoice',
      dataIndex: 'invoiceNo',
      render: (v, b) => (
        <Typography.Link onClick={() => navigate(`/bills/${b.id}`)}>{v}</Typography.Link>
      )
    },
    ...(hideSupplier
      ? []
      : [
          {
            title: 'Supplier',
            dataIndex: 'supplierName',
            render: (v: string, b: Bill) => (
              <Typography.Link onClick={() => navigate(`/suppliers/${b.supplierId}`)}>
                {v}
              </Typography.Link>
            )
          }
        ]),
    ...(compact
      ? []
      : [
          { title: 'Invoice date', dataIndex: 'invoiceDate', render: (v: string) => formatDate(v) }
        ]),
    {
      title: 'Due date',
      dataIndex: 'dueDate',
      sorter: (a, b) => a.dueDate.localeCompare(b.dueDate),
      render: (v: string, b) => (
        <span>
          {formatDate(v)}{' '}
          <Typography.Text type={b.isOverdue ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
            {dueText(b)}
          </Typography.Text>
        </span>
      )
    },
    ...(compact
      ? []
      : [
          {
            title: 'Total',
            dataIndex: 'total',
            align: 'right' as const,
            render: (v: number) => <Money value={v} />
          },
          {
            title: 'Paid',
            dataIndex: 'paidAmount',
            align: 'right' as const,
            render: (v: number) => <Money value={v} />
          }
        ]),
    {
      title: 'Balance',
      dataIndex: 'balance',
      align: 'right',
      render: (v: number, b) => <Money value={b.isVoid ? 0 : v} strong danger={b.isOverdue} />
    },
    { title: 'Status', dataIndex: 'status', render: (s) => <BillStatusTag status={s} /> },
    ...(extraColumns ?? []),
    ...(onPay
      ? [
          {
            title: '',
            key: 'pay',
            width: 80,
            render: (_: unknown, b: Bill) =>
              !b.isVoid && b.balance > 0 ? (
                <Button size="small" type="primary" onClick={() => onPay(b)}>
                  Pay
                </Button>
              ) : null
          }
        ]
      : [])
  ]
  return (
    <Table<Bill>
      rowKey="id"
      size={compact ? 'small' : 'middle'}
      loading={loading}
      dataSource={bills}
      columns={columns}
      pagination={pageSize ? { pageSize, hideOnSinglePage: true, showSizeChanger: false } : false}
      rowClassName={(b) => (b.isVoid ? 'row-void' : b.isOverdue ? 'row-overdue' : '')}
    />
  )
}
