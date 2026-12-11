import { Button, Card, Descriptions, Tabs } from 'antd'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import { useQuery } from '../../hooks/useQuery'
import { BackupSettings } from './BackupSettings'
import { CategoriesSettings } from './CategoriesSettings'
import { GeneralSettings } from './GeneralSettings'
import { TaxRatesSettings } from './TaxRatesSettings'
import { UsersSettings } from './UsersSettings'

function About(): JSX.Element {
  const { data } = useQuery(() => api.system.info(), [])
  return (
    <Card title="About BillWise">
      <Descriptions column={1}>
        <Descriptions.Item label="Version">{data?.version}</Descriptions.Item>
        <Descriptions.Item label="Database schema">{data?.schemaVersion}</Descriptions.Item>
        <Descriptions.Item label="Database file">{data?.databasePath}</Descriptions.Item>
        <Descriptions.Item label="Data folder">
          {data?.dataFolder}{' '}
          <Button size="small" onClick={() => api.system.openDataFolder()}>
            Open
          </Button>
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
      <PageHeader title="Settings" />
      <Tabs
        activeKey={tab}
        onChange={(k) => setParams({ tab: k })}
        destroyOnHidden
        items={[
          { key: 'general', label: 'Shop and general', children: <GeneralSettings /> },
          { key: 'tax', label: 'Tax rates', children: <TaxRatesSettings /> },
          { key: 'categories', label: 'Expense categories', children: <CategoriesSettings /> },
          { key: 'users', label: 'Users', children: <UsersSettings /> },
          { key: 'backup', label: 'Backup and restore', children: <BackupSettings /> },
          { key: 'about', label: 'About', children: <About /> }
        ]}
      />
    </>
  )
}
