import { ArrowLeftOutlined, EditOutlined, FileTextOutlined, PlusOutlined } from '@ant-design/icons'
import {
  Button,
  Card,
  Col,
  Descriptions,
  Result,
  Row,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag
} from 'antd'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../../api'
import { BillTable } from '../../components/BillTable'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { ChequeStatusTag } from '../../components/tags'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { BillFormModal } from '../bills/BillFormModal'
import { PaymentFormModal } from '../payments/PaymentFormModal'
import { PaymentTable } from '../payments/PaymentTable'
import { SupplierFormModal } from './SupplierFormModal'
import { formatDate } from '@shared/dates'
import type { Cheque } from '@shared/types'

export function SupplierDetailPage(): JSX.Element {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { isOwner } = useAuth()
  const { money } = useSettings()
  const [editing, setEditing] = useState(false)
  const [addingBill, setAddingBill] = useState(false)
  const [paying, setPaying] = useState<number | null>(null)

  const supplier = useQuery(() => api.suppliers.get({ id }), [id])
  const bills = useQuery(() => api.bills.list({ supplierId: id, includeVoid: true }), [id])
  const payments = useQuery(
    () => api.payments.list({ supplierId: id, includeReversed: true }),
    [id]
  )
  const cheques = useQuery(() => api.cheques.list({ supplierId: id }), [id])
  const reloadAll = (): void => {
    void supplier.reload()
    void bills.reload()
    void payments.reload()
    void cheques.reload()
  }

  if (supplier.error) return <Result status="404" title="Supplier not found" />
  const s = supplier.data

  return (
    <>
      <PageHeader
        title={
          <Space>
            <Button
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/suppliers')}
            />
            {s?.name}
            {s && !s.isActive && <Tag>Inactive</Tag>}
          </Space>
        }
        extra={
          <>
            {isOwner && (
              <Button
                icon={<FileTextOutlined />}
                onClick={() => navigate(`/reports?tab=statement&supplierId=${id}`)}
              >
                Statement
              </Button>
            )}
            {isOwner && (
              <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setAddingBill(true)}
              disabled={!s?.isActive}
            >
              Add bill
            </Button>
          </>
        }
      />
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card loading={supplier.loading}>
            <Statistic title="Total owed" value={money(s?.outstanding)} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={supplier.loading}>
            <Statistic
              title="Overdue"
              value={money(s?.overdue)}
              valueStyle={{ color: s?.overdue ? '#cf1322' : undefined }}
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={supplier.loading}>
            <Statistic title="Open bills" value={s?.openBills ?? 0} />
          </Card>
        </Col>
      </Row>
      <Card style={{ marginBottom: 16 }} loading={supplier.loading}>
        {s && (
          <Descriptions column={3} size="small">
            <Descriptions.Item label="Contact">{s.contactPerson}</Descriptions.Item>
            <Descriptions.Item label="Phone">{s.phone}</Descriptions.Item>
            <Descriptions.Item label="Email">{s.email}</Descriptions.Item>
            <Descriptions.Item label="Tax reg. no.">{s.taxRegNo}</Descriptions.Item>
            <Descriptions.Item label="Credit days">{s.creditDays}</Descriptions.Item>
            <Descriptions.Item label="Address">{s.address}</Descriptions.Item>
          </Descriptions>
        )}
      </Card>
      <Card>
        <Tabs
          items={[
            {
              key: 'bills',
              label: `Bills (${bills.data?.length ?? 0})`,
              children: (
                <BillTable
                  bills={bills.data}
                  loading={bills.loading}
                  hideSupplier
                  onPay={isOwner ? (b) => setPaying(b.id) : undefined}
                />
              )
            },
            {
              key: 'payments',
              label: `Payments (${payments.data?.length ?? 0})`,
              children: (
                <PaymentTable
                  payments={payments.data}
                  loading={payments.loading}
                  onChanged={reloadAll}
                />
              )
            },
            {
              key: 'cheques',
              label: `Cheques (${cheques.data?.length ?? 0})`,
              children: (
                <Table<Cheque>
                  rowKey="id"
                  loading={cheques.loading}
                  dataSource={cheques.data}
                  pagination={{ pageSize: 25, hideOnSinglePage: true }}
                  columns={[
                    { title: 'Cheque no.', dataIndex: 'chequeNo' },
                    { title: 'Bank', dataIndex: 'bank' },
                    { title: 'Cheque date', dataIndex: 'chequeDate', render: (v) => formatDate(v) },
                    { title: 'Invoice', dataIndex: 'invoiceNo' },
                    {
                      title: 'Amount',
                      dataIndex: 'amount',
                      align: 'right',
                      render: (v) => <Money value={v} />
                    },
                    {
                      title: 'Status',
                      dataIndex: 'status',
                      render: (v) => <ChequeStatusTag status={v} />
                    }
                  ]}
                />
              )
            }
          ]}
        />
      </Card>
      <SupplierFormModal
        open={editing}
        supplier={s}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          reloadAll()
        }}
      />
      <BillFormModal
        open={addingBill}
        supplierId={id}
        onClose={() => setAddingBill(false)}
        onSaved={() => {
          setAddingBill(false)
          reloadAll()
        }}
      />
      <PaymentFormModal
        open={paying !== null}
        billId={paying}
        onClose={() => setPaying(null)}
        onSaved={() => {
          setPaying(null)
          reloadAll()
        }}
      />
    </>
  )
}
