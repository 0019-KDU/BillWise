import { Card, DatePicker, Input, Space, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import { useQuery } from '../../hooks/useQuery'
import type { AuditEntry } from '@shared/types'
import { t } from '../../i18n'

const ACTION_COLORS: Record<string, string> = {
  create: 'green',
  update: 'blue',
  void: 'red',
  delete: 'red',
  reverse: 'orange',
  status: 'purple',
  lock: 'default',
  unlock: 'gold',
  restore: 'magenta'
}

function pretty(json: string | null): string {
  if (!json) return ''
  try {
    return JSON.stringify(JSON.parse(json), null, 2)
  } catch {
    return json
  }
}

export function AuditPage(): JSX.Element {
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  const [tableName, setTableName] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 50
  const { data, loading } = useQuery(
    () =>
      api.audit.list({
        from: range?.from,
        to: range?.to,
        tableName: tableName || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize
      }),
    [range, tableName, page]
  )

  return (
    <>
      <PageHeader
        title={t('Audit log')}
        subtitle={t(
          'Every create, edit, void, delete and status change, with who did it and when.'
        )}
      />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <DatePicker.RangePicker
            format="DD/MM/YYYY"
            value={range ? [dayjs(range.from), dayjs(range.to)] : null}
            onChange={(r) => {
              setPage(1)
              setRange(
                r?.[0] && r[1]
                  ? { from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') }
                  : null
              )
            }}
          />
          <Input
            allowClear
            placeholder={t('Table, e.g. bills')}
            style={{ width: 200 }}
            onChange={(e) => {
              setPage(1)
              setTableName(e.target.value.trim())
            }}
          />
        </Space>
        <Table<AuditEntry>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={data?.rows}
          pagination={{
            current: page,
            pageSize,
            total: data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false
          }}
          expandable={{
            rowExpandable: (r) => Boolean(r.oldValue || r.newValue),
            expandedRowRender: (r) => (
              <Space align="start" size={24} style={{ width: '100%' }}>
                {r.oldValue && (
                  <div>
                    <Typography.Text strong>{t('Before')}</Typography.Text>
                    <pre style={{ maxWidth: 520, whiteSpace: 'pre-wrap', fontSize: 12 }}>
                      {pretty(r.oldValue)}
                    </pre>
                  </div>
                )}
                {r.newValue && (
                  <div>
                    <Typography.Text strong>{t('After')}</Typography.Text>
                    <pre style={{ maxWidth: 520, whiteSpace: 'pre-wrap', fontSize: 12 }}>
                      {pretty(r.newValue)}
                    </pre>
                  </div>
                )}
              </Space>
            )
          }}
          columns={[
            {
              title: t('When'),
              dataIndex: 'createdAt',
              render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm:ss')
            },
            { title: t('User'), dataIndex: 'username' },
            {
              title: t('Action'),
              dataIndex: 'action',
              render: (a) => <Tag color={ACTION_COLORS[a]}>{a}</Tag>
            },
            { title: t('Table'), dataIndex: 'tableName' },
            { title: t('Record'), dataIndex: 'recordId' }
          ]}
        />
      </Card>
    </>
  )
}
