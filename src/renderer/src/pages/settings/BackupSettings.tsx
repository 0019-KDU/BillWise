import { CloudUploadOutlined, FolderOpenOutlined, HistoryOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Modal,
  Space,
  Switch,
  Table,
  Typography
} from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { api, errorMessage } from '../../api'
import { useSettings } from '../../context/SettingsContext'
import { useQuery } from '../../hooks/useQuery'
import type { BackupInfo } from '@shared/types'

const size = (bytes: number): string =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`

export function BackupSettings(): JSX.Element {
  const { message, modal } = App.useApp()
  const { settings, reload: reloadSettings } = useSettings()
  const { data, loading, reload } = useQuery(() => api.backup.status(), [])
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await work()
    } catch (err) {
      message.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const setAuto = (autoBackup: boolean): Promise<void> =>
    run(async () => {
      if (!settings) return
      const { logoPath: _l, backupFolder: _b, ...rest } = settings
      void _l
      void _b
      await api.settings.update({ ...rest, autoBackup })
      await reloadSettings()
      await reload()
    })

  const restore = (): void => {
    modal.confirm({
      title: 'Restore from a backup?',
      content: (
        <>
          <p>Everything entered since that backup will be replaced by the backup's data.</p>
          <p>BillWise saves a copy of the current data first, then restarts.</p>
        </>
      ),
      okText: 'Choose backup file',
      okButtonProps: { danger: true },
      onOk: () =>
        run(async () => {
          const res = await api.backup.restore()
          if (res.restored) {
            Modal.info({
              title: 'Restored',
              content: 'BillWise is restarting with the restored data.'
            })
          }
        })
    })
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card title="Backup">
        <Descriptions column={1} size="small" style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Database">{data?.databasePath}</Descriptions.Item>
          <Descriptions.Item label="Backup folder">
            <Typography.Text code>{data?.folder}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="Back up when the app closes">
            <Switch checked={data?.autoBackup} loading={busy} onChange={setAuto} />
            <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
              Keeps the last 30 automatic copies.
            </Typography.Text>
          </Descriptions.Item>
        </Descriptions>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Pick a USB drive or a Google Drive synced folder so a copy lives off this PC. Backups hold the database; scans and receipts stay in the data folder."
        />
        <Space>
          <Button
            type="primary"
            icon={<CloudUploadOutlined />}
            loading={busy}
            onClick={() =>
              run(async () => {
                const b = await api.backup.backupNow()
                if (b) message.success(`Backup saved: ${b.fileName}`)
                await reload()
              })
            }
          >
            Back up now
          </Button>
          <Button
            icon={<FolderOpenOutlined />}
            onClick={() =>
              run(async () => {
                const folder = await api.backup.chooseFolder()
                if (folder) message.success('Backup folder changed.')
                await reload()
              })
            }
          >
            Change backup folder
          </Button>
          <Button danger icon={<HistoryOutlined />} onClick={restore}>
            Restore from backup…
          </Button>
        </Space>
      </Card>
      <Card title="Backups in this folder">
        <Table<BackupInfo>
          rowKey="path"
          size="small"
          loading={loading}
          dataSource={data?.backups}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            { title: 'File', dataIndex: 'fileName' },
            {
              title: 'Saved',
              dataIndex: 'modifiedAt',
              render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm')
            },
            { title: 'Size', dataIndex: 'size', align: 'right', render: size }
          ]}
        />
      </Card>
    </Space>
  )
}
