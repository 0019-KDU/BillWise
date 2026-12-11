import { Where } from '../db/query'
import { scalar } from '../db/query'
import { queryBills } from './bills'
import { queryCheques } from './cheques'
import { getSettings } from './settings'
import {
  billsPaidTotal,
  dailySalesSeries,
  expensesTotal,
  profitAndLoss,
  salesTotal
} from './figures'
import { addDays, currentMonth, eachDay, todayIso } from '../../shared/dates'
import type { DashboardData } from '../../shared/types'

export function dashboardData(): DashboardData {
  const today = todayIso()
  const reminderDays = getSettings().reminderDays
  const horizon = addDays(today, reminderDays)
  const month = currentMonth()
  const monthStart = `${month}-01`
  const pl = profitAndLoss(monthStart, today)
  const chartFrom = addDays(today, -29)

  return {
    today,
    reminderDays,
    todaySales: salesTotal(today, today),
    todayExpenses: expensesTotal(today, today),
    totalUnpaid: scalar(
      'SELECT COALESCE(SUM(balance), 0) FROM v_bills WHERE is_void = 0 AND balance > 0'
    ),
    overdueAmount: scalar('SELECT COALESCE(SUM(balance), 0) FROM v_bills WHERE is_overdue = 1'),
    dueSoon: queryBills(
      new Where().add('is_void = 0 AND balance > 0 AND due_date BETWEEN @today AND @horizon', {
        today,
        horizon
      })
    ),
    overdue: queryBills(new Where().add('is_overdue = 1')),
    chequesToDeposit: queryCheques(
      new Where().add(
        `c.direction = 'received' AND c.status = 'pending' AND c.cheque_date <= @today`,
        { today }
      )
    ),
    chequesToFund: queryCheques(
      new Where().add(
        `c.direction = 'issued' AND c.status = 'pending' AND c.cheque_date <= @horizon`,
        {
          horizon
        }
      )
    ),
    month: {
      month,
      sales: pl.sales,
      expenses: pl.expenses,
      billsPaid: billsPaidTotal(monthStart, today),
      netProfit: pl.netProfit
    },
    salesChart: dailySalesSeries(chartFrom, today, eachDay(chartFrom, today))
  }
}
