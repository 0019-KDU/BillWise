import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { App, Button, Card, Form, Input, Typography } from 'antd'
import { useState } from 'react'
import { api, errorMessage } from '../../api'
import { useAuth } from '../../context/AuthContext'
import { MadeBy } from '../../components/MadeBy'
import { LanguageSwitch, t } from '../../i18n'

export function LoginPage(): JSX.Element {
  const { status, setUser } = useAuth()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)

  const submit = async (values: { username: string; pin: string }): Promise<void> => {
    setBusy(true)
    try {
      setUser(await api.auth.login(values))
    } catch (err) {
      message.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-language">
        <LanguageSwitch />
      </div>
      <Card style={{ width: 380 }}>
        <Typography.Title level={3} style={{ marginTop: 0, marginBottom: 4 }}>
          {t('BillWise')}
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          {status?.shopName || t('Sign in to continue')}
        </Typography.Paragraph>
        <Form layout="vertical" onFinish={submit} autoComplete="off">
          <Form.Item
            name="username"
            label={t('Username')}
            rules={[{ required: true, message: t('Enter your username') }]}
          >
            <Input prefix={<UserOutlined />} autoFocus />
          </Form.Item>
          <Form.Item
            name="pin"
            label={t('PIN')}
            rules={[{ required: true, message: t('Enter your PIN') }]}
          >
            <Input.Password prefix={<LockOutlined />} inputMode="numeric" maxLength={8} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>
            {t('Sign in')}
          </Button>
        </Form>
      </Card>
      <div className="auth-made-by">
        <MadeBy />
      </div>
    </div>
  )
}
