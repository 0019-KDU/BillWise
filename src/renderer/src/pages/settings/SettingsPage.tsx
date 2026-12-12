import { Button, Card, Descriptions, Space, Tabs, Typography } from 'antd'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import { useQuery } from '../../hooks/useQuery'
import { BackupSettings } from './BackupSettings'
import { CategoriesSettings } from './CategoriesSettings'
import { GeneralSettings } from './GeneralSettings'
import { TaxRatesSettings } from './TaxRatesSettings'
import { UsersSettings } from './UsersSettings'
import { t } from '../../i18n'

function About(): JSX.Element {
  const { data } = useQuery(() => api.system.info(), [])
  return (
    <Card title={t('About and support')}>
      <Descriptions column={1}>
        <Descriptions.Item label={t('Version')}>{data?.version}</Descriptions.Item>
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
