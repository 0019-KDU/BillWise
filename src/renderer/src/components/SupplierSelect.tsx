import { Select } from 'antd'
import { api } from '../api'
import { useQuery } from '../hooks/useQuery'
import type { Supplier } from '@shared/types'
import { t } from '../i18n'

interface Props {
  value?: number | null
  onChange?: (value: number | null, supplier?: Supplier) => void
  includeInactive?: boolean
  allowClear?: boolean
  placeholder?: string
  style?: React.CSSProperties
}

export function SupplierSelect({
  value,
  onChange,
  includeInactive,
  allowClear,
  placeholder,
  style
}: Props): JSX.Element {
  const { data, loading } = useQuery(
    () => api.suppliers.list({ includeInactive }),
    [includeInactive]
  )
  return (
    <Select
      showSearch
      allowClear={allowClear}
      loading={loading}
      placeholder={placeholder ?? t('Choose a supplier')}
      style={style ?? { width: '100%' }}
      optionFilterProp="label"
      value={value ?? undefined}
      options={(data ?? []).map((s) => ({
        value: s.id,
        label: s.isActive ? s.name : t('{name} (inactive)', { name: s.name })
      }))}
      onChange={(v?: number) =>
        onChange?.(
          v ?? null,
          data?.find((s) => s.id === v)
        )
      }
    />
  )
}
