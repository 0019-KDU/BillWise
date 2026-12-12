import { closeSync, openSync, readSync, statSync, writeSync } from 'fs'
import { crc32, deflateRawSync, inflateRawSync } from 'zlib'

/**
 * A small ZIP reader and writer for backups, using only Node's zlib. Backups are
 * standard .zip files, so the shop can open one in Windows Explorer to check it.
 * Limits of the classic ZIP format: each file and the whole archive under 4 GB,
 * at most 65,535 files. Writing stops with a clear error past those limits.
 */

const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const END_SIG = 0x06054b50
const UTF8_FLAG = 0x0800
const MAX_32 = 0xffffffff
const MAX_ENTRIES = 0xffff

export interface ZipEntry {
  name: string
  method: number
  crc: number
  compressedSize: number
  size: number
  localOffset: number
}

function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  }
}

function tooLarge(): Error {
  return new Error('The backup is larger than 4 GB, which the backup format cannot hold.')
}

export class ZipWriter {
  private fd: number
  private offset = 0
  private entries: Array<ZipEntry & { time: number; date: number }> = []
  private closed = false

  constructor(path: string) {
    this.fd = openSync(path, 'w')
  }

  private write(buf: Buffer): void {
    let done = 0
    while (done < buf.length) done += writeSync(this.fd, buf, done, buf.length - done)
    this.offset += buf.length
  }

  /** Add one file. `compress` deflates it; scans and photos are already compressed, so store them. */
  add(name: string, data: Buffer, compress: boolean, modified = new Date()): void {
    if (this.entries.length >= MAX_ENTRIES) throw new Error('The backup has too many files.')
    if (data.length >= MAX_32) throw tooLarge()
    const nameBuf = Buffer.from(name.replace(/\\/g, '/'), 'utf8')
    const body = compress ? deflateRawSync(data, { level: 6 }) : data
    const method = compress ? 8 : 0
    const crc = crc32(data) >>> 0
    const { time, date } = dosDateTime(modified)
    if (this.offset + 30 + nameBuf.length + body.length >= MAX_32) throw tooLarge()

    const header = Buffer.alloc(30)
    header.writeUInt32LE(LOCAL_SIG, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(UTF8_FLAG, 6)
    header.writeUInt16LE(method, 8)
    header.writeUInt16LE(time, 10)
    header.writeUInt16LE(date, 12)
    header.writeUInt32LE(crc, 14)
    header.writeUInt32LE(body.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(nameBuf.length, 26)
    header.writeUInt16LE(0, 28)

    const localOffset = this.offset
    this.write(header)
    this.write(nameBuf)
    this.write(body)
    this.entries.push({
      name: nameBuf.toString('utf8'),
      method,
      crc,
      compressedSize: body.length,
      size: data.length,
      localOffset,
      time,
      date
    })
  }

  /** Write the directory at the end of the file and close it. */
  close(): void {
    if (this.closed) return
    const start = this.offset
    for (const e of this.entries) {
      const nameBuf = Buffer.from(e.name, 'utf8')
      const c = Buffer.alloc(46)
      c.writeUInt32LE(CENTRAL_SIG, 0)
      c.writeUInt16LE(20, 4)
      c.writeUInt16LE(20, 6)
      c.writeUInt16LE(UTF8_FLAG, 8)
      c.writeUInt16LE(e.method, 10)
      c.writeUInt16LE(e.time, 12)
      c.writeUInt16LE(e.date, 14)
      c.writeUInt32LE(e.crc, 16)
      c.writeUInt32LE(e.compressedSize, 20)
      c.writeUInt32LE(e.size, 24)
      c.writeUInt16LE(nameBuf.length, 28)
      c.writeUInt32LE(e.localOffset, 42)
      this.write(c)
      this.write(nameBuf)
    }
    const size = this.offset - start
    if (this.offset >= MAX_32) throw tooLarge()
    const end = Buffer.alloc(22)
    end.writeUInt32LE(END_SIG, 0)
    end.writeUInt16LE(this.entries.length, 8)
    end.writeUInt16LE(this.entries.length, 10)
    end.writeUInt32LE(size, 12)
    end.writeUInt32LE(start, 16)
    this.write(end)
    closeSync(this.fd)
    this.closed = true
  }

  /** Close without finishing, after an error. The caller deletes the file. */
  abort(): void {
    if (!this.closed) closeSync(this.fd)
    this.closed = true
  }
}

function readAt(fd: number, position: number, length: number): Buffer {
  const buf = Buffer.alloc(length)
  let done = 0
  while (done < length) {
    const n = readSync(fd, buf, done, length - done, position + done)
    if (n === 0) throw new Error('The backup file is cut short.')
    done += n
  }
  return buf
}

/** List the files in a ZIP. Throws if the file is not a readable ZIP. */
export function readZipEntries(path: string): ZipEntry[] {
  const fileSize = statSync(path).size
  if (fileSize < 22) throw new Error('This is not a backup file.')
  const fd = openSync(path, 'r')
  try {
    const tailLength = Math.min(fileSize, 22 + 0xffff)
    const tail = readAt(fd, fileSize - tailLength, tailLength)
    let endAt = -1
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === END_SIG) {
        endAt = i
        break
      }
    }
    if (endAt < 0) throw new Error('This is not a backup file.')
    const count = tail.readUInt16LE(endAt + 10)
    const cdSize = tail.readUInt32LE(endAt + 12)
    const cdOffset = tail.readUInt32LE(endAt + 16)
    if (cdOffset + cdSize > fileSize) throw new Error('The backup file is damaged.')
    const cd = readAt(fd, cdOffset, cdSize)
    const entries: ZipEntry[] = []
    let p = 0
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== CENTRAL_SIG) {
        throw new Error('The backup file is damaged.')
      }
      const nameLength = cd.readUInt16LE(p + 28)
      const extraLength = cd.readUInt16LE(p + 30)
      const commentLength = cd.readUInt16LE(p + 32)
      entries.push({
        method: cd.readUInt16LE(p + 10),
        crc: cd.readUInt32LE(p + 16),
        compressedSize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24),
        localOffset: cd.readUInt32LE(p + 42),
        name: cd.toString('utf8', p + 46, p + 46 + nameLength)
      })
      p += 46 + nameLength + extraLength + commentLength
    }
    return entries
  } finally {
    closeSync(fd)
  }
}

/** Read one file out of a ZIP and check its checksum. */
export function readZipEntry(path: string, entry: ZipEntry): Buffer {
  const fd = openSync(path, 'r')
  try {
    const header = readAt(fd, entry.localOffset, 30)
    if (header.readUInt32LE(0) !== LOCAL_SIG) throw new Error('The backup file is damaged.')
    const dataStart = entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28)
    const body = readAt(fd, dataStart, entry.compressedSize)
    let data: Buffer
    if (entry.method === 0) data = body
    else if (entry.method === 8) data = inflateRawSync(body)
    else throw new Error(`The backup uses an unsupported compression (${entry.method}).`)
    if (data.length !== entry.size || crc32(data) >>> 0 !== entry.crc) {
      throw new Error(`The file ${entry.name} in the backup is damaged.`)
    }
    return data
  } finally {
    closeSync(fd)
  }
}
