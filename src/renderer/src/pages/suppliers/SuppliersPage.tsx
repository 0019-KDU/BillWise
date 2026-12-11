import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { App, Button, Card, Input, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../../api'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { SupplierFormModal } from './SupplierFormModal'
import type { Supplier, SupplierWithBalance } from '@shared/types'

export function SuppliersPage(): JSX.Element {
  const { isOwner } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [editing, setEditing] = useState<Supplier | null | undefined>(undefined)
  const { data, loading, reload } = useQuery(
    () => api.suppliers.list({ search: search || undefined, includeInactive }),
    [search, includeInactive]
  )

  const toggleActive = async (s: Supplier): Promise<void> => {
    try {
      await api.suppliers.setActive({ id: s.id, isActive: !s.isActive })
      message.success(s.isActive ? 'Supplier deactivated.' : 'Supplier reactivated.')
      void reload()
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  const totalOutstanding = (data ?? []).reduce((sum, s) => sum + s.outstanding, 0)

  return (
    <>
      <PageHeader
        title="Suppliers"
        subtitle={
          <>
            Total owed to suppliers: <Money value={totalOutstanding} strong />
          </>
        }
        extra={
          isOwner && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>
              Add supplier
            </Button>
          )
        }
      />
      <Card>
        <Space style={{ marginBottom: 16 }} wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search by name"
            style={{ width: 280 }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Space>
            <Switch checked={includeInactive} onChange={setIncludeInactive} />
            <Typography.Text>Show deactivated</Typography.Text>
          </Space>
        </Space>
        <Table<SupplierWithBalance>
          rowKey="id"
          loading={loading}
          dataSource={data}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          onRow={(s) => ({ onDoubleClick: () => navigate(`/suppliers/${s.id}`) })}
          columns={[
            {
              title: 'Name',
              dataIndex: 'name',
              render: (v, s) => (
                <Space>
                  <Typography.Link onClick={() => navigate(`/suppliers/${s.id}`)}>
                    {v}
                  </Typography.Link>
                  {!s.isActive && <Tag>Inactive</Tag>}
                </Space>
              )
            },
            { title: 'Contact', dataIndex: 'contactPerson' },
            { title: 'Phone', dataIndex: 'phone' },
            { title: 'Credit days', dataIndex: 'creditDays', align: 'right' },
            { title: 'Open bills', dataIndex: 'openBills', align: 'right' },
            {
              title: 'Outstanding',
              dataIndex: 'outstanding',
              align: 'right',
              sorter: (a, b) => a.outstanding - b.outstanding,
              render: (v) => <Money value={v} strong />
            },
            {
              title: 'Overdue',
              dataIndex: 'overdue',
              align: 'right',
              render: (v) => (v > 0 ? <Money value={v} danger /> : '')
            },
            ...(isOwner
              ? [
                  {
                    title: '',
                    key: 'actions',
                    width: 190,
                    render: (_: unknown, s: SupplierWithBalance) => (
                      <Space>
                        <Button size="small" onClick={() => setEditing(s)}>
                          Edit
                        </Button>
                        <Popconfirm
                          title={
                            s.isActive ? 'Deactivate this supplier?' : 'Reactivate this supplier?'
                          }
                          description={
                            s.isActive ? 'Their bills and payments stay in history.' : undefined
                          }
                          onConfirm={() => toggleActive(s)}
                        >
                          <Button size="small">{s.isActive ? 'Deactivate' : 'Reactivate'}</Button>
                        </Popconfirm>
                      </Space>
                    )
                  }
                ]
              : [])
          ]}
        />
      </Card>
      <SupplierFormModal
        open={editing !== undefined}
        supplier={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined)
          void reload()
        }}
      />
    </>
  )
}
