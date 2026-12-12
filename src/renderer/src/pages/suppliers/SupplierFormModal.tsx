import { App, Col, Form, Input, InputNumber, Modal, Row } from 'antd'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { supplierInput } from '@shared/schemas'
import type { Supplier } from '@shared/types'
import { t } from '../../i18n'

interface Props {
  open: boolean
  supplier?: Supplier | null
  onClose: () => void
  onSaved: (supplier: Supplier) => void
}

export function SupplierFormModal({ open, supplier, onClose, onSaved }: Props): JSX.Element {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      form.resetFields()
      form.setFieldsValue(supplier ?? { creditDays: 30 })
    }
  }, [open, supplier, form])

  const submit = async (): Promise<void> => {
    const values = await form.validateFields()
    const payload = { ...values, id: supplier?.id }
    if (!checkWith(supplierInput, payload, form, message)) return
    setBusy(true)
    try {
      const saved = await api.suppliers.save(payload)
      message.success(supplier ? t('Supplier updated.') : t('Supplier added.'))
      onSaved(saved)
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={supplier ? t('Edit {name}', { name: supplier.name }) : t('Add supplier')}
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Save')}
      okButtonProps={{ loading: busy }}
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item
          name="name"
          label={t('Supplier name')}
          rules={[{ required: true, message: t('Enter the supplier name') }]}
        >
          <Input autoFocus />
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="contactPerson" label={t('Contact person')}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="phone" label={t('Phone')}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="email" label={t('Email')}>
              <Input type="email" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="taxRegNo" label={t('Tax registration number')}>
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="address" label={t('Address')}>
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item
          name="creditDays"
          label={t('Default credit days')}
          tooltip={t('Due date = invoice date + these days. You can still change it on each bill.')}
          rules={[{ required: true, message: t('Enter credit days') }]}
        >
          <InputNumber min={0} max={365} style={{ width: 160 }} suffix={t('days')} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
