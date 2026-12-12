import { PlusOutlined } from '@ant-design/icons'
import { App, Button, Card, Form, Input, Modal, Select, Space, Switch, Table, Tag } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { userCreateInput } from '@shared/schemas'
import type { User } from '@shared/types'
import { t } from '../../i18n'

const ROLE_OPTIONS = [
  { value: 'owner', label: 'Owner: everything' },
  { value: 'staff', label: 'Staff: add bills, sales and expenses only' }
]

export function UsersSettings(): JSX.Element {
  const { message } = App.useApp()
  const { user: me } = useAuth()
  const [form] = Form.useForm()
  const [pinForm] = Form.useForm()
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const { data, loading, reload } = useQuery(() => api.users.list(), [])

  // Reset the forms once their modals (and Forms) are mounted.
  useEffect(() => {
    if (!adding) return
    form.resetFields()
    form.setFieldsValue({ role: 'staff' })
  }, [adding, form])
  useEffect(() => {
    if (resetting) pinForm.resetFields()
  }, [resetting, pinForm])

  const update = async (input: {
    id: number
    role?: 'owner' | 'staff'
    isActive?: boolean
    pin?: string
  }): Promise<boolean> => {
    try {
      await api.users.update(input)
      void reload()
      return true
    } catch (err) {
      message.error(errorMessage(err))
      return false
    }
  }

  const create = async (): Promise<void> => {
    const v = await form.validateFields()
    if (!checkWith(userCreateInput, v, form, message)) return
    try {
      await api.users.create(v)
      message.success(t('User added.'))
      setAdding(false)
      void reload()
    } catch (err) {
      showFormError(form, err, message)
    }
  }

  return (
    <Card
      title={t('Users')}
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
          {t('Add user')}
        </Button>
      }
    >
      <Table<User>
        rowKey="id"
        loading={loading}
        dataSource={data}
        pagination={false}
        columns={[
          {
            title: t('Username'),
            dataIndex: 'username',
            render: (v, u) => (
              <Space>
                {v}
                {u.id === me?.id && <Tag>{t('You')}</Tag>}
              </Space>
            )
          },
          {
            title: t('Role'),
            dataIndex: 'role',
            render: (v, u) => (
              <Select
                size="small"
                style={{ width: 300 }}
                value={v}
                options={ROLE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
                onChange={(role) => update({ id: u.id, role })}
              />
            )
          },
          {
            title: t('Active'),
            dataIndex: 'isActive',
            render: (v, u) => (
              <Switch
                size="small"
                checked={v}
                onChange={(isActive) => update({ id: u.id, isActive })}
              />
            )
          },
          {
            title: t('Added'),
            dataIndex: 'createdAt',
            render: (v) => dayjs(v).format('DD/MM/YYYY')
          },
          {
            title: '',
            key: 'pin',
            render: (_, u) => (
              <Button size="small" onClick={() => setResetting(u)}>
                {t('Reset PIN')}
              </Button>
            )
          }
        ]}
      />
      <Modal
        title={t('Add user')}
        open={adding}
        onOk={create}
        onCancel={() => setAdding(false)}
        okText={t('Add user')}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="username" label={t('Username')} rules={[{ required: true }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item
            name="pin"
            label={t('PIN (4 to 8 digits; 6 or more for an owner)')}
            rules={[{ required: true }]}
          >
            <Input.Password inputMode="numeric" maxLength={8} />
          </Form.Item>
          <Form.Item name="role" label={t('Role')} rules={[{ required: true }]}>
            <Select options={ROLE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={t('Reset PIN for {username}', { username: resetting?.username ?? '' })}
        open={Boolean(resetting)}
        okText={t('Set new PIN')}
        onCancel={() => setResetting(null)}
        onOk={async () => {
          const { pin } = await pinForm.validateFields()
          const forOwner = resetting?.role === 'owner'
          if (!(forOwner ? /^\d{6,8}$/ : /^\d{4,8}$/).test(pin)) {
            const msg = forOwner
              ? t('An owner PIN must be 6 to 8 digits')
              : t('PIN must be 4 to 8 digits')
            pinForm.setFields([{ name: 'pin', errors: [msg] }])
            return
          }
          if (resetting && (await update({ id: resetting.id, pin }))) {
            message.success(t('PIN changed.'))
            setResetting(null)
          }
        }}
        destroyOnHidden
      >
        <Form form={pinForm} layout="vertical">
          <Form.Item
            name="pin"
            label={
              resetting?.role === 'owner'
                ? t('New PIN (6 to 8 digits)')
                : t('New PIN (4 to 8 digits)')
            }
            rules={[{ required: true }]}
          >
            <Input.Password inputMode="numeric" maxLength={8} autoFocus />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
