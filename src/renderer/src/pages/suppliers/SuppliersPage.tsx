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
import { t } from '../../i18n'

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
      message.success(s.isActive ? t('Supplier deactivated.') : t('Supplier reactivated.'))
      void reload()
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  const totalOutstanding = (data ?? []).reduce((sum, s) => sum + s.outstanding, 0)

  return (
    <>
      <PageHeader
        title={t('Suppliers')}
        subtitle={
          <>
            {t('Total owed to suppliers:')} <Money value={totalOutstanding} strong />
          </>
        }
        extra={
          isOwner && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>
              {t('Add supplier')}
            </Button>
          )
        }
      />
      <Card>
        <Space style={{ marginBottom: 16 }} wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder={t('Search by name')}
            style={{ width: 280 }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Space>
            <Switch checked={includeInactive} onChange={setIncludeInactive} />
            <Typography.Text>{t('Show deactivated')}</Typography.Text>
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
              title: t('Name'),
              dataIndex: 'name',
              // Keeps names readable when longer (Sinhala) labels widen the other columns.
              width: 220,
              render: (v, s) => (
                <Space>
                  <Typography.Link onClick={() => navigate(`/suppliers/${s.id}`)}>
                    {v}
                  </Typography.Link>
                  {!s.isActive && <Tag>{t('Inactive')}</Tag>}
                </Space>
              )
            },
            { title: t('Contact'), dataIndex: 'contactPerson' },
            { title: t('Phone'), dataIndex: 'phone' },
            { title: t('Credit days'), dataIndex: 'creditDays', align: 'right' },
            { title: t('Open bills'), dataIndex: 'openBills', align: 'right' },
            {
              title: t('Outstanding'),
              dataIndex: 'outstanding',
              align: 'right',
              sorter: (a, b) => a.outstanding - b.outstanding,
              render: (v) => <Money value={v} strong />
            },
            {
              title: t('Overdue'),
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
                      <Space wrap size={[8, 4]}>
                        <Button size="small" onClick={() => setEditing(s)}>
                          {t('Edit')}
                        </Button>
                        <Popconfirm
                          title={
                            s.isActive
                              ? t('Deactivate this supplier?')
                              : t('Reactivate this supplier?')
                          }
                          description={
                            s.isActive ? t('Their bills and payments stay in history.') : undefined
                          }
                          onConfirm={() => toggleActive(s)}
                        >
                          <Button size="small">
                            {s.isActive ? t('Deactivate') : t('Reactivate')}
                          </Button>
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
