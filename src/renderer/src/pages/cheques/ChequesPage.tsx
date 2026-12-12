import { PlusOutlined } from '@ant-design/icons'
import {
  Button,
  Card,
  DatePicker,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tooltip,
  Typography
} from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../api'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { ChequeStatusTag } from '../../components/tags'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { ChequeFormModal } from './ChequeFormModal'
import { ChequeStatusModal } from './ChequeStatusModal'
import {
  CHEQUE_STATUSES,
  CHEQUE_STATUS_LABELS,
  CHEQUE_TRANSITIONS,
  type ChequeDirection,
  type ChequeStatus
} from '@shared/constants'
import { formatDate, todayIso } from '@shared/dates'
import type { Cheque } from '@shared/types'
import { t } from '../../i18n'

const ACTION_LABEL: Record<ChequeStatus, string> = {
  pending: 'Pending',
  deposited: 'Deposited',
  cleared: 'Cleared',
  bounced: 'Bounced',
  cancelled: 'Cancel'
}

export function ChequesPage(): JSX.Element {
  const { isOwner } = useAuth()
  const { money } = useSettings()
  const navigate = useNavigate()
  const [direction, setDirection] = useState<ChequeDirection>('received')
  const [status, setStatus] = useState<ChequeStatus | undefined>()
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  const [editing, setEditing] = useState<Cheque | null | undefined>(undefined)
  const [changing, setChanging] = useState<{ cheque: Cheque; status: ChequeStatus } | null>(null)

  const list = useQuery(
    () => api.cheques.list({ direction, status, from: range?.from, to: range?.to }),
    [direction, status, range]
  )
  const totals = useQuery(() => api.cheques.pendingTotals(), [])
  const reload = (): void => {
    void list.reload()
    void totals.reload()
  }
  const today = todayIso()

  return (
    <>
      <PageHeader
        title={t('Cheques')}
        extra={
          isOwner && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>
              {t('Add cheque')}
            </Button>
          )
        }
      />
      <Space size={48} style={{ marginBottom: 16 }}>
        <Statistic title={t('Received, not yet cleared')} value={money(totals.data?.received)} />
        <Statistic title={t('Issued, not yet cleared')} value={money(totals.data?.issued)} />
      </Space>
      <Card>
        <Tabs
          activeKey={direction}
          onChange={(k) => setDirection(k as ChequeDirection)}
          items={[
            { key: 'received', label: t('Received') },
            { key: 'issued', label: t('Issued') }
          ]}
        />
        <Space wrap style={{ marginBottom: 16 }}>
          <Select
            allowClear
            placeholder={t('Any status')}
            style={{ width: 160 }}
            value={status}
            onChange={setStatus}
            options={CHEQUE_STATUSES.filter(
              (s) => direction === 'received' || s !== 'deposited'
            ).map((s) => ({
              value: s,
              label: t(CHEQUE_STATUS_LABELS[s])
            }))}
          />
          <DatePicker.RangePicker
            placeholder={[t('Cheque date from'), t('to')]}
            format="DD/MM/YYYY"
            value={range ? [dayjs(range.from), dayjs(range.to)] : null}
            onChange={(r) =>
              setRange(
                r?.[0] && r[1]
                  ? { from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') }
                  : null
              )
            }
          />
        </Space>
        <Table<Cheque>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          columns={[
            { title: t('Cheque no.'), dataIndex: 'chequeNo' },
            {
              title: direction === 'received' ? t('Customer') : t('Payee'),
              dataIndex: 'partyName'
            },
            {
              title: t('Bank'),
              key: 'bank',
              render: (_, c) => [c.bank, c.branch].filter(Boolean).join(', ')
            },
            {
              title: t('Cheque date'),
              dataIndex: 'chequeDate',
              render: (v: string, c) => (
                <span>
                  {formatDate(v)}
                  {c.status === 'pending' && v > today && (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {' '}
                      {t('post-dated')}
                    </Typography.Text>
                  )}
                </span>
              )
            },
            ...(direction === 'issued'
              ? [
                  {
                    title: t('For invoice'),
                    dataIndex: 'invoiceNo',
                    render: (v: string | null, c: Cheque) =>
                      v ? (
                        <Typography.Link onClick={() => navigate(`/bills/${c.billId}`)}>
                          {v}
                        </Typography.Link>
                      ) : null
                  }
                ]
              : [
                  {
                    title: t('Received'),
                    dataIndex: 'receivedDate',
                    render: (v: string | null) => formatDate(v)
                  }
                ]),
            {
              title: t('Amount'),
              dataIndex: 'amount',
              align: 'right',
              render: (v) => <Money value={v} strong />
            },
            {
              title: t('Status'),
              dataIndex: 'status',
              render: (s: ChequeStatus, c) =>
                s === 'bounced' ? (
                  <Tooltip title={c.bounceReason}>
                    <span>
                      <ChequeStatusTag status={s} />
                    </span>
                  </Tooltip>
                ) : (
                  <ChequeStatusTag status={s} />
                )
            },
            ...(isOwner
              ? [
                  {
                    title: '',
                    key: 'actions',
                    render: (_: unknown, c: Cheque) => (
                      <Space size={4} wrap>
                        {CHEQUE_TRANSITIONS[c.direction][c.status].map((next) => (
                          <Button
                            key={next}
                            size="small"
                            danger={next === 'bounced' || next === 'cancelled'}
                            type={
                              next === 'cleared' || next === 'deposited' ? 'primary' : 'default'
                            }
                            onClick={() => setChanging({ cheque: c, status: next })}
                          >
                            {t(ACTION_LABEL[next])}
                          </Button>
                        ))}
                        {c.status === 'pending' && (
                          <Button size="small" type="link" onClick={() => setEditing(c)}>
                            {t('Edit')}
                          </Button>
                        )}
                      </Space>
                    )
                  }
                ]
              : [])
          ]}
        />
      </Card>
      <ChequeFormModal
        open={editing !== undefined}
        cheque={editing}
        direction={direction}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined)
          reload()
        }}
      />
      <ChequeStatusModal
        cheque={changing?.cheque ?? null}
        status={changing?.status ?? null}
        onClose={() => setChanging(null)}
        onSaved={() => {
          setChanging(null)
          reload()
        }}
      />
    </>
  )
}
