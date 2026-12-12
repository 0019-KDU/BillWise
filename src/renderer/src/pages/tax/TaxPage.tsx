import { Alert, Card, Col, InputNumber, Row, Statistic, Table, Tabs, Typography } from 'antd'
import { useState } from 'react'
import { api } from '../../api'
import { MonthInput } from '../../components/inputs'
import { Money } from '../../components/Money'
import { PageHeader } from '../../components/PageHeader'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { currentMonth, formatDate } from '@shared/dates'
import type { IncomeSummaryRow } from '@shared/types'
import { monthName, t } from '../../i18n'

function MonthlyTax(): JSX.Element {
  const { money } = useSettings()
  const [month, setMonth] = useState(currentMonth())
  const { data, loading } = useQuery(() => api.tax.summary({ month }), [month])

  return (
    <>
      <Row gutter={16} align="middle" style={{ marginBottom: 16 }}>
        <Col>
          <MonthInput value={month} onChange={setMonth} />
        </Col>
      </Row>
      {data && data.rates.length === 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={t(
            'No tax rate is set. Add your tax rate with its start date in Settings so sales tax can be calculated.'
          )}
        />
      )}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card loading={loading}>
            <Statistic
              title={t('Output tax (collected on sales)')}
              value={money(data?.outputTax)}
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={loading}>
            <Statistic
              title={t('Input tax (paid on supplier bills)')}
              value={money(data?.inputTax)}
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={loading}>
            <Statistic
              title={
                (data?.payable ?? 0) >= 0
                  ? t('Tax payable')
                  : t('Tax credit (input exceeds output)')
              }
              value={money(Math.abs(data?.payable ?? 0))}
              valueStyle={{ color: (data?.payable ?? 0) > 0 ? '#cf1322' : '#389e0d' }}
            />
          </Card>
        </Col>
      </Row>
      <Card>
        <Tabs
          items={[
            {
              key: 'sales',
              label: t('Sales behind output tax ({count})', { count: data?.sales.length ?? 0 }),
              children: (
                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={data?.sales}
                  pagination={false}
                  columns={[
                    { title: t('Date'), dataIndex: 'saleDate', render: (v) => formatDate(v) },
                    {
                      title: t('Total sales'),
                      dataIndex: 'total',
                      align: 'right',
                      render: (v) => <Money value={v} />
                    },
                    {
                      title: t('Tax'),
                      dataIndex: 'taxAmount',
                      align: 'right',
                      render: (v) => <Money value={v} strong />
                    }
                  ]}
                />
              )
            },
            {
              key: 'bills',
              label: t('Bills behind input tax ({count})', { count: data?.bills.length ?? 0 }),
              children: (
                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={data?.bills}
                  pagination={false}
                  columns={[
                    {
                      title: t('Invoice date'),
                      dataIndex: 'invoiceDate',
                      render: (v) => formatDate(v)
                    },
                    { title: t('Supplier'), dataIndex: 'supplierName' },
                    { title: t('Invoice'), dataIndex: 'invoiceNo' },
                    {
                      title: t('Before tax'),
                      dataIndex: 'subtotal',
                      align: 'right',
                      render: (v) => <Money value={v} />
                    },
                    {
                      title: t('Tax'),
                      dataIndex: 'taxAmount',
                      align: 'right',
                      render: (v) => <Money value={v} strong />
                    },
                    {
                      title: t('Total'),
                      dataIndex: 'total',
                      align: 'right',
                      render: (v) => <Money value={v} />
                    }
                  ]}
                />
              )
            },
            {
              key: 'rates',
              label: t('Tax rates'),
              children: (
                <Table
                  rowKey="id"
                  size="small"
                  dataSource={data?.rates}
                  pagination={false}
                  columns={[
                    { title: t('Name'), dataIndex: 'name' },
                    { title: t('Rate'), dataIndex: 'ratePercent', render: (v) => `${v}%` },
                    { title: t('From'), dataIndex: 'effectiveFrom', render: (v) => formatDate(v) }
                  ]}
                />
              )
            }
          ]}
        />
      </Card>
    </>
  )
}

function IncomeSummary(): JSX.Element {
  const { money } = useSettings()
  const [year, setYear] = useState(new Date().getFullYear())
  const { data, loading } = useQuery(() => api.tax.income({ year }), [year])
  const sum = (k: keyof IncomeSummaryRow): number =>
    (data ?? []).reduce((s, r) => s + (r[k] as number), 0)

  return (
    <>
      <Row gutter={16} align="middle" style={{ marginBottom: 16 }}>
        <Col>
          <InputNumber
            min={2000}
            max={2100}
            value={year}
            onChange={(v) => v && setYear(v)}
            addonBefore={t('Year')}
          />
        </Col>
        <Col flex="auto">
          <Typography.Text type="secondary">
            {t(
              'BillWise shows the figures; your accountant files the return. Net profit leaves out sales tax collected and tax paid on purchases.'
            )}
          </Typography.Text>
        </Col>
      </Row>
      <Card>
        <Table<IncomeSummaryRow>
          rowKey="month"
          loading={loading}
          dataSource={data}
          pagination={false}
          columns={[
            { title: t('Month'), dataIndex: 'month', render: (v) => monthName(v) },
            {
              title: t('Gross sales'),
              dataIndex: 'grossSales',
              align: 'right',
              render: (v) => <Money value={v} noCurrency />
            },
            {
              title: t('Supplier bills'),
              dataIndex: 'billsReceived',
              align: 'right',
              render: (v) => <Money value={v} noCurrency />
            },
            {
              title: t('Expenses'),
              dataIndex: 'expenses',
              align: 'right',
              render: (v) => <Money value={v} noCurrency />
            },
            {
              title: t('Total costs'),
              dataIndex: 'totalCosts',
              align: 'right',
              render: (v) => <Money value={v} noCurrency />
            },
            {
              title: t('Net profit'),
              dataIndex: 'netProfit',
              align: 'right',
              render: (v) => <Money value={v} strong noCurrency />
            }
          ]}
          summary={() => (
            <Table.Summary.Row style={{ fontWeight: 600 }}>
              <Table.Summary.Cell index={0}>{t('Year total')}</Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="right">
                {money(sum('grossSales'), false)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right">
                {money(sum('billsReceived'), false)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                {money(sum('expenses'), false)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                {money(sum('totalCosts'), false)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5} align="right">
                {money(sum('netProfit'), false)}
              </Table.Summary.Cell>
            </Table.Summary.Row>
          )}
        />
      </Card>
    </>
  )
}

export function TaxPage(): JSX.Element {
  return (
    <>
      <PageHeader
        title={t('Tax')}
        subtitle={t('Tax payable = output tax on sales − input tax on supplier bills')}
      />
      <Tabs
        items={[
          { key: 'month', label: t('Monthly tax summary'), children: <MonthlyTax /> },
          { key: 'income', label: t('Income summary'), children: <IncomeSummary /> }
        ]}
      />
    </>
  )
}
