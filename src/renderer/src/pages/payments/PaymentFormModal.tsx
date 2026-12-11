import { App, Alert, Button, Col, Descriptions, Form, Input, Modal, Radio, Row, Select } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput, MoneyInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from '@shared/constants'
import { formatDate, todayIso } from '@shared/dates'
import { paymentInput } from '@shared/schemas'
import type { Bill, Payment } from '@shared/types'

interface Props {
  open: boolean
  billId?: number | null
  onClose: () => void
  onSaved: (payment: Payment) => void
}

interface Values {
  billId: number
  paymentDate: string
  amount: number | null
  method: PaymentMethod
  referenceNo?: string
  notes?: string
  chequeNo?: string
  bank?: string
  branch?: string
  chequeDate?: string
}

/** Record a payment against one bill. Paying by cheque also creates the issued cheque. */
export function PaymentFormModal({ open, billId, onClose, onSaved }: Props): JSX.Element {
  const [form] = Form.useForm<Values>()
  const { message } = App.useApp()
  const { money } = useSettings()
  const [busy, setBusy] = useState(false)
  const method = Form.useWatch('method', form)
  const chosenBillId = Form.useWatch('billId', form)

  const { data: unpaid } = useQuery(
    () => (open ? api.bills.list({ unpaidOnly: true }) : Promise.resolve([] as Bill[])),
    [open]
  )
  const bill = useMemo(() => unpaid?.find((b) => b.id === chosenBillId), [unpaid, chosenBillId])

  useEffect(() => {
    if (!open) return
    form.resetFields()
    const today = todayIso()
    form.setFieldsValue({
      paymentDate: today,
      chequeDate: today,
      method: 'cash',
      billId: billId ?? undefined
    })
  }, [open, billId, form])

  useEffect(() => {
    if (bill) form.setFieldValue('amount', bill.balance)
  }, [bill, form])

  const submit = async (): Promise<void> => {
    const v = await form.validateFields()
    const payload = {
      billId: v.billId,
      paymentDate: v.paymentDate,
      amount: v.amount ?? 0,
      method: v.method,
      referenceNo: v.referenceNo ?? null,
      notes: v.notes ?? null,
      cheque:
        v.method === 'cheque'
          ? {
              chequeNo: v.chequeNo ?? '',
              bank: v.bank ?? '',
              branch: v.branch ?? null,
              chequeDate: v.chequeDate ?? ''
            }
          : undefined
    }
    if (!checkWith(paymentInput, payload, form, message)) return
    setBusy(true)
    try {
      const saved = await api.payments.create(payload)
      message.success('Payment recorded.')
      onSaved(saved)
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Record payment"
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText="Save payment"
      okButtonProps={{ loading: busy }}
      width={680}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item
          name="billId"
          label="Bill"
          rules={[{ required: true, message: 'Choose the bill to pay' }]}
        >
          <Select
            showSearch
            disabled={Boolean(billId)}
            optionFilterProp="label"
            placeholder="Choose an unpaid bill"
            options={(unpaid ?? []).map((b) => ({
              value: b.id,
              label: `${b.invoiceNo} · ${b.supplierName} · due ${formatDate(b.dueDate)} · balance ${money(b.balance)}`
            }))}
          />
        </Form.Item>
        {bill && (
          <Descriptions size="small" column={3} style={{ marginBottom: 16 }} bordered>
            <Descriptions.Item label="Total">
              <Money value={bill.total} />
            </Descriptions.Item>
            <Descriptions.Item label="Paid">
              <Money value={bill.paidAmount} />
            </Descriptions.Item>
            <Descriptions.Item label="Balance">
              <Money value={bill.balance} strong />
            </Descriptions.Item>
          </Descriptions>
        )}
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="paymentDate" label="Payment date" rules={[{ required: true }]}>
              <DateInput />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item
              name="amount"
              label="Amount"
              rules={[{ required: true, message: 'Enter the amount' }]}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col span={6} style={{ paddingTop: 30 }}>
            {bill && (
              <Button size="small" onClick={() => form.setFieldValue('amount', bill.balance)}>
                Full balance
              </Button>
            )}
          </Col>
        </Row>
        <Form.Item name="method" label="Method" rules={[{ required: true }]}>
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
          />
        </Form.Item>
        {method === 'cheque' && (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="An issued cheque will be created and tracked in Cheques. If it bounces, this payment is reversed automatically."
            />
            <Row gutter={16}>
              <Col span={8}>
                <Form.Item name="chequeNo" label="Cheque number" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="bank" label="Bank" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="chequeDate" label="Cheque date" rules={[{ required: true }]}>
                  <DateInput />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="branch" label="Branch">
                  <Input />
                </Form.Item>
              </Col>
            </Row>
          </>
        )}
        <Row gutter={16}>
          <Col span={10}>
            <Form.Item name="referenceNo" label="Reference number">
              <Input
                placeholder={method === 'cheque' ? 'Defaults to the cheque number' : undefined}
              />
            </Form.Item>
          </Col>
          <Col span={14}>
            <Form.Item name="notes" label="Notes">
              <Input />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
