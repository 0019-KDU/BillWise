import { Typography } from 'antd'
import logo from '../assets/aetheron-works.png'
import { t } from '../i18n'

export const COMPANY = 'Aetheron Works'

/** "Built by Aetheron Works" with the company logo, for the sign-in, setup and About screens. */
export function MadeBy({ size = 20 }: { size?: number }): JSX.Element {
  return (
    <span className="made-by">
      <img src={logo} alt="" height={size} />
      <Typography.Text type="secondary">
        {t('Built by {company}', { company: COMPANY })}
      </Typography.Text>
    </span>
  )
}
