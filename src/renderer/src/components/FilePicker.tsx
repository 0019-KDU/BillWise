import { PaperClipOutlined, DeleteOutlined } from '@ant-design/icons'
import { App, Button, Space, Typography } from 'antd'
import { api, errorMessage } from '../api'
import { t } from '../i18n'

export interface FileChoice {
  token: string | null
  fileName: string | null
  remove: boolean
}

interface Props {
  value?: FileChoice
  onChange?: (value: FileChoice) => void
  kind?: 'document' | 'image'
  existing?: string | null
  label?: string
}

/** Choose a file through the main process. The form gets a token, never a path. */
export function FilePicker({
  value,
  onChange,
  kind = 'document',
  existing,
  label
}: Props): JSX.Element {
  const { message } = App.useApp()
  const current = value ?? { token: null, fileName: null, remove: false }
  const showExisting = existing && !current.remove && !current.token

  const pick = async (): Promise<void> => {
    try {
      const file = await api.files.pick({ kind })
      if (file) onChange?.({ token: file.token, fileName: file.fileName, remove: false })
    } catch (err) {
      message.error(errorMessage(err))
    }
  }

  return (
    <Space wrap>
      <Button icon={<PaperClipOutlined />} onClick={pick}>
        {label ?? (kind === 'image' ? t('Choose image') : t('Attach photo or PDF'))}
      </Button>
      {current.fileName && <Typography.Text>{current.fileName}</Typography.Text>}
      {showExisting && <Typography.Text type="secondary">{t('File attached')}</Typography.Text>}
      {(current.token || showExisting) && (
        <Button
          size="small"
          type="text"
          danger
          icon={<DeleteOutlined />}
          onClick={() => onChange?.({ token: null, fileName: null, remove: true })}
        >
          {t('Remove')}
        </Button>
      )}
    </Space>
  )
}
