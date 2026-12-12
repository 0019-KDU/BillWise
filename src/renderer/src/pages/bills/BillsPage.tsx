import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Card, DatePicker, Input, Select, Space, Switch, Typography } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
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
import { t } from '../../i18n'

const PAGE_SIZE = 25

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

  const [page, setPage] = useState(1)
  // Back to the first page whenever a filter changes.
  useEffect(() => setPage(1), [supplierId, status, month, due, search, includeVoid])

  const { data, loading, reload } = useQuery(
    () =>
      api.bills.page({
        supplierId: supplierId ?? undefined,
        status,
        month,
        dueFrom: due?.from,
        dueTo: due?.to,
        search: search || undefined,
        includeVoid,
        page,
        pageSize: PAGE_SIZE
      }),
    [supplierId, status, month, due, search, includeVoid, page]
  )
  const totalBalance = data?.totalBalance ?? 0

  return (
    <>
      <PageHeader
        title={t('Bills')}
        subtitle={
          <>
            {data?.total ?? 0} {t('bills · balance left to pay')}{' '}
            <Money value={totalBalance} strong />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
            {t('Add bill')}
          </Button>
        }
      />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <SupplierSelect
            allowClear
            includeInactive
            placeholder={t('All suppliers')}
            style={{ width: 220 }}
            value={supplierId}
            onChange={(v) => setSupplierId(v)}
          />
          <Select
            allowClear
            placeholder={t('Any status')}
            style={{ width: 150 }}
            value={status}
            onChange={setStatus}
            options={BILL_STATUSES.map((s) => ({ value: s, label: t(BILL_STATUS_LABELS[s]) }))}
          />
          <DatePicker
            picker="month"
            placeholder={t('Invoice month')}
            format="MMM YYYY"
            value={month ? dayjs(`${month}-01`) : null}
            onChange={(d) => setMonth(d ? d.format('YYYY-MM') : undefined)}
          />
          <DatePicker.RangePicker
            placeholder={[t('Due from'), t('Due to')]}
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
            placeholder={t('Invoice number')}
            style={{ width: 180 }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Space>
            <Switch size="small" checked={includeVoid} onChange={setIncludeVoid} />
            <Typography.Text>{t('Show void')}</Typography.Text>
          </Space>
        </Space>
        <BillTable
          bills={data?.rows}
          loading={loading}
          serverPaging={{ page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onChange: setPage }}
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
