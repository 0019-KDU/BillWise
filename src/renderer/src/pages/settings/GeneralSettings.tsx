import {
  App,
  Button,
  Card,
  Col,
  Form,
  Image,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch
} from 'antd'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import { settingsInput, type SettingsInput } from '@shared/schemas'

export function GeneralSettings(): JSX.Element {
  const { settings, reload } = useSettings()
  const { message } = App.useApp()
  const [form] = Form.useForm<SettingsInput>()
  const [busy, setBusy] = useState(false)
  const logo = useQuery(() => api.settings.logoDataUrl(), [settings?.logoPath])

  useEffect(() => {
    if (settings) form.setFieldsValue(settings)
  }, [settings, form])

  const save = async (): Promise<void> => {
    if (!settings) return
    const v = await form.validateFields()
    const payload: SettingsInput = {
      shopName: v.shopName,
      shopAddress: v.shopAddress ?? '',
      shopPhone: v.shopPhone ?? '',
      shopTaxRegNo: v.shopTaxRegNo ?? '',
      currency: v.currency,
      decimals: v.decimals,
      reminderDays: v.reminderDays,
      salesTaxInclusive: v.salesTaxInclusive,
      expensePaymentMethods: settings.expensePaymentMethods,
      autoBackup: settings.autoBackup
    }
    if (!checkWith(settingsInput, payload, form, message)) return
    setBusy(true)
    try {
      await api.settings.update(payload)
      await reload()
      message.success('Settings saved.')
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  const changeLogo = async (remove: boolean): Promise<void> => {
    try {
      if (remove) {
        await api.settings.setLogo({ token: null })
      } else {
        const file = await api.files.pick({ kind: 'image' })
        if (!file) return
        await api.settings.setLogo({ token: file.token })
      }
      await reload()
      message.success(remove ? 'Logo removed.' : 'Logo updated.')
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  return (
    <Form form={form} layout="vertical">
      <Row gutter={16}>
        <Col span={14}>
          <Card title="Shop profile" style={{ marginBottom: 16 }}>
            <Form.Item name="shopName" label="Shop name" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="shopAddress" label="Address">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="shopPhone" label="Phone">
                  <Input />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="shopTaxRegNo" label="Tax registration number">
                  <Input />
                </Form.Item>
              </Col>
            </Row>
          </Card>
        </Col>
        <Col span={10}>
          <Card title="Logo (printed on PDF reports)" style={{ marginBottom: 16 }}>
            <Space direction="vertical">
              {logo.data ? (
                <Image src={logo.data} alt="Shop logo" height={96} preview={false} />
              ) : (
                <div style={{ color: '#999' }}>No logo yet</div>
              )}
              <Space>
                <Button onClick={() => changeLogo(false)}>Choose image</Button>
                {logo.data && (
                  <Button danger onClick={() => changeLogo(true)}>
                    Remove
                  </Button>
                )}
              </Space>
            </Space>
          </Card>
        </Col>
      </Row>
      <Card title="Money, tax and reminders" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col span={6}>
            <Form.Item name="currency" label="Currency" rules={[{ required: true }]}>
              <Input maxLength={10} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="decimals" label="Decimals shown">
              <Select
                options={[
                  { value: 2, label: '2 (1,250.50)' },
                  { value: 0, label: '0 (1,251)' }
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              name="reminderDays"
              label="Reminder window"
              tooltip="How many days ahead the dashboard shows bills and cheques"
            >
              <InputNumber min={1} max={60} addonAfter="days" style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              name="salesTaxInclusive"
              label="Sales prices include tax"
              valuePropName="checked"
              tooltip="On: tax is taken out of the day's total. Off: tax is added on top of it."
            >
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>
      <Button type="primary" loading={busy} onClick={save}>
        Save settings
      </Button>
    </Form>
  )
}
