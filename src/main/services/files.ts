import { randomBytes, randomUUID } from 'crypto'
import { app, BrowserWindow, dialog, shell, type WebContents } from 'electron'
import { copyFileSync, existsSync, mkdirSync, statSync, unlinkSync } from 'fs'
import { basename, extname, join, normalize, relative, sep } from 'path'
import { AppError, notFound } from '../errors'
import type { PickedFile } from '../../shared/types'
import { tr } from '../language'

/**
 * Attachments (bill scans, receipts, the shop logo) are copied into the app's
 * data folder and stored as a path relative to it, e.g. `attachments/bills/x.pdf`.
 * The renderer never sends file paths: it picks a file through a main-process
 * dialog and gets back a short-lived token.
 */

const MAX_BYTES = 20 * 1024 * 1024
const TOKEN_TTL_MS = 60 * 60 * 1000
const DOCUMENT_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'webp']
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp']

const picked = new Map<string, { path: string; at: number }>()

export type AttachmentFolder = 'bills' | 'receipts' | 'logo'

export async function pickFile(
  sender: WebContents,
  kind: 'document' | 'image'
): Promise<PickedFile | null> {
  const win = BrowserWindow.fromWebContents(sender) ?? undefined
  const extensions = kind === 'image' ? IMAGE_EXT : DOCUMENT_EXT
  const options: Electron.OpenDialogOptions = {
    title: tr(kind === 'image' ? 'Choose an image' : 'Choose a photo or PDF'),
    properties: ['openFile'],
    filters: [{ name: tr(kind === 'image' ? 'Images' : 'Photos and PDFs'), extensions }]
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return null
  const path = result.filePaths[0]
  const ext = extname(path).slice(1).toLowerCase()
  if (!extensions.includes(ext))
    throw new AppError('VALIDATION', 'This file type is not supported.')
  if (statSync(path).size > MAX_BYTES)
    throw new AppError('VALIDATION', 'The file is larger than 20 MB.')
  const token = randomUUID()
  picked.set(token, { path, at: Date.now() })
  for (const [t, v] of picked) if (Date.now() - v.at > TOKEN_TTL_MS) picked.delete(t)
  return { token, fileName: basename(path) }
}

export function dataFolder(): string {
  return app.getPath('userData')
}

/** Copy a picked file into the data folder; returns the stored relative path. */
export function storePickedFile(token: string, folder: AttachmentFolder): string {
  const entry = picked.get(token)
  if (!entry)
    throw new AppError('VALIDATION', 'The chosen file has expired. Please choose it again.')
  picked.delete(token)
  const dir = join(dataFolder(), 'attachments', folder)
  mkdirSync(dir, { recursive: true })
  const ext = extname(entry.path).toLowerCase()
  const name = `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`
  copyFileSync(entry.path, join(dir, name))
  return ['attachments', folder, name].join('/')
}

function resolveStored(relPath: string): string {
  const full = normalize(join(dataFolder(), relPath))
  const rel = relative(dataFolder(), full)
  if (rel.startsWith('..') || rel.includes(`..${sep}`))
    throw new AppError('FORBIDDEN', 'Invalid file path.')
  return full
}

export function removeStoredFile(relPath: string | null | undefined): void {
  if (!relPath) return
  try {
    const full = resolveStored(relPath)
    if (existsSync(full)) unlinkSync(full)
  } catch (err) {
    console.warn('[billwise] could not remove file', relPath, err)
  }
}

export async function openStoredFile(relPath: string | null | undefined): Promise<void> {
  if (!relPath) throw notFound('Attachment')
  const full = resolveStored(relPath)
  if (!existsSync(full)) throw notFound('Attachment file')
  const error = await shell.openPath(full)
  if (error) throw new AppError('INTERNAL', `Could not open the file: ${error}`)
}
