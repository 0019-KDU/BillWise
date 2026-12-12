import { App, Col, Form, Input, Modal, Radio, Row } from 'antd'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput, MoneyInput } from '../../components/inputs'
import { SupplierSelect } from '../../components/SupplierSelect'
import { todayIso } from '@shared/dates'
import { chequeInput } from '@shared/schemas'
import type { ChequeDirection } from '@shared/constants'
import type { Cheque } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  open: boolean
  cheque?: Cheque | null
  direction: ChequeDirection
  onClose: () => void
  onSaved: (cheque: Cheque) => void
}

export function ChequeFormModal({
  open,
  cheque,
  direction: initialDirection,
  onClose,
  onSaved
}: Props): JSX.Element {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)
  const direction =
    (Form.useWatch('direction', form) as ChequeDirection | undefined) ?? initialDirection

  useEffect(() => {
    if (!open) return
    form.resetFields()
    const today = todayIso()
    form.setFieldsValue(
      cheque ?? { direction: initialDirection, chequeDate: today, receivedDate: today }
    )
  }, [open, cheque, initialDirection, form])

  const submit = async (): Promise<void> => {
    const v = await form.validateFields()
    const payload = {
      id: cheque?.id,
      direction: v.direction,
      partyName: v.partyName,
      supplierId: v.direction === 'issued' ? (v.supplierId ?? null) : null,
      chequeNo: v.chequeNo,
      bank: v.bank,
      branch: v.branch ?? null,
      chequeDate: v.chequeDate,
      amount: v.amount ?? 0,
      receivedDate: v.direction === 'received' ? (v.receivedDate ?? null) : null,
      notes: v.notes ?? null
    }
    if (!checkWith(chequeInput, payload, form, message)) return
    setBusy(true)
    try {
      const saved = await api.cheques.save(payload)
      message.success(cheque ? t('Cheque updated.') : t('Cheque added.'))
      onSaved(saved)
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  const linked = Boolean(cheque?.paymentId)

  return (
    <Modal
      title={cheque ? t('Edit cheque {chequeNo}', { chequeNo: cheque.chequeNo }) : t('Add cheque')}
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Save cheque')}
      okButtonProps={{ loading: busy }}
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item name="direction" label={t('Type')}>
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            disabled={Boolean(cheque)}
            options={[
              { value: 'received', label: t('Received from a customer') },
              { value: 'issued', label: t('Issued to a supplier') }
            ]}
          />
        </Form.Item>
        {direction === 'issued' && (
          <Form.Item name="supplierId" label={t('Supplier (optional)')}>
            <SupplierSelect
              allowClear
              onChange={(_id, s) => {
                if (s) form.setFieldValue('partyName', s.name)
              }}
            />
          </Form.Item>
        )}
        <Form.Item
          name="partyName"
          label={direction === 'received' ? t('Customer name') : t('Payee')}
          rules={[{ required: true, message: t('Enter the name') }]}
        >
          <Input />
        </Form.Item>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="chequeNo" label={t('Cheque number')} rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="bank" label={t('Bank')} rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="branch" label={t('Branch')}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="chequeDate"
              label={t('Cheque date')}
              rules={[{ required: true }]}
              extra={t('Post-dated is fine')}
            >
              <DateInput />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="amount"
              label={t('Amount')}
              rules={[{ required: true }]}
              extra={linked ? t('Linked to a payment') : undefined}
            >
              <MoneyInput disabled={linked} />
            </Form.Item>
          </Col>
          {direction === 'received' && (
            <Col span={8}>
              <Form.Item name="receivedDate" label={t('Date received')}>
                <DateInput />
              </Form.Item>
            </Col>
          )}
        </Row>
        <Form.Item name="notes" label={t('Notes')}>
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
