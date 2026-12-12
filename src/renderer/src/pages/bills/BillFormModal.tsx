import { App, Button, Col, Form, Input, Modal, Row, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { FilePicker, type FileChoice } from '../../components/FilePicker'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput, MoneyInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { SupplierSelect } from '../../components/SupplierSelect'
import { useSettings } from '../../context/SettingsContext'
import { addDays, todayIso } from '@shared/dates'
import { billInput } from '@shared/schemas'
import type { Bill, Supplier } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  open: boolean
  bill?: Bill | null
  supplierId?: number
  onClose: () => void
  onSaved: (bill: Bill) => void
}

interface Values {
  supplierId: number
  invoiceNo: string
  invoiceDate: string
  receivedDate: string
  dueDate: string
  subtotal: number | null
  taxAmount: number | null
  notes?: string
  file?: FileChoice
}

export function BillFormModal({ open, bill, supplierId, onClose, onSaved }: Props): JSX.Element {
  const [form] = Form.useForm<Values>()
  const { money } = useSettings()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)
  const [creditDays, setCreditDays] = useState<number | null>(null)
  const [dueTouched, setDueTouched] = useState(false)
  const subtotal = Form.useWatch('subtotal', form) ?? 0
  const taxAmount = Form.useWatch('taxAmount', form) ?? 0

  useEffect(() => {
    if (!open) return
    form.resetFields()
    setDueTouched(Boolean(bill))
    if (bill) {
      form.setFieldsValue({ ...bill, notes: bill.notes ?? undefined })
    } else {
      const today = todayIso()
      form.setFieldsValue({
        invoiceDate: today,
        receivedDate: today,
        dueDate: today,
        taxAmount: 0,
        supplierId
      })
      if (supplierId) {
        void api.suppliers.get({ id: supplierId }).then((s) => {
          setCreditDays(s.creditDays)
          form.setFieldValue('dueDate', addDays(today, s.creditDays))
        })
      }
    }
  }, [open, bill, supplierId, form])

  /** Due date = invoice date + the supplier's credit days, until the user changes it. */
  const suggestDue = (invoiceDate: string | undefined, days: number | null): void => {
    if (!dueTouched && invoiceDate && days !== null)
      form.setFieldValue('dueDate', addDays(invoiceDate, days))
  }

  const calcTax = async (): Promise<void> => {
    const date = form.getFieldValue('invoiceDate') as string | undefined
    if (!date) return
    const rate = await api.settings.rateOn({ date })
    if (!rate) {
      message.warning(t('No tax rate is set for this date. Add one in Settings.'))
      return
    }
    form.setFieldValue('taxAmount', Math.round(((subtotal ?? 0) * rate.ratePercent) / 100))
    message.info(t('{name} {rate}% applied.', { name: rate.name, rate: rate.ratePercent }))
  }

  const submit = async (): Promise<void> => {
    const v = await form.validateFields()
    const payload = {
      id: bill?.id,
      supplierId: v.supplierId,
      invoiceNo: v.invoiceNo,
      invoiceDate: v.invoiceDate,
      receivedDate: v.receivedDate,
      dueDate: v.dueDate,
      subtotal: v.subtotal ?? 0,
      taxAmount: v.taxAmount ?? 0,
      total: (v.subtotal ?? 0) + (v.taxAmount ?? 0),
      notes: v.notes ?? null,
      attachmentToken: v.file?.token ?? null,
      removeAttachment: v.file?.remove ?? false
    }
    if (!checkWith(billInput, payload, form, message)) return
    setBusy(true)
    try {
      const saved = await api.bills.save(payload)
      message.success(bill ? t('Bill updated.') : t('Bill added.'))
      onSaved(saved)
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={bill ? t('Edit bill {invoiceNo}', { invoiceNo: bill.invoiceNo }) : t('Add bill')}
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Save bill')}
      okButtonProps={{ loading: busy }}
      width={720}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Row gutter={16}>
          <Col span={14}>
            <Form.Item
              name="supplierId"
              label={t('Supplier')}
              rules={[{ required: true, message: t('Choose a supplier') }]}
            >
              <SupplierSelect
                onChange={(_id, s?: Supplier) => {
                  setCreditDays(s?.creditDays ?? null)
                  suggestDue(form.getFieldValue('invoiceDate'), s?.creditDays ?? null)
                }}
              />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item
              name="invoiceNo"
              label={t('Invoice number')}
              rules={[{ required: true, message: t('Enter the invoice number') }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="invoiceDate" label={t('Invoice date')} rules={[{ required: true }]}>
              <DateInput onChange={(d) => d && suggestDue(d, creditDays)} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="receivedDate" label={t('Date received')} rules={[{ required: true }]}>
              <DateInput />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="dueDate"
              label={t('Due date')}
              rules={[{ required: true }]}
              extra={
                creditDays !== null && !dueTouched
                  ? t('Invoice date + {days} credit days', { days: creditDays })
                  : undefined
              }
            >
              <DateInput onChange={() => setDueTouched(true)} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="subtotal"
              label={t('Amount before tax')}
              rules={[{ required: true, message: t('Enter the amount') }]}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="taxAmount"
              label={
                <Space>
                  {t('Tax amount')}
                  <Button size="small" type="link" style={{ padding: 0 }} onClick={calcTax}>
                    {t('calculate')}
                  </Button>
                </Space>
              }
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item label={t('Total')}>
              <div style={{ paddingTop: 5 }}>
                <Money value={(subtotal ?? 0) + (taxAmount ?? 0)} strong />
              </div>
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="notes" label={t('Notes')}>
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="file" label={t('Scan of the bill (optional)')}>
          <FilePicker existing={bill?.attachmentPath} />
        </Form.Item>
        {bill && bill.paidAmount > 0 && (
          <Typography.Text type="secondary">
            {t('Already paid: {amount}. The total cannot go below this.', {
              amount: money(bill.paidAmount)
            })}
          </Typography.Text>
        )}
      </Form>
    </Modal>
  )
}
