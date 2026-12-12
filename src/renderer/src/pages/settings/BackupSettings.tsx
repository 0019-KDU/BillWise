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
import { t } from '../../i18n'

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
      title: t('Restore from a backup?'),
      content: (
        <>
          <p>{t("Everything entered since that backup will be replaced by the backup's data.")}</p>
          <p>
            {t(
              'BillWise checks the backup, saves a full copy of the current data first, then restarts. If anything fails, your current data is left as it is.'
            )}
          </p>
        </>
      ),
      okText: t('Choose backup file'),
      okButtonProps: { danger: true },
      onOk: () =>
        run(async () => {
          const res = await api.backup.restore()
          if (res.restored) {
            Modal.info({
              title: t('Restored'),
              content: res.missingFiles
                ? t(
                    'BillWise is restarting with the restored data. {count} scan(s) or receipt(s) were not in this backup and cannot be opened.',
                    { count: res.missingFiles }
                  )
                : t('BillWise is restarting with the restored data.')
            })
          }
        })
    })
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card title={t('Backup')}>
        <Descriptions column={1} size="small" style={{ marginBottom: 16 }}>
          <Descriptions.Item label={t('Database')}>{data?.databasePath}</Descriptions.Item>
          <Descriptions.Item label={t('Backup folder')}>
            <Typography.Text code>{data?.folder}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label={t('Back up when the app closes')}>
            <Switch checked={data?.autoBackup} loading={busy} onChange={setAuto} />
            <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
              {t('Keeps the last 30 automatic copies.')}
            </Typography.Text>
          </Descriptions.Item>
        </Descriptions>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={t(
            'Pick a USB drive or a Google Drive synced folder so a copy lives off this PC. Each backup is one .zip file with all your data: the database, bill scans, receipts and the logo. Every backup is checked after it is written.'
          )}
        />
        <Space>
          <Button
            type="primary"
            icon={<CloudUploadOutlined />}
            loading={busy}
            onClick={() =>
              run(async () => {
                const b = await api.backup.backupNow()
                if (b) message.success(t('Backup saved: {file}', { file: b.fileName }))
                await reload()
              })
            }
          >
            {t('Back up now')}
          </Button>
          <Button
            icon={<FolderOpenOutlined />}
            onClick={() =>
              run(async () => {
                const folder = await api.backup.chooseFolder()
                if (folder) message.success(t('Backup folder changed.'))
                await reload()
              })
            }
          >
            {t('Change backup folder')}
          </Button>
          <Button danger icon={<HistoryOutlined />} onClick={restore}>
            {t('Restore from backup…')}
          </Button>
        </Space>
      </Card>
      <Card title={t('Backups in this folder')}>
        <Table<BackupInfo>
          rowKey="path"
          size="small"
          loading={loading}
          dataSource={data?.backups}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            { title: t('File'), dataIndex: 'fileName' },
            {
              title: t('Saved'),
              dataIndex: 'modifiedAt',
              render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm')
            },
            { title: t('Size'), dataIndex: 'size', align: 'right', render: size }
          ]}
        />
      </Card>
    </Space>
  )
}
