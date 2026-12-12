import { FilePdfOutlined } from '@ant-design/icons'
import { App, Button, Card, Empty, Space, Spin, Tabs } from 'antd'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../../api'
import { DateRangeInput, MonthInput } from '../../components/inputs'
import { PageHeader } from '../../components/PageHeader'
import { SupplierSelect } from '../../components/SupplierSelect'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { MonthlyReportView } from '../../report/MonthlyReportView'
import {
  ChequeRegisterView,
  OutstandingView,
  ProfitLossView,
  SupplierStatementView
} from '../../report/OtherReportViews'
import { shopFrom } from '../../report/ReportParts'
import type { ReportKind } from '@shared/api'
import { addDays, currentMonth, monthRange, todayIso } from '@shared/dates'
import { t } from '../../i18n'

function useExport(): (report: ReportKind, params: Record<string, string>) => Promise<void> {
  const { message, notification } = App.useApp()
  return async (report, params) => {
    const hide = message.loading(t('Preparing PDF…'), 0)
    try {
      const res = await api.reports.exportPdf({ report, params })
      hide()
      if (res.saved && res.path) {
        const path = res.path
        notification.success({
          message: t('PDF saved'),
          description: path,
          actions: (
            <Button
              type="primary"
              size="small"
              onClick={() =>
                api.reports.openExported({ path }).catch((e) => message.error(errorMessage(e)))
              }
            >
              {t('Open PDF')}
            </Button>
          )
        })
      }
    } catch (err) {
      hide()
      message.error(errorMessage(err))
    }
  }
}

function Frame({
  controls,
  onExport,
  loading,
  children
}: {
  controls: ReactNode
  onExport: () => void
  loading: boolean
  children: ReactNode
}): JSX.Element {
  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        {controls}
        <Button type="primary" icon={<FilePdfOutlined />} onClick={onExport}>
          {t('Export PDF')}
        </Button>
      </Space>
      <Card>
        <Spin spinning={loading}>
          <div className="report-preview">{children}</div>
        </Spin>
      </Card>
    </>
  )
}

function useShop(): ReturnType<typeof shopFrom> {
  const { settings } = useSettings()
  const { data: logo } = useQuery(() => api.settings.logoDataUrl(), [settings?.logoPath])
  return shopFrom(settings, logo ?? null)
}

function MonthlyTab(): JSX.Element {
  const [month, setMonth] = useState(currentMonth())
  const exportPdf = useExport()
  const { data, loading } = useQuery(() => api.reports.monthly({ month }), [month])
  return (
    <Frame
      controls={<MonthInput value={month} onChange={setMonth} />}
      onExport={() => exportPdf('monthly', { month })}
      loading={loading}
    >
      {data ? <MonthlyReportView data={data} /> : <Empty />}
    </Frame>
  )
}

function StatementTab({ initialSupplierId }: { initialSupplierId: number | null }): JSX.Element {
  const [supplierId, setSupplierId] = useState<number | null>(initialSupplierId)
  const [range, setRange] = useState({ from: addDays(todayIso(), -90), to: todayIso() })
  const shop = useShop()
  const exportPdf = useExport()
  const { data, loading } = useQuery(
    () =>
      supplierId ? api.reports.supplierStatement({ supplierId, ...range }) : Promise.resolve(null),
    [supplierId, range]
  )
  return (
    <Frame
      controls={
        <>
          <SupplierSelect
            includeInactive
            style={{ width: 260 }}
            value={supplierId}
            onChange={(v) => setSupplierId(v)}
          />
          <DateRangeInput value={range} onChange={setRange} />
        </>
      }
      onExport={() =>
        supplierId && exportPdf('supplier-statement', { supplierId: String(supplierId), ...range })
      }
      loading={loading}
    >
      {data ? (
        <SupplierStatementView shop={shop} data={data} />
      ) : (
        <Empty description={t('Choose a supplier')} />
      )}
    </Frame>
  )
}

function OutstandingTab(): JSX.Element {
  const shop = useShop()
  const exportPdf = useExport()
  const { data, loading } = useQuery(() => api.reports.outstanding(), [])
  return (
    <Frame controls={null} onExport={() => exportPdf('outstanding', {})} loading={loading}>
      <OutstandingView shop={shop} bills={data ?? []} />
    </Frame>
  )
}

function ChequeRegisterTab(): JSX.Element {
  const [range, setRange] = useState(monthRange(currentMonth()))
  const shop = useShop()
  const exportPdf = useExport()
  const { data, loading } = useQuery(() => api.reports.chequeRegister(range), [range])
  return (
    <Frame
      controls={<DateRangeInput value={range} onChange={setRange} />}
      onExport={() => exportPdf('cheque-register', range)}
      loading={loading}
    >
      <ChequeRegisterView shop={shop} cheques={data ?? []} from={range.from} to={range.to} />
    </Frame>
  )
}

function ProfitLossTab(): JSX.Element {
  const [range, setRange] = useState(monthRange(currentMonth()))
  const shop = useShop()
  const exportPdf = useExport()
  const { data, loading } = useQuery(() => api.reports.profitAndLoss(range), [range])
  return (
    <Frame
      controls={<DateRangeInput value={range} onChange={setRange} />}
      onExport={() => exportPdf('profit-loss', range)}
      loading={loading}
    >
      {data ? <ProfitLossView shop={shop} data={data} /> : <Empty />}
    </Frame>
  )
}

export function ReportsPage(): JSX.Element {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'monthly'
  const supplierId = params.get('supplierId') ? Number(params.get('supplierId')) : null
  return (
    <>
      <PageHeader
        title={t('Reports')}
        subtitle={t(
          'Every report is worked out from the raw records and can be saved as an A4 PDF.'
        )}
      />
      <Tabs
        activeKey={tab}
        onChange={(k) => setParams({ tab: k })}
        destroyOnHidden
        items={[
          { key: 'monthly', label: t('Monthly report'), children: <MonthlyTab /> },
          {
            key: 'statement',
            label: t('Supplier statement'),
            children: <StatementTab initialSupplierId={supplierId} />
          },
          { key: 'outstanding', label: t('Outstanding bills'), children: <OutstandingTab /> },
          { key: 'cheques', label: t('Cheque register'), children: <ChequeRegisterTab /> },
          { key: 'pl', label: t('Profit and loss'), children: <ProfitLossTab /> }
        ]}
      />
    </>
  )
}
