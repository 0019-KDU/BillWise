import { App as AntApp, ConfigProvider, Result, Spin } from 'antd'
import enGB from 'antd/locale/en_GB'
import dayjs from 'dayjs'
import 'dayjs/locale/en-gb'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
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

dayjs.locale('en-gb')

function OwnerRoute({ children }: { children: JSX.Element }): JSX.Element {
  const { isOwner } = useAuth()
  return isOwner ? (
    children
  ) : (
    <Result status="403" title="Owner only" subTitle="Ask the owner to do this." />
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
  const { status, user } = useAuth()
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
  return (
    <ConfigProvider
      locale={enGB}
      theme={{ token: { colorPrimary: '#1f6feb', borderRadius: 6, fontSize: 14 } }}
    >
      <AntApp>
        <AuthProvider>
          <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Gate />
          </HashRouter>
        </AuthProvider>
      </AntApp>
    </ConfigProvider>
  )
}
