import { PlusOutlined } from '@ant-design/icons'
import { App, Button, Card, Col, Input, Row, Select, Space, Switch, Table, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../../api'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import type { ExpenseCategory } from '@shared/types'
import { t } from '../../i18n'

export function CategoriesSettings(): JSX.Element {
  const { message } = App.useApp()
  const { settings, reload: reloadSettings } = useSettings()
  const { data, loading, reload } = useQuery(
    () => api.settings.categories({ includeInactive: true }),
    []
  )
  const [newName, setNewName] = useState('')
  const [methods, setMethods] = useState<string[]>([])

  useEffect(() => {
    if (settings) setMethods(settings.expensePaymentMethods)
  }, [settings])

  const saveCategory = async (input: {
    id?: number
    name: string
    isActive?: boolean
  }): Promise<void> => {
    try {
      await api.settings.saveCategory(input)
      void reload()
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  const saveMethods = async (): Promise<void> => {
    if (!settings) return
    try {
      await api.settings.update({
        shopName: settings.shopName,
        shopAddress: settings.shopAddress,
        shopPhone: settings.shopPhone,
        shopTaxRegNo: settings.shopTaxRegNo,
        currency: settings.currency,
        decimals: settings.decimals,
        reminderDays: settings.reminderDays,
        salesTaxInclusive: settings.salesTaxInclusive,
        autoBackup: settings.autoBackup,
        expensePaymentMethods: methods
      })
      await reloadSettings()
      message.success(t('Payment methods saved.'))
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  return (
    <Row gutter={16}>
      <Col span={14}>
        <Card title={t('Expense categories')}>
          <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
            <Input
              placeholder={t('New category name')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Button
              type="primary"
              icon={<PlusOutlined />}
              disabled={!newName.trim()}
              onClick={async () => {
                await saveCategory({ name: newName.trim() })
                setNewName('')
              }}
            >
              {t('Add')}
            </Button>
          </Space.Compact>
          <Table<ExpenseCategory>
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={data}
            pagination={false}
            columns={[
              {
                title: t('Name'),
                dataIndex: 'name',
                render: (v, c) => (
                  <Typography.Text
                    editable={{
                      onChange: (name) =>
                        name.trim() && name !== v && saveCategory({ id: c.id, name: name.trim() })
                    }}
                  >
                    {v}
                  </Typography.Text>
                )
              },
              {
                title: t('In use'),
                dataIndex: 'isActive',
                width: 100,
                render: (v, c) => (
                  <Switch
                    size="small"
                    checked={v}
                    onChange={(isActive) => saveCategory({ id: c.id, name: c.name, isActive })}
                  />
                )
              }
            ]}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
            {t('Turning a category off hides it from new expenses; old expenses keep it.')}
          </Typography.Paragraph>
        </Card>
      </Col>
      <Col span={10}>
        <Card title={t('Expense payment methods')}>
          <Select
            mode="tags"
            style={{ width: '100%', marginBottom: 16 }}
            value={methods}
            onChange={setMethods}
            tokenSeparators={[',']}
            placeholder={t('Type a method and press Enter')}
          />
          <Button type="primary" onClick={saveMethods} disabled={!methods.length}>
            {t('Save methods')}
          </Button>
          <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
            {t(
              'Bill payments always use Cash, Bank transfer or Cheque, because cheques are tracked.'
            )}
          </Typography.Paragraph>
        </Card>
      </Col>
    </Row>
  )
}
