import { DatePicker, InputNumber } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { fromCents, toCents, type Cents } from '@shared/money'
import { useSettings } from '../context/SettingsContext'

/**
 * Form controls that keep the stored formats: money in whole cents and dates as `YYYY-MM-DD`.
 * Use them inside <Form.Item>, which passes `value` and `onChange`.
 */

interface MoneyInputProps {
  value?: Cents | null
  onChange?: (value: Cents | null) => void
  disabled?: boolean
  placeholder?: string
  autoFocus?: boolean
  allowEmpty?: boolean
}

export function MoneyInput({
  value,
  onChange,
  disabled,
  placeholder,
  autoFocus
}: MoneyInputProps): JSX.Element {
  const { currency, settings } = useSettings()
  // Follow the "Decimals shown" setting, but never hide cents an amount already has:
  // rounding it on screen would change the saved value on the next save.
  const decimals = settings?.decimals ?? 2
  const precision = value !== null && value !== undefined && value % 100 !== 0 ? 2 : decimals
  return (
    <InputNumber<number>
      style={{ width: '100%' }}
      min={0}
      precision={precision}
      step={100}
      prefix={currency}
      placeholder={placeholder ?? (decimals ? '0.00' : '0')}
      disabled={disabled}
      autoFocus={autoFocus}
      value={value === null || value === undefined ? null : fromCents(value)}
      formatter={(v) =>
        v === undefined || v === null || `${v}` === ''
          ? ''
          : `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      }
      // Return the cleaned text, not Number(...): Number('') is 0, which would put a "0" back
      // into a field the user just cleared, so typing "100" would become "1000".
      parser={(v) => (v ?? '').replace(/,/g, '') as unknown as number}
      onChange={(v) => onChange?.(v === null || v === undefined ? null : toCents(v))}
    />
  )
}

interface DateInputProps {
  value?: string | null
  onChange?: (value: string | null) => void
  disabled?: boolean
  allowClear?: boolean
  disabledDate?: (d: Dayjs) => boolean
}

export function DateInput({
  value,
  onChange,
  disabled,
  allowClear = false,
  disabledDate
}: DateInputProps): JSX.Element {
  return (
    <DatePicker
      style={{ width: '100%' }}
      format="DD/MM/YYYY"
      value={value ? dayjs(value) : null}
      disabled={disabled}
      allowClear={allowClear}
      disabledDate={disabledDate}
      onChange={(d) => onChange?.(d ? d.format('YYYY-MM-DD') : null)}
    />
  )
}

interface MonthInputProps {
  value?: string | null
  onChange?: (value: string) => void
}

export function MonthInput({ value, onChange }: MonthInputProps): JSX.Element {
  return (
    <DatePicker
      picker="month"
      format="MMMM YYYY"
      style={{ width: 170 }}
      allowClear={false}
      value={value ? dayjs(`${value}-01`) : null}
      onChange={(d) => d && onChange?.(d.format('YYYY-MM'))}
    />
  )
}

interface RangeInputProps {
  value: { from: string; to: string }
  onChange: (value: { from: string; to: string }) => void
}

export function DateRangeInput({ value, onChange }: RangeInputProps): JSX.Element {
  return (
    <DatePicker.RangePicker
      format="DD/MM/YYYY"
      allowClear={false}
      value={[dayjs(value.from), dayjs(value.to)]}
      onChange={(r) => {
        if (r && r[0] && r[1])
          onChange({ from: r[0].format('YYYY-MM-DD'), to: r[1].format('YYYY-MM-DD') })
      }}
    />
  )
}
