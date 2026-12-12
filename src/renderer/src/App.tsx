import { App as AntApp, Button, ConfigProvider, Result, Spin } from 'antd'
import enGB from 'antd/locale/en_GB'
import siLK from 'antd/locale/si_LK'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { IdleWatcher } from './components/IdleWatcher'
import { AuthProvider, useAuth } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { LoginPage } from './pages/auth/LoginPage'
import { SetupPage } from './pages/auth/SetupPage'
import { SuppliersPage } from './pages/suppliers/SuppliersPage'
import { SupplierDetailPage } from './pages/suppliers/SupplierDetailPage'
import { BillsPage } from './pages/bills/BillsPage'
import { BillDetailPage } from './pages/bills/BillDetailPage'
import { NextBillsPage } from './pages/bills/NextBillsPage'
import { PaymentsPage } from './pages/payments/PaymentsPage'
import { ChequesPage } from './pages/cheques/ChequesPage'
import { EndOfDayPage } from './pages/sales/EndOfDayPage'
import { SalesHistoryPage } from './pages/sales/SalesHistoryPage'
import { ExpensesPage } from './pages/expenses/ExpensesPage'
import { DashboardPage } from './pages/dashboard/DashboardPage'
import { TaxPage } from './pages/tax/TaxPage'
import { SettingsPage } from './pages/settings/SettingsPage'
import { AuditPage } from './pages/audit/AuditPage'
import { ReportsPage } from './pages/reports/ReportsPage'
import { PrintPage } from './report/PrintPage'
import { t, useLanguage } from './i18n'

function OwnerRoute({ children }: { children: JSX.Element }): JSX.Element {
  const { isOwner } = useAuth()
  return isOwner ? (
    children
  ) : (
    <Result status="403" title={t('Owner only')} subTitle={t('Ask the owner to do this.')} />
  )
}

function SignedInApp(): JSX.Element {
  return (
    <SettingsProvider>
      <Routes>
        <Route path="/print/:kind" element={<PrintPage />} />
        <Route
          path="*"
          element={
            <AppLayout>
              <IdleWatcher />
              <Routes>
                <Route path="/suppliers" element={<SuppliersPage />} />
                <Route path="/suppliers/:id" element={<SupplierDetailPage />} />
                <Route path="/bills" element={<BillsPage />} />
                <Route path="/bills/next" element={<NextBillsPage />} />
                <Route path="/bills/:id" element={<BillDetailPage />} />
                <Route path="/payments" element={<PaymentsPage />} />
                <Route path="/cheques" element={<ChequesPage />} />
                <Route path="/sales" element={<SalesHistoryPage />} />
                <Route path="/sales/day" element={<EndOfDayPage />} />
                <Route path="/expenses" element={<ExpensesPage />} />
                <Route path="/" element={<DashboardPage />} />
                <Route
                  path="/tax"
                  element={
                    <OwnerRoute>
                      <TaxPage />
                    </OwnerRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <OwnerRoute>
                      <SettingsPage />
                    </OwnerRoute>
                  }
                />
                <Route
                  path="/audit"
                  element={
                    <OwnerRoute>
                      <AuditPage />
                    </OwnerRoute>
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <OwnerRoute>
                      <ReportsPage />
                    </OwnerRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppLayout>
          }
        />
      </Routes>
    </SettingsProvider>
  )
}

function Gate(): JSX.Element {
  const { status, user, loadError, refresh } = useAuth()
  if (loadError) {
    return (
      <div className="auth-screen">
        <Result
          status="warning"
          title={t('BillWise could not start')}
          subTitle={loadError}
          extra={
            <Button type="primary" onClick={() => void refresh()}>
              {t('Try again')}
            </Button>
          }
        />
      </div>
    )
  }
  if (!status) {
    return (
      <div className="auth-screen">
        <Spin size="large" />
      </div>
    )
  }
  if (status.needsSetup) return <SetupPage />
  if (!user) return <LoginPage />
  return <SignedInApp />
}

export default function App(): JSX.Element {
  // Switching language re-creates the screens so every text is translated again.
  const language = useLanguage()
  return (
    <ConfigProvider
      key={language}
      locale={language === 'si' ? siLK : enGB}
      theme={{ token: { colorPrimary: '#1f6feb', borderRadius: 6, fontSize: 14 } }}
    >
      <AntApp>
        <AuthProvider>
          <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <ErrorBoundary fullScreen>
              <Gate />
            </ErrorBoundary>
          </HashRouter>
        </AuthProvider>
      </AntApp>
    </ConfigProvider>
  )
}
