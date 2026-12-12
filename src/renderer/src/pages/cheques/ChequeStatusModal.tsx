import dayjs from 'dayjs'
import { Alert, App, Form, Input, Modal } from 'antd'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { CHEQUE_STATUS_LABELS, type ChequeStatus } from '@shared/constants'
import { todayIso } from '@shared/dates'
import { chequeStatusInput } from '@shared/schemas'
import type { Cheque } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  cheque: Cheque | null
  status: ChequeStatus | null
  onClose: () => void
  onSaved: () => void
}

export function ChequeStatusModal({ cheque, status, onClose, onSaved }: Props): JSX.Element {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)
  const open = Boolean(cheque && status)

  useEffect(() => {
    if (open) {
      form.resetFields()
      form.setFieldsValue({ date: todayIso() })
    }
  }, [open, form])

  const submit = async (): Promise<void> => {
    if (!cheque || !status) return
    const v = await form.validateFields()
    const payload = { id: cheque.id, status, date: v.date, reason: v.reason ?? null }
    if (!checkWith(chequeStatusInput, payload, form, message)) return
    setBusy(true)
    try {
      await api.cheques.setStatus(payload)
      message.success(
        t('Cheque marked {status}.', { status: t(CHEQUE_STATUS_LABELS[status]).toLowerCase() })
      )
      onSaved()
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  const reversesPayment =
    cheque?.direction === 'issued' &&
    cheque.paymentId &&
    (status === 'bounced' || status === 'cancelled')

  return (
    <Modal
      title={
        status
          ? t('Mark cheque {chequeNo} as {status}', {
              chequeNo: cheque?.chequeNo ?? '',
              status: t(CHEQUE_STATUS_LABELS[status]).toLowerCase()
            })
          : ''
      }
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Confirm')}
      okButtonProps={{ loading: busy, danger: status === 'bounced' || status === 'cancelled' }}
      destroyOnHidden
    >
      {cheque && (
        <p>
          {cheque.partyName} · {cheque.bank} · <Money value={cheque.amount} strong />
        </p>
      )}
      {reversesPayment && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={t(
            'The payment for invoice {invoiceNo} will be reversed and the bill will be unpaid again.',
            { invoiceNo: cheque?.invoiceNo ?? '' }
          )}
        />
      )}
      <Form form={form} layout="vertical">
        <Form.Item name="date" label={t('Date')} rules={[{ required: true }]}>
          <DateInput disabledDate={(d) => d.isAfter(dayjs(), 'day')} />
        </Form.Item>
        {status === 'bounced' && (
          <Form.Item
            name="reason"
            label={t('Why did it bounce?')}
            rules={[{ required: true, message: t('Give the reason') }]}
          >
            <Input.TextArea rows={2} placeholder={t('e.g. Insufficient funds')} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  )
}
