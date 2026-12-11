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
// ROUTE-IMPORTS

dayjs.locale('en-gb')

function OwnerRoute({ children }: { children: JSX.Element }): JSX.Element {
  const { isOwner } = useAuth()
  return isOwner ? children : <Result status="403" title="Owner only" subTitle="Ask the owner to do this." />
}

function SignedInApp(): JSX.Element {
  return (
    <SettingsProvider>
      <Routes>
        {/* PRINT-ROUTES */}
        <Route
          path="*"
          element={
            <AppLayout>
              <Routes>
                {/* APP-ROUTES */}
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
          <HashRouter>
            <Gate />
          </HashRouter>
        </AuthProvider>
      </AntApp>
    </ConfigProvider>
  )
}

export { OwnerRoute }
