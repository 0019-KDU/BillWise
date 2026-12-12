import { PlusOutlined } from '@ant-design/icons'
import { Button, Card, DatePicker, Select, Space, Switch, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { api } from '../../api'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { SupplierSelect } from '../../components/SupplierSelect'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { PaymentFormModal } from './PaymentFormModal'
import { PaymentTable } from './PaymentTable'
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@shared/constants'
import { monthRange, currentMonth } from '@shared/dates'
import { t } from '../../i18n'

export function PaymentsPage(): JSX.Element {
  const { isOwner } = useAuth()
  const [range, setRange] = useState(monthRange(currentMonth()))
  const [supplierId, setSupplierId] = useState<number | null>(null)
  const [method, setMethod] = useState<PaymentMethod | undefined>()
  const [includeReversed, setIncludeReversed] = useState(false)
  const [adding, setAdding] = useState(false)

  const { data, loading, reload } = useQuery(
    () =>
      api.payments.list({
        from: range.from,
        to: range.to,
        supplierId: supplierId ?? undefined,
        method,
        includeReversed
      }),
    [range, supplierId, method, includeReversed]
  )
  const total = (data ?? []).filter((p) => !p.isReversed).reduce((s, p) => s + p.amount, 0)

  return (
    <>
      <PageHeader
        title={t('Payments')}
        subtitle={
          <>
            {t('Paid in this period:')} <Money value={total} strong />
          </>
        }
        extra={
          isOwner && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
              {t('Record payment')}
            </Button>
          )
        }
      />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <DatePicker.RangePicker
            format="DD/MM/YYYY"
            allowClear={false}
            value={[dayjs(range.from), dayjs(range.to)]}
            onChange={(r) =>
              r?.[0] &&
              r[1] &&
              setRange({ from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') })
            }
          />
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
            placeholder={t('Any method')}
            style={{ width: 160 }}
            value={method}
            onChange={setMethod}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(PAYMENT_METHOD_LABELS[m]) }))}
          />
          <Space>
            <Switch size="small" checked={includeReversed} onChange={setIncludeReversed} />
            <Typography.Text>{t('Show reversed')}</Typography.Text>
          </Space>
        </Space>
        <PaymentTable payments={data} loading={loading} onChanged={reload} />
      </Card>
      <PaymentFormModal
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false)
          void reload()
        }}
      />
    </>
  )
}
