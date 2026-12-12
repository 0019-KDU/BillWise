import { Tag } from 'antd'
import {
  BILL_STATUS_LABELS,
  CHEQUE_STATUS_LABELS,
  type BillStatus,
  type ChequeStatus
} from '@shared/constants'
import { t } from '../i18n'

const BILL_COLORS: Record<BillStatus, string> = {
  unpaid: 'gold',
  partly_paid: 'blue',
  paid: 'green',
  overdue: 'red',
  void: 'default'
}

/** Bill status, plus a red "Overdue" tag when a partly paid bill is past its due date. */
export function BillStatusTag({
  status,
  overdue
}: {
  status: BillStatus
  overdue?: boolean
}): JSX.Element {
  return (
    <>
      <Tag color={BILL_COLORS[status]}>{t(BILL_STATUS_LABELS[status])}</Tag>
      {overdue && status !== 'overdue' && <Tag color={BILL_COLORS.overdue}>{t('Overdue')}</Tag>}
    </>
  )
}

const CHEQUE_COLORS: Record<ChequeStatus, string> = {
  pending: 'gold',
  deposited: 'blue',
  cleared: 'green',
  bounced: 'red',
  cancelled: 'default'
}

export function ChequeStatusTag({ status }: { status: ChequeStatus }): JSX.Element {
  return <Tag color={CHEQUE_COLORS[status]}>{t(CHEQUE_STATUS_LABELS[status])}</Tag>
}
