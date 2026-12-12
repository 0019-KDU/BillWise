import { App, Form, Input, Modal } from 'antd'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { changePinInput } from '@shared/schemas'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../i18n'

export function ChangePinModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): JSX.Element {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const { isOwner } = useAuth()

  const submit = async (): Promise<void> => {
    const values = await form.validateFields()
    if (values.newPin !== values.confirmPin) {
      form.setFields([{ name: 'confirmPin', errors: [t('The PINs do not match')] }])
      return
    }
    const payload = { currentPin: values.currentPin, newPin: values.newPin }
    if (!checkWith(changePinInput, payload, form, message)) return
    try {
      await api.auth.changePin(payload)
      message.success(t('Your PIN has been changed.'))
      form.resetFields()
      onClose()
    } catch (err) {
      showFormError(form, err, message)
    }
  }

  return (
    <Modal
      title={t('Change my PIN')}
      open={open}
      onOk={submit}
      onCancel={onClose}
      okText={t('Change PIN')}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="currentPin" label={t('Current PIN')} rules={[{ required: true }]}>
          <Input.Password inputMode="numeric" maxLength={8} />
        </Form.Item>
        <Form.Item
          name="newPin"
          label={isOwner ? t('New PIN (6 to 8 digits)') : t('New PIN (4 to 8 digits)')}
          rules={[{ required: true }]}
        >
          <Input.Password inputMode="numeric" maxLength={8} />
        </Form.Item>
        <Form.Item name="confirmPin" label={t('Repeat new PIN')} rules={[{ required: true }]}>
          <Input.Password inputMode="numeric" maxLength={8} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
