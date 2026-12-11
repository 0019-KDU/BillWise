import { z } from 'zod'
import { action, route, type RouteMap } from '../router'
import * as reports from '../../services/reports'
import { profitAndLoss } from '../../services/figures'
import { exportReportPdf, openExportedPdf } from '../../services/pdf'
import * as S from '../../../shared/schemas'
import { REPORT_KINDS, type ReportsApi } from '../../../shared/api'

export const reportsRoutes: RouteMap<ReportsApi> = {
  monthly: route('owner', S.monthInput, (input) => reports.monthlyReport(input.month)),
  supplierStatement: route('owner', S.supplierStatementInput, (input) =>
    reports.supplierStatement(input.supplierId, input.from, input.to)
  ),
  outstanding: action('owner', () => reports.outstandingBills()),
  chequeRegister: route('owner', S.dateRange, (input) =>
    reports.chequeRegister(input.from, input.to)
  ),
  profitAndLoss: route('owner', S.dateRange, (input) => profitAndLoss(input.from, input.to)),
  exportPdf: route(
    'owner',
    z.object({
      report: z.enum(REPORT_KINDS),
      params: z.record(z.string().max(40), z.string().max(100))
    }),
    (input, ctx) => exportReportPdf(ctx.sender, input.report, input.params)
  ),
  openExported: route('owner', z.object({ path: z.string().max(1000) }), (input) =>
    openExportedPdf(input.path)
  )
}
