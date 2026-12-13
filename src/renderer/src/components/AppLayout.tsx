import {
  AuditOutlined,
  BankOutlined,
  CalculatorOutlined,
  CalendarOutlined,
  DashboardOutlined,
  FileDoneOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  KeyOutlined,
  LogoutOutlined,
  SettingOutlined,
  ShopOutlined,
  TeamOutlined,
  TransactionOutlined,
  UserOutlined,
  WalletOutlined
} from '@ant-design/icons'
import { Dropdown, Layout, Menu, Space, Tag, Typography, theme } from 'antd'
import type { MenuProps } from 'antd'
import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { ChangePinModal } from '../pages/auth/ChangePinModal'
import { ErrorBoundary } from './ErrorBoundary'
import { UpdateNotifier } from './UpdateNotifier'
import { LanguageSwitch, t } from '../i18n'

type Item = Required<MenuProps>['items'][number] & { ownerOnly?: boolean }

const ITEMS: Array<{
  key: string
  label: string
  icon: ReactNode
  ownerOnly?: boolean
  group?: string
}> = [
  { key: '/', label: 'Dashboard', icon: <DashboardOutlined /> },
  { key: '/sales/day', label: 'End of day', icon: <CalendarOutlined />, group: 'Daily' },
  { key: '/expenses', label: 'Expenses', icon: <WalletOutlined />, group: 'Daily' },
  { key: '/sales', label: 'Sales history', icon: <FileDoneOutlined />, group: 'Daily' },
  { key: '/bills', label: 'Bills', icon: <FileTextOutlined />, group: 'Suppliers' },
  {
    key: '/bills/next',
    label: 'Next bills to pay',
    icon: <CalculatorOutlined />,
    group: 'Suppliers'
  },
  { key: '/payments', label: 'Payments', icon: <TransactionOutlined />, group: 'Suppliers' },
  { key: '/suppliers', label: 'Suppliers', icon: <ShopOutlined />, group: 'Suppliers' },
  { key: '/cheques', label: 'Cheques', icon: <BankOutlined />, group: 'Suppliers' },
  { key: '/tax', label: 'Tax', icon: <CalculatorOutlined />, ownerOnly: true, group: 'Owner' },
  { key: '/reports', label: 'Reports', icon: <FilePdfOutlined />, ownerOnly: true, group: 'Owner' },
  {
    key: '/settings',
    label: 'Settings',
    icon: <SettingOutlined />,
    ownerOnly: true,
    group: 'Owner'
  },
  { key: '/audit', label: 'Audit log', icon: <AuditOutlined />, ownerOnly: true, group: 'Owner' }
]

function menuItems(isOwner: boolean): Item[] {
  const visible = ITEMS.filter((i) => isOwner || !i.ownerOnly)
  const out: Item[] = []
  const groups = new Map<string, Item[]>()
  for (const i of visible) {
    const item: Item = { key: i.key, label: t(i.label), icon: i.icon }
    if (!i.group) out.push(item)
    else {
      if (!groups.has(i.group)) {
        const children: Item[] = []
        groups.set(i.group, children)
        out.push({ type: 'group', key: `g-${i.group}`, label: t(i.group), children } as Item)
      }
      groups.get(i.group)!.push(item)
    }
  }
  return out
}

/** Longest menu key that prefixes the current path, so nested pages keep their menu item selected. */
function selectedKey(pathname: string): string {
  const keys = ITEMS.map((i) => i.key).filter((k) =>
    k === '/' ? pathname === '/' : pathname === k || pathname.startsWith(`${k}/`)
  )
  return keys.sort((a, b) => b.length - a.length)[0] ?? '/'
}

export function AppLayout({ children }: { children: ReactNode }): JSX.Element {
  const { user, isOwner, logout } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const location = useLocation()
  const [pinOpen, setPinOpen] = useState(false)
  // On narrow windows (small laptops) the menu folds to icons to leave room for the page.
  const [collapsed, setCollapsed] = useState(false)
  const { token } = theme.useToken()

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <UpdateNotifier />
      <Layout.Sider
        width={220}
        collapsedWidth={64}
        breakpoint="lg"
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        theme="light"
        style={{ borderRight: `1px solid ${token.colorBorderSecondary}` }}
      >
        <div
          style={{
            padding: collapsed ? '18px 0 10px' : '18px 20px 10px',
            textAlign: collapsed ? 'center' : undefined
          }}
        >
          <Typography.Title level={4} style={{ margin: 0, color: token.colorPrimary }}>
            {collapsed ? 'BW' : 'BillWise'}
          </Typography.Title>
          {!collapsed && (
            <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
              {settings?.shopName || t('Hardware shop')}
            </Typography.Text>
          )}
        </div>
        <Menu
          mode="inline"
          style={{ borderInlineEnd: 'none' }}
          selectedKeys={[selectedKey(location.pathname)]}
          items={menuItems(isOwner)}
          onClick={(e) => navigate(e.key)}
        />
      </Layout.Sider>
      <Layout>
        <Layout.Header
          style={{
            background: token.colorBgContainer,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            padding: '0 24px',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            height: 52
          }}
        >
          <Space size="large">
            <LanguageSwitch size="small" />
            <Dropdown
              menu={{
                items: [
                  { key: 'pin', icon: <KeyOutlined />, label: t('Change my PIN') },
                  ...(isOwner ? [{ key: 'users', icon: <TeamOutlined />, label: t('Users') }] : []),
                  { type: 'divider' as const },
                  { key: 'logout', icon: <LogoutOutlined />, label: t('Sign out'), danger: true }
                ],
                onClick: ({ key }) => {
                  if (key === 'pin') setPinOpen(true)
                  if (key === 'users') navigate('/settings?tab=users')
                  if (key === 'logout') void logout()
                }
              }}
            >
              <Space style={{ cursor: 'pointer' }}>
                <UserOutlined />
                <Typography.Text strong>{user?.username}</Typography.Text>
                <Tag color={isOwner ? 'purple' : 'cyan'}>{isOwner ? t('Owner') : t('Staff')}</Tag>
              </Space>
            </Dropdown>
          </Space>
        </Layout.Header>
        <Layout.Content style={{ padding: 24, overflow: 'auto' }}>
          <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>
        </Layout.Content>
      </Layout>
      <ChangePinModal open={pinOpen} onClose={() => setPinOpen(false)} />
    </Layout>
  )
}
