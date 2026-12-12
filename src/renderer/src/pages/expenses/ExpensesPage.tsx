import { DeleteOutlined, EditOutlined, PaperClipOutlined, PlusOutlined } from '@ant-design/icons'
import { App, Button, Card, Col, DatePicker, Popconfirm, Row, Select, Space, Table } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { api, errorMessage } from '../../api'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { useQuery } from '../../hooks/useQuery'
import { ExpenseFormModal } from './ExpenseFormModal'
import { currentMonth, formatDate, monthRange } from '@shared/dates'
import type { Expense } from '@shared/types'
import { t } from '../../i18n'

export function ExpensesPage(): JSX.Element {
  const { isOwner } = useAuth()
  const { message } = App.useApp()
  const [range, setRange] = useState(monthRange(currentMonth()))
  const [categoryId, setCategoryId] = useState<number | undefined>()
  const [editing, setEditing] = useState<Expense | null | undefined>(undefined)

  const filter = { from: range.from, to: range.to, categoryId }
  const list = useQuery(() => api.expenses.list(filter), [range, categoryId])
  const totals = useQuery(() => api.expenses.categoryTotals(filter), [range, categoryId])
  const categories = useQuery(() => api.settings.categories({ includeInactive: true }), [])
  const reload = (): void => {
    void list.reload()
    void totals.reload()
  }
  const grand = (totals.data ?? []).reduce((s, c) => s + c.total, 0)

  const remove = async (e: Expense): Promise<void> => {
    try {
      await api.expenses.delete({ id: e.id })
      message.success(t('Expense deleted.'))
      reload()
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader
        title={t('Expenses')}
        subtitle={
          <>
            {t('Total for this period:')} <Money value={grand} strong />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>
            {t('Add expense')}
          </Button>
        }
      />
      <Row gutter={16}>
        <Col span={17}>
          <Card>
            <Space wrap style={{ marginBottom: 16 }}>
              <DatePicker.RangePicker
                format="DD/MM/YYYY"
                allowClear={false}
                value={[dayjs(range.from), dayjs(range.to)]}
                onChange={(r) =>
                  r?.[0] &&
                  r[1] &&
                  setRange({ from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') })
                }
              />
              <Select
                allowClear
                placeholder={t('All categories')}
                style={{ width: 200 }}
                value={categoryId}
                onChange={setCategoryId}
                options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
              />
            </Space>
            <Table<Expense>
              rowKey="id"
              loading={list.loading}
              dataSource={list.data}
              pagination={{ pageSize: 25, hideOnSinglePage: true }}
              columns={[
                { title: t('Date'), dataIndex: 'expenseDate', render: (v) => formatDate(v) },
                { title: t('Category'), dataIndex: 'categoryName' },
                { title: t('Description'), dataIndex: 'description', ellipsis: true },
                { title: t('Paid by'), dataIndex: 'method' },
                {
                  title: t('Amount'),
                  dataIndex: 'amount',
                  align: 'right',
                  render: (v) => <Money value={v} strong />
                },
                {
                  title: '',
                  key: 'actions',
                  width: 130,
                  render: (_, e) => (
                    <Space size={2}>
                      {e.receiptPath && (
                        <Button
                          size="small"
                          type="text"
                          icon={<PaperClipOutlined />}
                          title={t('Open receipt')}
                          onClick={() =>
                            api.expenses
                              .openReceipt({ id: e.id })
                              .catch((err) => message.error(errorMessage(err)))
                          }
                        />
                      )}
                      <Button
                        size="small"
                        type="text"
                        icon={<EditOutlined />}
                        title={t('Edit')}
                        onClick={() => setEditing(e)}
                      />
                      {isOwner && (
                        <Popconfirm
                          title={t('Delete this expense?')}
                          description={t('It is kept in the audit log.')}
                          onConfirm={() => remove(e)}
                        >
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            title={t('Delete')}
                          />
                        </Popconfirm>
                      )}
                    </Space>
                  )
                }
              ]}
            />
          </Card>
        </Col>
        <Col span={7}>
          <Card title={t('By category')}>
            <Table
              rowKey="categoryId"
              size="small"
              loading={totals.loading}
              dataSource={totals.data}
              pagination={false}
              columns={[
                { title: t('Category'), dataIndex: 'categoryName' },
                {
                  title: t('Total'),
                  dataIndex: 'total',
                  align: 'right',
                  render: (v) => <Money value={v} noCurrency />
                }
              ]}
              summary={() => (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0}>
                    <strong>{t('Total')}</strong>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="right">
                    <Money value={grand} strong noCurrency />
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )}
            />
          </Card>
        </Col>
      </Row>
      <ExpenseFormModal
        open={editing !== undefined}
        expense={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined)
          reload()
        }}
      />
    </>
  )
}
