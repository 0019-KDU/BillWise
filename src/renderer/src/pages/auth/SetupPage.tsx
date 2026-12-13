import { App, Button, Card, Form, Input, Typography } from 'antd'
import { useState } from 'react'
import { api } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { useAuth } from '../../context/AuthContext'
import { setupOwnerInput } from '@shared/schemas'
import { MadeBy } from '../../components/MadeBy'
import { LanguageSwitch, t } from '../../i18n'

/** First launch: name the shop and create the owner account. */
export function SetupPage(): JSX.Element {
  const { refresh } = useAuth()
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)

  const submit = async (values: {
    shopName: string
    username: string
    pin: string
    confirmPin: string
  }): Promise<void> => {
    if (values.pin !== values.confirmPin) {
      form.setFields([{ name: 'confirmPin', errors: [t('The PINs do not match')] }])
      return
    }
    const payload = { shopName: values.shopName, username: values.username, pin: values.pin }
    if (!checkWith(setupOwnerInput, payload, form, message)) return
    setBusy(true)
    try {
      await api.auth.setupOwner(payload)
      message.success(t('BillWise is ready.'))
      await refresh()
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-language">
        <LanguageSwitch />
      </div>
      <Card style={{ width: 440 }}>
        <Typography.Title level={3} style={{ marginTop: 0 }}>
          {t('Welcome to BillWise')}
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          {t('Set up your shop and the owner account. The owner can add staff later in Settings.')}
        </Typography.Paragraph>
        <Form form={form} layout="vertical" onFinish={submit} autoComplete="off">
          <Form.Item
            name="shopName"
            label={t('Shop name')}
            rules={[{ required: true, message: t('Enter the shop name') }]}
          >
            <Input autoFocus />
          </Form.Item>
          <Form.Item
            name="username"
            label={t('Owner username')}
            rules={[{ required: true, message: t('Enter a username') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="pin"
            label={t('Owner PIN (6 to 8 digits)')}
            rules={[{ required: true, message: t('Choose a PIN') }]}
          >
            <Input.Password inputMode="numeric" maxLength={8} />
          </Form.Item>
          <Form.Item
            name="confirmPin"
            label={t('Repeat PIN')}
            rules={[{ required: true, message: t('Repeat the PIN') }]}
          >
            <Input.Password inputMode="numeric" maxLength={8} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>
            {t('Create owner account')}
          </Button>
        </Form>
      </Card>
      <div className="auth-made-by">
        <MadeBy />
      </div>
    </div>
  )
}
