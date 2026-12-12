import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

/**
 * Render build/icon.svg to build/icon.ico (16 to 256 px, PNG-compressed entries)
 * and build/icon.png. Run with `npm run icon` after changing the SVG.
 */

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const root = process.cwd()

/** Draw the SVG once at 256 px in a hidden window; smaller sizes are scaled from it. */
async function render(svg: string): Promise<Electron.NativeImage> {
  const win = new BrowserWindow({
    show: false,
    width: 256,
    height: 256,
    useContentSize: true,
    transparent: true,
    frame: false,
    webPreferences: { offscreen: true }
  })
  const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`
  await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString('base64')}`)
  await new Promise((r) => setTimeout(r, 500))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 })
  win.destroy()
  return image
}

/** ICO container with PNG images inside (supported since Windows Vista). */
function ico(images: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries: Buffer[] = []
  let offset = 6 + 16 * images.length
  for (const { size, png } of images) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(png.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += png.length
    entries.push(e)
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)])
}

app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    const svg = readFileSync(join(root, 'build', 'icon.svg'), 'utf8')
    const full = await render(svg)
    const images = SIZES.map((size) => ({
      size,
      png: full.resize({ width: size, height: size, quality: 'best' }).toPNG()
    }))
    writeFileSync(join(root, 'build', 'icon.ico'), ico(images))
    writeFileSync(join(root, 'build', 'icon.png'), images[images.length - 1].png)
    console.log(`Wrote build/icon.ico (${SIZES.join(', ')} px) and build/icon.png`)
    app.exit(0)
  })
  .catch((err) => {
    console.error(err)
    app.exit(1)
  })
