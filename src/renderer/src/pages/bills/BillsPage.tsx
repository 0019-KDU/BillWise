import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Card, DatePicker, Input, Select, Space, Switch, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { BillTable } from '../../components/BillTable'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { SupplierSelect } from '../../components/SupplierSelect'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { PaymentFormModal } from '../payments/PaymentFormModal'
import { BillFormModal } from './BillFormModal'
import { BILL_STATUSES, BILL_STATUS_LABELS, type BillStatus } from '@shared/constants'

export function BillsPage(): JSX.Element {
  const { isOwner } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [supplierId, setSupplierId] = useState<number | null>(null)
  const [status, setStatus] = useState<BillStatus | undefined>(
    (params.get('status') as BillStatus) ?? undefined
  )
  const [month, setMonth] = useState<string | undefined>()
  const [due, setDue] = useState<{ from: string; to: string } | null>(null)
  const [search, setSearch] = useState('')
  const [includeVoid, setIncludeVoid] = useState(false)
  const [adding, setAdding] = useState(params.get('new') === '1')
  const [paying, setPaying] = useState<number | null>(null)

  const { data, loading, reload } = useQuery(
    () =>
      api.bills.list({
        supplierId: supplierId ?? undefined,
        status,
        month,
        dueFrom: due?.from,
        dueTo: due?.to,
        search: search || undefined,
        includeVoid
      }),
    [supplierId, status, month, due, search, includeVoid]
  )
  const totalBalance = (data ?? []).filter((b) => !b.isVoid).reduce((s, b) => s + b.balance, 0)

  return (
    <>
      <PageHeader
        title="Bills"
        subtitle={
          <>
            {data?.length ?? 0} bills · balance left to pay <Money value={totalBalance} strong />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
            Add bill
          </Button>
        }
      />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <SupplierSelect
            allowClear
            includeInactive
            placeholder="All suppliers"
            style={{ width: 220 }}
            value={supplierId}
            onChange={(v) => setSupplierId(v)}
          />
          <Select
            allowClear
            placeholder="Any status"
            style={{ width: 150 }}
            value={status}
            onChange={setStatus}
            options={BILL_STATUSES.map((s) => ({ value: s, label: BILL_STATUS_LABELS[s] }))}
          />
          <DatePicker
            picker="month"
            placeholder="Invoice month"
            format="MMM YYYY"
            value={month ? dayjs(`${month}-01`) : null}
            onChange={(d) => setMonth(d ? d.format('YYYY-MM') : undefined)}
          />
          <DatePicker.RangePicker
            placeholder={['Due from', 'Due to']}
            format="DD/MM/YYYY"
            value={due ? [dayjs(due.from), dayjs(due.to)] : null}
            onChange={(r) =>
              setDue(
                r && r[0] && r[1]
                  ? { from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') }
                  : null
              )
            }
          />
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Invoice number"
            style={{ width: 180 }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Space>
            <Switch size="small" checked={includeVoid} onChange={setIncludeVoid} />
            <Typography.Text>Show void</Typography.Text>
          </Space>
        </Space>
        <BillTable
          bills={data}
          loading={loading}
          onPay={isOwner ? (b) => setPaying(b.id) : undefined}
        />
      </Card>
      <BillFormModal
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(bill) => {
          setAdding(false)
          navigate(`/bills/${bill.id}`)
        }}
      />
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
