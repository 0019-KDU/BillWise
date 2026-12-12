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
import { t } from '../../i18n'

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
        title={t('Bill not found')}
        extra={<Button onClick={() => navigate('/bills')}>{t('Back to bills')}</Button>}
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
            {t('Bill')} {b?.invoiceNo}
            {b && <BillStatusTag status={b.status} overdue={b.isOverdue} />}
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
                  {t('Open scan')}
                </Button>
              )}
              {canPay && (
                <Button type="primary" onClick={() => setPaying(true)}>
                  {t('Record payment')}
                </Button>
              )}
              {isOwner && !b.isVoid && (
                <>
                  <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                    {t('Edit')}
                  </Button>
                  <Button danger icon={<StopOutlined />} onClick={() => setVoiding(true)}>
                    {t('Void')}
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
          message={t('This bill is void')}
          description={b.voidReason}
        />
      )}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic title={t('Total')} value={money(b?.total)} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic title={t('Paid')} value={money(b?.paidAmount)} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={bill.loading}>
            <Statistic
              title={t('Balance left to pay')}
              value={money(b?.isVoid ? 0 : b?.balance)}
              valueStyle={{ color: b?.isOverdue ? '#cf1322' : undefined }}
            />
          </Card>
        </Col>
      </Row>
      <Card title={t('Bill details')} loading={bill.loading} style={{ marginBottom: 16 }}>
        {b && (
          <Descriptions column={3}>
            <Descriptions.Item label={t('Invoice number')}>{b.invoiceNo}</Descriptions.Item>
            <Descriptions.Item label={t('Invoice date')}>
              {formatDate(b.invoiceDate)}
            </Descriptions.Item>
            <Descriptions.Item label={t('Date received')}>
              {formatDate(b.receivedDate)}
            </Descriptions.Item>
            <Descriptions.Item label={t('Due date')}>
              {formatDate(b.dueDate)}&nbsp;
              <Typography.Text type={b.isOverdue ? 'danger' : 'secondary'}>
                {dueText(b)}
              </Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label={t('Amount before tax')}>
              <Money value={b.subtotal} />
            </Descriptions.Item>
            <Descriptions.Item label={t('Tax')}>
              <Money value={b.taxAmount} />
            </Descriptions.Item>
            <Descriptions.Item label={t('Notes')} span={3}>
              {b.notes}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
      <Card title={t('Payment history')}>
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
        title={t('Void this bill')}
        okText={t('Void bill')}
        description={t(
          'A void bill stays in history but no longer counts as owed. Its payments stay recorded. This cannot be undone.'
        )}
        onCancel={() => setVoiding(false)}
        onConfirm={async (reason) => {
          try {
            await api.bills.void({ id, reason })
            message.success(t('Bill voided.'))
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
