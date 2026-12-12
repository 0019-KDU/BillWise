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
      message.success('User added.')
      setAdding(false)
      void reload()
    } catch (err) {
      showFormError(form, err, message)
    }
  }

  return (
    <Card
      title="Users"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
          Add user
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
            title: 'Username',
            dataIndex: 'username',
            render: (v, u) => (
              <Space>
                {v}
                {u.id === me?.id && <Tag>You</Tag>}
              </Space>
            )
          },
          {
            title: 'Role',
            dataIndex: 'role',
            render: (v, u) => (
              <Select
                size="small"
                style={{ width: 300 }}
                value={v}
                options={ROLE_OPTIONS}
                onChange={(role) => update({ id: u.id, role })}
              />
            )
          },
          {
            title: 'Active',
            dataIndex: 'isActive',
            render: (v, u) => (
              <Switch
                size="small"
                checked={v}
                onChange={(isActive) => update({ id: u.id, isActive })}
              />
            )
          },
          { title: 'Added', dataIndex: 'createdAt', render: (v) => dayjs(v).format('DD/MM/YYYY') },
          {
            title: '',
            key: 'pin',
            render: (_, u) => (
              <Button size="small" onClick={() => setResetting(u)}>
                Reset PIN
              </Button>
            )
          }
        ]}
      />
      <Modal
        title="Add user"
        open={adding}
        onOk={create}
        onCancel={() => setAdding(false)}
        okText="Add user"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="username" label="Username" rules={[{ required: true }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="pin" label="PIN (4 to 8 digits)" rules={[{ required: true }]}>
            <Input.Password inputMode="numeric" maxLength={8} />
          </Form.Item>
          <Form.Item name="role" label="Role" rules={[{ required: true }]}>
            <Select options={ROLE_OPTIONS} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`Reset PIN for ${resetting?.username ?? ''}`}
        open={Boolean(resetting)}
        okText="Set new PIN"
        onCancel={() => setResetting(null)}
        onOk={async () => {
          const { pin } = await pinForm.validateFields()
          if (!/^\d{4,8}$/.test(pin)) {
            pinForm.setFields([{ name: 'pin', errors: ['PIN must be 4 to 8 digits'] }])
            return
          }
          if (resetting && (await update({ id: resetting.id, pin }))) {
            message.success('PIN changed.')
            setResetting(null)
          }
        }}
        destroyOnHidden
      >
        <Form form={pinForm} layout="vertical">
          <Form.Item name="pin" label="New PIN" rules={[{ required: true }]}>
            <Input.Password inputMode="numeric" maxLength={8} autoFocus />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
