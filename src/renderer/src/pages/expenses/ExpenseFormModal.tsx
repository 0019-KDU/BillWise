import dayjs from 'dayjs'
import { App, Col, Form, Input, Modal, Row, Select } from 'antd'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { FilePicker, type FileChoice } from '../../components/FilePicker'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput, MoneyInput } from '../../components/inputs'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { todayIso } from '@shared/dates'
import { expenseInput } from '@shared/schemas'
import type { Expense } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  open: boolean
  expense?: Expense | null
  date?: string
  onClose: () => void
  onSaved: (expense: Expense) => void
}

interface Values {
  expenseDate: string
  categoryId: number
  amount: number | null
  method: string
  description?: string
  file?: FileChoice
}

export function ExpenseFormModal({ open, expense, date, onClose, onSaved }: Props): JSX.Element {
  const [form] = Form.useForm<Values>()
  const { message } = App.useApp()
  const { settings } = useSettings()
  const [busy, setBusy] = useState(false)
  const { data: categories } = useQuery(() => api.settings.categories(), [open])
  const methods = settings?.expensePaymentMethods ?? ['Cash']

  useEffect(() => {
    if (!open) return
    form.resetFields()
    if (expense) form.setFieldsValue({ ...expense, description: expense.description ?? undefined })
    else form.setFieldsValue({ expenseDate: date ?? todayIso(), method: methods[0] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense, date, form])

  const submit = async (): Promise<void> => {
    const v = await form.validateFields()
    const payload = {
      id: expense?.id,
      expenseDate: v.expenseDate,
      categoryId: v.categoryId,
      amount: v.amount ?? 0,
      method: v.method,
      description: v.description ?? null,
      receiptToken: v.file?.token ?? null,
      removeReceipt: v.file?.remove ?? false
    }
    if (!checkWith(expenseInput, payload, form, message)) return
    setBusy(true)
    try {
      const saved = await api.expenses.save(payload)
      message.success(expense ? t('Expense updated.') : t('Expense added.'))
      onSaved(saved)
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  // Keep a category that has since been turned off visible when editing an old expense.
  const options = [...(categories ?? [])]
  if (expense && !options.some((c) => c.id === expense.categoryId)) {
    options.push({ id: expense.categoryId, name: expense.categoryName } as never)
  }

  return (
    <Modal
      title={expense ? t('Edit expense') : t('Add expense')}
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Save expense')}
      okButtonProps={{ loading: busy }}
      width={600}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="expenseDate" label={t('Date')} rules={[{ required: true }]}>
              <DateInput disabledDate={(d) => d.isAfter(dayjs(), 'day')} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="categoryId"
              label={t('Category')}
              rules={[{ required: true, message: t('Choose a category') }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                options={options.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="amount"
              label={t('Amount')}
              rules={[{ required: true, message: t('Enter the amount') }]}
            >
              <MoneyInput autoFocus />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="method" label={t('Paid by')} rules={[{ required: true }]}>
              <Select options={methods.map((m) => ({ value: m, label: m }))} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="description" label={t('Description')}>
          <Input.TextArea rows={2} placeholder={t('e.g. CEB bill for November')} />
        </Form.Item>
        <Form.Item name="file" label={t('Receipt (optional)')}>
          <FilePicker existing={expense?.receiptPath} label={t('Attach receipt')} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
