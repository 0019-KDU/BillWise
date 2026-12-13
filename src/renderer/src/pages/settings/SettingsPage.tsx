import { Button, Card, Descriptions, Space, Tabs, Typography } from 'antd'
import { useState } from 'react'
import type { UpdateStatus } from '@shared/api'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import logo from '../../assets/aetheron-works.png'
import { COMPANY } from '../../components/MadeBy'
import { useQuery } from '../../hooks/useQuery'
import { BackupSettings } from './BackupSettings'
import { CategoriesSettings } from './CategoriesSettings'
import { GeneralSettings } from './GeneralSettings'
import { TaxRatesSettings } from './TaxRatesSettings'
import { UsersSettings } from './UsersSettings'
import { t } from '../../i18n'

function updateText(s: UpdateStatus | undefined): string {
  switch (s?.state) {
    case 'checking':
      return t('Checking for updates…')
    case 'none':
      return t('BillWise is up to date.')
    case 'downloading':
      return t('Downloading version {version} ({percent}%)…', {
        version: s.version ?? '',
        percent: s.percent ?? 0
      })
    case 'ready':
      return t('Version {version} is ready to install.', { version: s.version ?? '' })
    case 'error':
      return t('Could not check for updates. Check the internet connection and try again.')
    case 'disabled':
      return t('Updates are turned off in this copy.')
    default:
      return t('Updates are checked automatically when the computer is online.')
  }
}

function Updates(): JSX.Element {
  const { data, reload } = useQuery(() => api.updates.status(), [])
  const [checking, setChecking] = useState(false)
  const check = async (): Promise<void> => {
    setChecking(true)
    try {
      await api.updates.check()
    } finally {
      setChecking(false)
      reload()
    }
  }
  return (
    <Space wrap>
      <Typography.Text type={data?.state === 'error' ? 'danger' : 'secondary'}>
        {updateText(data)}
      </Typography.Text>
      {data?.state === 'ready' ? (
        <Button size="small" type="primary" onClick={() => api.updates.installNow()}>
          {t('Restart now')}
        </Button>
      ) : (
        <Button
          size="small"
          loading={checking}
          disabled={data?.state === 'disabled' || data?.state === 'downloading'}
          onClick={check}
        >
          {t('Check for updates')}
        </Button>
      )}
    </Space>
  )
}

function About(): JSX.Element {
  const { data } = useQuery(() => api.system.info(), [])
  return (
    <Card title={t('About and support')}>
      <Space align="center" size={16} style={{ marginBottom: 16 }}>
        <img src={logo} alt="" height={56} />
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            BillWise
          </Typography.Title>
          <Typography.Text type="secondary">
            {t('Built by {company}', { company: COMPANY })}
          </Typography.Text>
          <br />
          <Typography.Text type="secondary">
            © {new Date().getFullYear()} {COMPANY}
          </Typography.Text>
        </div>
      </Space>
      <Descriptions column={1}>
        <Descriptions.Item label={t('Version')}>{data?.version}</Descriptions.Item>
        <Descriptions.Item label={t('Updates')}>
          <Updates />
        </Descriptions.Item>
        <Descriptions.Item label={t('Database schema')}>{data?.schemaVersion}</Descriptions.Item>
        <Descriptions.Item label={t('Database file')}>{data?.databasePath}</Descriptions.Item>
        <Descriptions.Item label={t('Data folder')}>
          {data?.dataFolder}{' '}
          <Button size="small" onClick={() => api.system.openDataFolder()}>
            {t('Open')}
          </Button>
        </Descriptions.Item>
        <Descriptions.Item label={t('Log files')}>
          <Space wrap>
            <Typography.Text type="secondary">
              {t('Errors are recorded here. Send these files when you ask for help.')}
            </Typography.Text>
            <Button size="small" onClick={() => api.system.openLogsFolder()}>
              {t('Open logs')}
            </Button>
          </Space>
        </Descriptions.Item>
      </Descriptions>
    </Card>
  )
}

export function SettingsPage(): JSX.Element {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'general'
  return (
    <>
      <PageHeader title={t('Settings')} />
      <Tabs
        activeKey={tab}
        onChange={(k) => setParams({ tab: k })}
        destroyOnHidden
        items={[
          { key: 'general', label: t('Shop and general'), children: <GeneralSettings /> },
          { key: 'tax', label: t('Tax rates'), children: <TaxRatesSettings /> },
          { key: 'categories', label: t('Expense categories'), children: <CategoriesSettings /> },
          { key: 'users', label: t('Users'), children: <UsersSettings /> },
          { key: 'backup', label: t('Backup and restore'), children: <BackupSettings /> },
          { key: 'about', label: t('About and support'), children: <About /> }
        ]}
      />
    </>
  )
}
