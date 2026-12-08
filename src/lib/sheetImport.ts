import Papa from 'papaparse'
import { guessCategory } from './categories'
import { toISO } from './format'

/**
 * Import a spreadsheet into the ledger: CSV (any delimiter) or Excel .xlsx. The .xlsx reader is a
 * small one written here (an .xlsx file is a zip of XML), so nothing extra is downloaded or loaded.
 */

export type Grid = string[][]

// ---------- .xlsx ----------

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw')
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

/** The files inside a zip, by name. Only what an .xlsx needs: stored or deflated entries. */
export async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Record<string, string>> {
  const v = new DataView(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('That file isn’t a readable Excel file.')
  const count = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  const out: Record<string, string> = {}
  const dec = new TextDecoder()
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const method = v.getUint16(p + 10, true)
    const size = v.getUint32(p + 20, true)
    const nameLen = v.getUint16(p + 28, true)
    const extraLen = v.getUint16(p + 30, true)
    const commentLen = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (!want(name)) continue
    const lNameLen = v.getUint16(local + 26, true)
    const lExtraLen = v.getUint16(local + 28, true)
    const start = local + 30 + lNameLen + lExtraLen
    const raw = new Uint8Array(buf, start, size)
    out[name] = dec.decode(method === 0 ? raw : await inflate(raw))
  }
  return out
}

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+$/, '')
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const unescapeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&')
const textOf = (xml: string) => [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('')

/** Reads sheet XML into rows of text, using the workbook's shared strings. */
export function readSheetXml(sheet: string, shared: string[]): Grid {
  const rows: Grid = []
  for (const r of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = []
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]
      const body = c[2] ?? ''
      const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1]
      const type = attrs.match(/\bt="(\w+)"/)?.[1]
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      let val = ''
      if (type === 's' && v !== undefined) val = shared[+v] ?? ''
      else if (type === 'inlineStr') val = textOf(body)
      else if (v !== undefined) val = unescapeXml(v)
      const i = ref ? colIndex(ref) : row.length
      while (row.length < i) row.push('')
      row[i] = val
    }
    rows.push(row)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

export async function readXlsx(buf: ArrayBuffer): Promise<Grid> {
  const files = await unzip(buf, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
  const shared = files['xl/sharedStrings.xml'] ? [...files['xl/sharedStrings.xml'].matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : []
  // The first sheet in the workbook's own order.
  const rid = files['xl/workbook.xml']?.match(/<sheet\b[^>]*r:id="([^"]+)"/)?.[1]
  const target = rid && files['xl/_rels/workbook.xml.rels']?.match(new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
  const path = target ? `xl/${target.replace(/^\/?xl\//, '').replace(/^\//, '')}` : Object.keys(files).filter((k) => k.startsWith('xl/worksheets/')).sort()[0]
  const sheet = files[path] ?? files[Object.keys(files).find((k) => k.startsWith('xl/worksheets/')) ?? '']
  if (!sheet) throw new Error('No sheet found in that Excel file.')
  return readSheetXml(sheet, shared)
}

export function readCsv(text: string): Grid {
  const r = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true })
  return (r.data as string[][]).map((row) => row.map((c) => String(c ?? '').trim()))
}

export async function readSpreadsheet(file: File): Promise<Grid> {
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer())
  if (/\.xls$/i.test(file.name)) throw new Error('Older .xls files can’t be read. Save it as .xlsx or CSV and try again.')
  return readCsv(await file.text())
}

// ---------- mapping ----------

export type Field = 'date' | 'description' | 'amount' | 'out' | 'in' | 'category' | 'skip'

export const FIELD_LABEL: Record<Field, string> = {
  date: 'Date', description: 'Description', amount: 'Amount (+ in, − out)', out: 'Money out', in: 'Money in', category: 'Category', skip: 'Don’t import',
}

/** Which row holds the headers: the first with mostly words in it, within the first few rows. */
export function headerRow(grid: Grid) {
  for (let i = 0; i < Math.min(grid.length, 8); i++) {
    const cells = grid[i].filter((c) => c.trim())
    if (cells.length >= 2 && cells.filter((c) => /[a-z]/i.test(c) && !/^\d/.test(c)).length >= Math.ceil(cells.length * 0.6)) return i
  }
  return -1
}

export function guessFields(header: string[]): Field[] {
  const used = new Set<Field>()
  const pick = (f: Field) => (used.has(f) ? 'skip' : (used.add(f), f))
  return header.map((h) => {
    const x = h.toLowerCase()
    if (/date|posted|time/.test(x)) return pick('date')
    if (/debit|withdraw|money out|paid out|\bout\b|dr\b/.test(x)) return pick('out')
    if (/credit|deposit|money in|paid in|\bin\b|cr\b/.test(x)) return pick('in')
    if (/amount|value|sum/.test(x)) return pick('amount')
    if (/desc|narration|details|memo|payee|merchant|reference|particulars|name/.test(x)) return pick('description')
    if (/categ/.test(x)) return pick('category')
    return 'skip'
  })
}

const num = (s: string) => {
  const t = s.replace(/[^\d.,()-]/g, '')
  if (!t) return NaN
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-')
  const n = parseFloat(t.replace(/[(),-]/g, ''))
  return neg ? -n : n
}

/** Dates as people and spreadsheets write them, including Excel's day numbers. */
export function toDate(s: string, dayFirst = true): string | null {
  const t = s.trim()
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5)
    return d.toISOString().slice(0, 10)
  }
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return toISO(new Date(+m[1], +m[2] - 1, +m[3]))
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (m) {
    let [a, b] = [+m[1], +m[2]]
    if (b > 12 || (!dayFirst && a <= 12)) [a, b] = [b, a]
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
    return toISO(new Date(y, b - 1, a))
  }
  const d = new Date(t)
  return Number.isNaN(d.getTime()) ? null : toISO(d)
}

export interface ImportRow { date: string; description: string; amount: number; category: string }

/** Rows under the header, turned into entries. Rows without a date or amount are left out. */
export function toEntries(grid: Grid, header: number, fields: Field[], dayFirst = true): { rows: ImportRow[]; skipped: number } {
  const rows: ImportRow[] = []
  let skipped = 0
  for (const r of grid.slice(header + 1)) {
    const get = (f: Field) => { const i = fields.indexOf(f); return i >= 0 ? r[i] ?? '' : '' }
    const date = toDate(get('date'), dayFirst)
    let amount = NaN
    if (fields.includes('amount')) amount = num(get('amount'))
    else {
      const out = num(get('out')), inn = num(get('in'))
      amount = (Number.isFinite(inn) ? Math.abs(inn) : 0) - (Number.isFinite(out) ? Math.abs(out) : 0)
      if (!Number.isFinite(inn) && !Number.isFinite(out)) amount = NaN
    }
    if (!date || !Number.isFinite(amount) || amount === 0) { skipped++; continue }
    const description = get('description').trim() || (amount < 0 ? 'Payment' : 'Money in')
    rows.push({ date, description, amount: +amount.toFixed(2), category: get('category').trim() || guessCategory(description, amount > 0 ? amount : undefined) })
  }
  return { rows, skipped }
}
