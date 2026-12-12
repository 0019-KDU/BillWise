import { PlusOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table
} from 'antd'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../../api'
import { checkWith, showFormError } from '../../components/forms'
import { DateInput } from '../../components/inputs'
import { useQuery } from '../../hooks/useQuery'
import { formatDate, todayIso } from '@shared/dates'
import { taxRateInput } from '@shared/schemas'
import type { TaxRate } from '@shared/types'

/** Rates are kept with start dates so old months still calculate with the rate that applied then. */
export function TaxRatesSettings(): JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [editing, setEditing] = useState<TaxRate | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const { data, loading, reload } = useQuery(() => api.settings.taxRates(), [])

  const open = (rate: TaxRate | null): void => setEditing(rate)

  // Fill the form once the modal (and its Form) is mounted.
  useEffect(() => {
    if (editing === undefined) return
    form.resetFields()
    form.setFieldsValue(editing ?? { name: data?.[0]?.name ?? 'VAT', effectiveFrom: todayIso() })
  }, [editing, form])

  const save = async (): Promise<void> => {
    const v = await form.validateFields()
    const payload = {
      id: editing?.id,
      name: v.name,
      ratePercent: v.ratePercent,
      effectiveFrom: v.effectiveFrom
    }
    if (!checkWith(taxRateInput, payload, form, message)) return
    setBusy(true)
    try {
      await api.settings.saveTaxRate(payload)
      message.success('Tax rate saved.')
      setEditing(undefined)
      void reload()
    } catch (err) {
      showFormError(form, err, message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Tax rates"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
          Add rate
        </Button>
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="When the rate changes, add a new rate with the date it starts. Do not edit the old one: past months keep using the rate that applied then."
      />
      <Table<TaxRate>
        rowKey="id"
        loading={loading}
        dataSource={data}
        pagination={false}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          { title: 'Rate', dataIndex: 'ratePercent', render: (v) => `${v}%` },
          { title: 'Starts on', dataIndex: 'effectiveFrom', render: (v) => formatDate(v) },
          {
            title: '',
            key: 'a',
            width: 160,
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => open(r)}>
                  Edit
                </Button>
                <Popconfirm
                  title="Delete this rate?"
                  onConfirm={() =>
                    api.settings
                      .deleteTaxRate({ id: r.id })
                      .then(() => reload())
                      .catch((e) => message.error(errorMessage(e)))
                  }
                >
                  <Button size="small" danger>
                    Delete
                  </Button>
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />
      <Modal
        title={editing ? 'Edit tax rate' : 'Add tax rate'}
        open={editing !== undefined}
        onOk={save}
        onCancel={() => setEditing(undefined)}
        okButtonProps={{ loading: busy }}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Name" rules={[{ required: true }]}>
            <Input placeholder="e.g. VAT" />
          </Form.Item>
          <Form.Item name="ratePercent" label="Rate" rules={[{ required: true }]}>
            <InputNumber min={0} max={100} step={0.5} suffix="%" style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="effectiveFrom" label="Starts on" rules={[{ required: true }]}>
            <DateInput />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
