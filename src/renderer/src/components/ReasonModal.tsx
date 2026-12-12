import { Form, Input, Modal, Typography } from 'antd'
import { useState, type ReactNode } from 'react'
import { t } from '../i18n'

interface Props {
  open: boolean
  title: string
  description?: ReactNode
  okText: string
  danger?: boolean
  onCancel: () => void
  onConfirm: (reason: string) => Promise<void>
}

/** Ask for a reason before a void, reversal or other change that history must explain. */
export function ReasonModal({
  open,
  title,
  description,
  okText,
  danger = true,
  onCancel,
  onConfirm
}: Props): JSX.Element {
  const [form] = Form.useForm<{ reason: string }>()
  const [busy, setBusy] = useState(false)
  const submit = async (): Promise<void> => {
    const { reason } = await form.validateFields()
    setBusy(true)
    try {
      await onConfirm(reason.trim())
      form.resetFields()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={title}
      open={open}
      okText={okText}
      okButtonProps={{ danger, loading: busy }}
      onOk={submit}
      onCancel={onCancel}
      destroyOnHidden
    >
      {description && <Typography.Paragraph>{description}</Typography.Paragraph>}
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="reason"
          label={t('Reason')}
          rules={[{ required: true, whitespace: true, message: t('Give a reason') }]}
        >
          <Input.TextArea rows={3} autoFocus maxLength={300} showCount />
        </Form.Item>
      </Form>
    </Modal>
  )
}
