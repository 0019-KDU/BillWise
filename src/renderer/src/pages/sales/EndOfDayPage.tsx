import { LockOutlined, PlusOutlined, UnlockOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography
} from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { MoneyInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { ExpenseFormModal } from '../expenses/ExpenseFormModal'
import { SALES_CHANNELS, SALES_CHANNEL_LABELS } from '@shared/constants'
import { formatDate, todayIso } from '@shared/dates'
import { taxFromAmount } from '@shared/money'
import { dailySaleInput } from '@shared/schemas'
import { t } from '../../i18n'

interface Values {
  cash: number | null
  card: number | null
  bankTransfer: number | null
  cheque: number | null
  credit: number | null
  taxAmount: number | null
  billCount: number | null
  notes?: string
}

/** End of day: one total per day, split by how the money came in, next to that day's expenses. */
export function EndOfDayPage(): JSX.Element {
  const { isOwner } = useAuth()
  const { settings } = useSettings()
  const { message } = App.useApp()
  const [params, setParams] = useSearchParams()
  const date = params.get('date') ?? todayIso()
  const [form] = Form.useForm<Values>()
  const [busy, setBusy] = useState(false)
  const [addingExpense, setAddingExpense] = useState(false)
  const day = useQuery(() => api.sales.day({ date }), [date])
  const v = Form.useWatch([], form) as Values | undefined

  const sale = day.data?.sale ?? null
  const locked = Boolean(sale?.isLocked)
  const readOnly = locked && !isOwner
  const total = SALES_CHANNELS.reduce((s, c) => s + ((v?.[c] as number | null) ?? 0), 0)
  const expenseTotal = day.data?.expenseTotal ?? 0
  const rate = day.data?.taxRatePercent ?? null

  useEffect(() => {
    form.resetFields()
    if (sale) form.setFieldsValue({ ...sale, notes: sale.notes ?? undefined })
    else
      form.setFieldsValue({
        cash: 0,
        card: 0,
        bankTransfer: 0,
        cheque: 0,
        credit: 0,
        taxAmount: null
      })
  }, [sale, form])

  const calcTax = (): void => {
    if (rate === null) {
      message.warning(t('No tax rate is set for this date. Add one in Settings.'))
      return
    }
    form.setFieldValue('taxAmount', taxFromAmount(total, rate, settings?.salesTaxInclusive ?? true))
  }

  const save = async (lock: boolean): Promise<void> => {
    const values = await form.validateFields()
    const payload = {
      saleDate: date,
      cash: values.cash ?? 0,
      card: values.card ?? 0,
      bankTransfer: values.bankTransfer ?? 0,
      cheque: values.cheque ?? 0,
      credit: values.credit ?? 0,
      taxAmount: values.taxAmount,
      billCount: values.billCount ?? null,
      notes: values.notes ?? null,
      lock
    }
    if (!checkWith(dailySaleInput, payload, form, message)) return
    setBusy(true)
    try {
      await api.sales.save(payload)
      message.success(lock ? t('Day saved and locked.') : t('Day saved.'))
      void day.reload()
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  const toggleLock = async (): Promise<void> => {
    try {
      if (locked) await api.sales.unlock({ date })
      else await api.sales.lock({ date })
      message.success(locked ? t('Day unlocked.') : t('Day locked.'))
      void day.reload()
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader
        title={t('End of day')}
        subtitle={
          sale
            ? t('This day already has an entry: you are editing it.')
            : t('Enter today’s totals at closing time.')
        }
        extra={
          <DatePicker
            allowClear={false}
            format="dddd, DD MMM YYYY"
            value={dayjs(date)}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            onChange={(d) => d && setParams({ date: d.format('YYYY-MM-DD') })}
            style={{ minWidth: 240 }}
          />
        }
      />
      {locked && (
        <Alert
          type={isOwner ? 'info' : 'warning'}
          showIcon
          icon={<LockOutlined />}
          style={{ marginBottom: 16 }}
          message={
            isOwner
              ? t('This day is locked. Staff cannot change it. You can still edit or unlock it.')
              : t('This day is locked. Ask the owner to unlock it.')
          }
        />
      )}
      <Row gutter={16}>
        <Col span={14}>
          <Card
            title={
              <Space>
                {t('Sales for')} {formatDate(date)}
                {locked && <Tag icon={<LockOutlined />}>{t('Locked')}</Tag>}
              </Space>
            }
            loading={day.loading}
          >
            <Form
              form={form}
              layout="horizontal"
              labelCol={{ span: 8 }}
              wrapperCol={{ span: 14 }}
              disabled={readOnly}
            >
              {SALES_CHANNELS.map((c) => (
                <Form.Item
                  key={c}
                  name={c}
                  label={t('{channel} sales', { channel: t(SALES_CHANNEL_LABELS[c]) })}
                >
                  <MoneyInput />
                </Form.Item>
              ))}
              <Form.Item label={t('Total sales')}>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  <Money value={total} />
                </Typography.Title>
              </Form.Item>
              <Form.Item
                label={t('Sales tax')}
                extra={
                  rate === null
                    ? t('No tax rate set for this date. Leave blank for zero.')
                    : t(
                        settings?.salesTaxInclusive
                          ? 'Rate {rate}% (included in prices). Leave blank to calculate on save.'
                          : 'Rate {rate}% (added on top). Leave blank to calculate on save.',
                        { rate }
                      )
                }
              >
                <Space.Compact style={{ width: '100%' }}>
                  <Form.Item name="taxAmount" noStyle>
                    <MoneyInput placeholder={t('Calculated')} />
                  </Form.Item>
                  <Button onClick={calcTax}>{t('Calculate')}</Button>
                </Space.Compact>
              </Form.Item>
              <Form.Item name="billCount" label={t('Bills issued')}>
                <InputNumber min={0} style={{ width: 160 }} placeholder={t('Optional')} />
              </Form.Item>
              <Form.Item name="notes" label={t('Notes')}>
                <Input.TextArea rows={2} />
              </Form.Item>
            </Form>
            <Flex justify="flex-end" gap={8}>
              {sale && (locked ? isOwner : true) && (
                <Popconfirm
                  title={locked ? t('Unlock this day?') : t('Lock this day?')}
                  description={
                    locked
                      ? t('Staff will be able to change it again.')
                      : t('Staff will not be able to change it.')
                  }
                  onConfirm={toggleLock}
                >
                  <Button icon={locked ? <UnlockOutlined /> : <LockOutlined />}>
                    {locked ? t('Unlock day') : t('Lock day')}
                  </Button>
                </Popconfirm>
              )}
              {!readOnly && (
                <>
                  <Button loading={busy} onClick={() => save(false)}>
                    {t('Save')}
                  </Button>
                  {!locked && (
                    <Button
                      type="primary"
                      loading={busy}
                      icon={<LockOutlined />}
                      onClick={() => save(true)}
                    >
                      {t('Save and lock')}
                    </Button>
                  )}
                </>
              )}
            </Flex>
          </Card>
        </Col>
        <Col span={10}>
          <Card
            title={t('Expenses on this day')}
            loading={day.loading}
            extra={
              !readOnly && (
                <Button size="small" icon={<PlusOutlined />} onClick={() => setAddingExpense(true)}>
                  {t('Add expense')}
                </Button>
              )
            }
          >
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={day.data?.expenses}
              locale={{ emptyText: t('No expenses on this day') }}
              columns={[
                { title: t('Category'), dataIndex: 'categoryName' },
                { title: t('Description'), dataIndex: 'description', ellipsis: true },
                {
                  title: t('Amount'),
                  dataIndex: 'amount',
                  align: 'right',
                  render: (x) => <Money value={x} noCurrency />
                }
              ]}
            />
          </Card>
          <Card title={t('Day summary')} style={{ marginTop: 16 }}>
            <Statistic
              title={t('Total sales')}
              value={0}
              formatter={() => <Money value={total} />}
            />
            <Statistic
              title={t('Total expenses')}
              value={0}
              formatter={() => <Money value={-expenseTotal} />}
            />
            <Divider style={{ margin: '12px 0' }} />
            <Statistic
              title={t('Net for the day')}
              value={0}
              formatter={() => (
                <Typography.Title
                  level={3}
                  style={{ margin: 0 }}
                  type={total - expenseTotal < 0 ? 'danger' : 'success'}
                >
                  <Money value={total - expenseTotal} />
                </Typography.Title>
              )}
            />
          </Card>
        </Col>
      </Row>
      <ExpenseFormModal
        open={addingExpense}
        date={date}
        onClose={() => setAddingExpense(false)}
        onSaved={() => {
          setAddingExpense(false)
          void day.reload()
        }}
      />
    </>
  )
}
