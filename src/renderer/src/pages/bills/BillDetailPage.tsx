import { ArrowLeftOutlined, EditOutlined, PaperClipOutlined, StopOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Result,
  Row,
  Space,
  Statistic,
  Typography
} from 'antd'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, errorMessage } from '../../api'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { ReasonModal } from '../../components/ReasonModal'
import { BillStatusTag } from '../../components/tags'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { PaymentFormModal } from '../payments/PaymentFormModal'
import { PaymentTable } from '../payments/PaymentTable'
import { dueText } from '../../components/BillTable'
import { BillFormModal } from './BillFormModal'
import { formatDate } from '@shared/dates'

export function BillDetailPage(): JSX.Element {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { isOwner } = useAuth()
  const { money } = useSettings()
  const { message } = App.useApp()
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  const [voiding, setVoiding] = useState(false)

  const bill = useQuery(() => api.bills.get({ id }), [id])
  const payments = useQuery(() => api.payments.list({ billId: id, includeReversed: true }), [id])
  const reloadAll = (): void => {
    void bill.reload()
    void payments.reload()
  }

  if (bill.error)
    return (
      <Result
        status="404"
        title="Bill not found"
        extra={<Button onClick={() => navigate('/bills')}>Back to bills</Button>}
      />
    )
  const b = bill.data
  const canPay = isOwner && b && !b.isVoid && b.balance > 0

  return (
    <>
      <PageHeader
        title={
          <Space>
            <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} />
            Bill {b?.invoiceNo}
            {b && <BillStatusTag status={b.status} />}
          </Space>
        }
        subtitle={
          b && (
            <Typography.Link onClick={() => navigate(`/suppliers/${b.supplierId}`)}>
              {b.supplierName}
            </Typography.Link>
          )
        }
        extra={
          b && (
            <>
              {b.attachmentPath && (
                <Button
                  icon={<PaperClipOutlined />}
                  onClick={() =>
                    api.bills.openAttachment({ id }).catch((e) => message.error(errorMessage(e)))
                  }
                >
                  Open scan
                </Button>
              )}
              {canPay && (
                <Button type="primary" onClick={() => setPaying(true)}>
                  Record payment
                </Button>
              )}
              {isOwner && !b.isVoid && (
                <>
                  <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                  <Button danger icon={<StopOutlined />} onClick={() => setVoiding(true)}>
                    Void
                  </Button>
                </>
              )}
            </>
          )
        }
      />
      {b?.isVoid && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="This bill is void"
          description={b.voidReason}
        />
      )}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic title="Total" value={money(b?.total)} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic title="Paid" value={money(b?.paidAmount)} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic
              title="Balance left to pay"
              value={money(b?.isVoid ? 0 : b?.balance)}
              valueStyle={{ color: b?.isOverdue ? '#cf1322' : undefined }}
            />
          </Card>
        </Col>
      </Row>
      <Card title="Bill details" loading={bill.loading} style={{ marginBottom: 16 }}>
        {b && (
          <Descriptions column={3}>
            <Descriptions.Item label="Invoice number">{b.invoiceNo}</Descriptions.Item>
            <Descriptions.Item label="Invoice date">{formatDate(b.invoiceDate)}</Descriptions.Item>
            <Descriptions.Item label="Date received">
              {formatDate(b.receivedDate)}
            </Descriptions.Item>
            <Descriptions.Item label="Due date">
              {formatDate(b.dueDate)}&nbsp;
              <Typography.Text type={b.isOverdue ? 'danger' : 'secondary'}>
                {dueText(b)}
              </Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="Amount before tax">
              <Money value={b.subtotal} />
            </Descriptions.Item>
            <Descriptions.Item label="Tax">
              <Money value={b.taxAmount} />
            </Descriptions.Item>
            <Descriptions.Item label="Notes" span={3}>
              {b.notes}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
      <Card title="Payment history">
        <PaymentTable
          payments={payments.data}
          loading={payments.loading}
          hideBill
          onChanged={reloadAll}
        />
      </Card>

      <BillFormModal
        open={editing}
        bill={b}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          reloadAll()
        }}
      />
      <PaymentFormModal
        open={paying}
        billId={id}
        onClose={() => setPaying(false)}
        onSaved={() => {
          setPaying(false)
          reloadAll()
        }}
      />
      <ReasonModal
        open={voiding}
        title="Void this bill"
        okText="Void bill"
        description="A void bill stays in history but no longer counts as owed. Its payments stay recorded. This cannot be undone."
        onCancel={() => setVoiding(false)}
        onConfirm={async (reason) => {
          try {
            await api.bills.void({ id, reason })
            message.success('Bill voided.')
            setVoiding(false)
            reloadAll()
          } catch (err) {
            message.error(errorMessage(err))
          }
        }}
      />
    </>
  )
}
