import { LockOutlined } from '@ant-design/icons'
import { Badge, Calendar, Card, Segmented, Space, Table, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../api'
import { MonthInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { SALES_CHANNELS, SALES_CHANNEL_LABELS } from '@shared/constants'
import { currentMonth, formatDate } from '@shared/dates'
import type { DailySale } from '@shared/types'
import { t } from '../../i18n'

export function SalesHistoryPage(): JSX.Element {
  const navigate = useNavigate()
  const { money } = useSettings()
  const [month, setMonth] = useState(currentMonth())
  const [view, setView] = useState<'List' | 'Calendar'>('List')
  const { data, loading } = useQuery(() => api.sales.list({ month }), [month])
  const byDate = new Map((data ?? []).map((s) => [s.saleDate, s]))
  const sum = (k: keyof DailySale): number =>
    (data ?? []).reduce((s, d) => s + ((d[k] as number) ?? 0), 0)
  const open = (date: string): void => navigate(`/sales/day?date=${date}`)

  return (
    <>
      <PageHeader
        title={t('Sales history')}
        subtitle={
          <>
            {data?.length ?? 0} {t('days entered · total')} <Money value={sum('total')} strong />
          </>
        }
        extra={
          <Space>
            <MonthInput value={month} onChange={setMonth} />
            <Segmented
              options={[
                { value: 'List', label: t('List') },
                { value: 'Calendar', label: t('Calendar') }
              ]}
              value={view}
              onChange={(v) => setView(v as 'List' | 'Calendar')}
            />
          </Space>
        }
      />
      <Card>
        {view === 'List' ? (
          <Table<DailySale>
            rowKey="id"
            loading={loading}
            dataSource={data}
            pagination={false}
            onRow={(s) => ({ onClick: () => open(s.saleDate), style: { cursor: 'pointer' } })}
            columns={[
              {
                title: t('Date'),
                dataIndex: 'saleDate',
                render: (v, s) => (
                  <Space>
                    {formatDate(v)} {dayjs(v).format('ddd')}
                    {s.isLocked && <LockOutlined style={{ color: '#999' }} />}
                  </Space>
                )
              },
              ...SALES_CHANNELS.map((c) => ({
                title: t(SALES_CHANNEL_LABELS[c]),
                dataIndex: c,
                align: 'right' as const,
                render: (v: number) => <Money value={v} noCurrency />
              })),
              {
                title: t('Total'),
                dataIndex: 'total',
                align: 'right',
                render: (v) => <Money value={v} strong noCurrency />
              },
              {
                title: t('Tax'),
                dataIndex: 'taxAmount',
                align: 'right',
                render: (v) => <Money value={v} noCurrency />
              },
              { title: t('Bills'), dataIndex: 'billCount', align: 'right' }
            ]}
            summary={() => (
              <Table.Summary.Row style={{ fontWeight: 600 }}>
                <Table.Summary.Cell index={0}>{t('Month total')}</Table.Summary.Cell>
                {SALES_CHANNELS.map((c, i) => (
                  <Table.Summary.Cell key={c} index={i + 1} align="right">
                    {money(sum(c), false)}
                  </Table.Summary.Cell>
                ))}
                <Table.Summary.Cell index={6} align="right">
                  {money(sum('total'), false)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={7} align="right">
                  {money(sum('taxAmount'), false)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={8} align="right">
                  {sum('billCount') || ''}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            )}
          />
        ) : (
          <Calendar
            value={dayjs(`${month}-01`)}
            headerRender={() => null}
            onSelect={(d, info) =>
              info.source === 'date' && !d.isAfter(dayjs(), 'day') && open(d.format('YYYY-MM-DD'))
            }
            cellRender={(d, info) => {
              if (info.type !== 'date') return info.originNode
              const s = byDate.get(d.format('YYYY-MM-DD'))
              if (!s) return null
              return (
                <Space direction="vertical" size={0}>
                  <Badge
                    status={s.isLocked ? 'default' : 'processing'}
                    text={s.isLocked ? t('Locked') : t('Open')}
                  />
                  <Typography.Text strong>{money(s.total, false)}</Typography.Text>
                </Space>
              )
            }}
          />
        )}
      </Card>
    </>
  )
}
