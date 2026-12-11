import { Typography } from 'antd'
import { useSettings } from '../context/SettingsContext'
import type { Cents } from '@shared/money'

interface Props {
  value: Cents | null | undefined
  strong?: boolean
  danger?: boolean
  noCurrency?: boolean
}

/** Show an amount stored in cents using the shop's currency and decimals. */
export function Money({ value, strong, danger, noCurrency }: Props): JSX.Element {
  const { money } = useSettings()
  return (
    <Typography.Text
      strong={strong}
      type={danger || (value ?? 0) < 0 ? 'danger' : undefined}
      style={{ whiteSpace: 'nowrap' }}
    >
      {money(value, !noCurrency)}
    </Typography.Text>
  )
}
