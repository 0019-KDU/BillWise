import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type IpcMainEvent,
  type WebContents
} from 'electron'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { AppError } from '../errors'
import { DEV_TOOLS, hardenWindow, loadRenderer, PRELOAD_PATH } from '../window'
import { getSupplier } from './suppliers'
import { IPC_PRINT_READY } from '../../shared/ipc'
import type { ReportKind } from '../../shared/api'
import { todayIso } from '../../shared/dates'
import { tr } from '../language'

/**
 * PDF export: open a hidden window on the print-styled React report page, wait
 * until it says it has rendered its data, then print it to an A4 PDF with page
 * numbers in the footer, saved where the user chooses.
 */

const READY_TIMEOUT_MS = 30_000
const exported = new Set<string>()

const FOOTER = `
<div style="width:100%; font-size:8px; color:#666; padding:0 12mm; display:flex; justify-content:space-between; font-family:Segoe UI, Arial, sans-serif;">
  <span>BillWise</span>
  <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
</div>`

function defaultFileName(report: ReportKind, params: Record<string, string>): string {
  switch (report) {
    case 'monthly':
      return `BillWise-monthly-report-${params.month ?? todayIso().slice(0, 7)}.pdf`
    case 'supplier-statement': {
      let name = 'supplier'
      try {
        name = getSupplier(Number(params.supplierId)).name.replace(/[^\w-]+/g, '-')
      } catch {
        // keep the generic name
      }
      return `BillWise-statement-${name}-${params.from}-to-${params.to}.pdf`
    }
    case 'outstanding':
      return `BillWise-outstanding-bills-${todayIso()}.pdf`
    case 'cheque-register':
      return `BillWise-cheque-register-${params.from}-to-${params.to}.pdf`
    case 'profit-loss':
      return `BillWise-profit-and-loss-${params.from}-to-${params.to}.pdf`
  }
}

function waitForReady(win: BrowserWindow): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      reject(new AppError('INTERNAL', 'The report took too long to prepare.'))
    }, READY_TIMEOUT_MS)
    const onReady = (event: IpcMainEvent, payload: { ok: boolean; message?: string }): void => {
      if (event.sender.id !== win.webContents.id) return
      cleanup()
      if (payload?.ok) resolve()
      else reject(new AppError('INTERNAL', payload?.message || 'The report could not be prepared.'))
    }
    const onGone = (): void => {
      cleanup()
      reject(new AppError('INTERNAL', 'The report window closed unexpectedly.'))
    }
    const cleanup = (): void => {
      clearTimeout(timer)
      ipcMain.removeListener(IPC_PRINT_READY, onReady)
      win.webContents.removeListener('render-process-gone', onGone)
    }
    ipcMain.on(IPC_PRINT_READY, onReady)
    win.webContents.once('render-process-gone', onGone)
  })
}

export async function exportReportPdf(
  sender: WebContents,
  report: ReportKind,
  params: Record<string, string>
): Promise<{ saved: boolean; path?: string }> {
  const parent = BrowserWindow.fromWebContents(sender) ?? undefined
  const options: Electron.SaveDialogOptions = {
    title: tr('Save PDF report'),
    defaultPath: join(app.getPath('documents'), defaultFileName(report, params)),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  }
  const target = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)
  if (target.canceled || !target.filePath) return { saved: false }

  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: DEV_TOOLS
    }
  })
  hardenWindow(win)
  try {
    const ready = waitForReady(win)
    const query = new URLSearchParams(params).toString()
    await loadRenderer(win, `/print/${report}${query ? `?${query}` : ''}`)
    await ready
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: FOOTER,
      margins: { top: 0.5, bottom: 0.6, left: 0.45, right: 0.45 }
    })
    let path = target.filePath
    if (!path.toLowerCase().endsWith('.pdf')) path += '.pdf'
    writeFileSync(path, pdf)
    exported.add(path)
    return { saved: true, path }
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

export async function openExportedPdf(path: string): Promise<void> {
  if (!exported.has(path))
    throw new AppError('FORBIDDEN', 'Only PDFs exported in this session can be opened here.')
  const error = await shell.openPath(path)
  if (error) throw new AppError('INTERNAL', `Could not open the PDF: ${error}`)
}
