import { looseLinesToCsv } from './statementText'

/**
 * Reads a statement file into text the statement reader understands, on this device:
 * CSV and TXT as they are, PDF through pdf.js, and photos (or scanned PDFs) through OCR.
 * The PDF and OCR libraries load only when such a file is picked.
 */

export type StatementKind = 'csv' | 'pdf' | 'image'
export type Progress = (label: string, pct?: number) => void

export const STATEMENT_ACCEPT = '.csv,text/csv,.txt,text/plain,.pdf,application/pdf,image/*'

export function kindOf(file: File): StatementKind | null {
  const n = file.name.toLowerCase()
  if (file.type === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|gif|bmp)$/.test(n)) return 'image'
  if (/\.(csv|txt|tsv)$/.test(n) || file.type.startsWith('text/') || !file.type) return 'csv'
  return null
}

export class StatementReadError extends Error {}

async function ocr(images: (Blob | HTMLCanvasElement)[], progress?: Progress) {
  const { createWorker } = await import('tesseract.js')
  let page = 0
  const worker = await createWorker('eng', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') progress?.(images.length > 1 ? `Reading page ${page + 1} of ${images.length}` : 'Reading the photo', Math.round(((page + m.progress) / images.length) * 100))
    },
  })
  try {
    const parts: string[] = []
    for (; page < images.length; page++) {
      const { data } = await worker.recognize(images[page])
      parts.push(data.text)
    }
    return parts.join('\n')
  } finally {
    await worker.terminate()
  }
}

async function pdfText(file: File, progress?: Progress) {
  progress?.('Opening the PDF')
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  let doc
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new StatementReadError('This PDF is locked with a password. Open it, save a copy without one, and try again.')
    throw new StatementReadError('That PDF couldn’t be opened.')
  }
  const lines: string[] = []
  let chars = 0
  for (let p = 1; p <= doc.numPages; p++) {
    progress?.(`Reading page ${p} of ${doc.numPages}`, Math.round((p / doc.numPages) * 100))
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    // Group the text pieces into lines by their height on the page, then left to right.
    const rows = new Map<number, { x: number; s: string }[]>()
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!('str' in it) || !it.str.trim()) continue
      const y = Math.round(it.transform[5] / 3) * 3
      const row = rows.get(y) ?? []
      row.push({ x: it.transform[4], s: it.str })
      rows.set(y, row)
      chars += it.str.length
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) lines.push(rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s).join('  '))
  }
  if (chars > 40) return lines.join('\n')
  // No text layer: a scan. Render the first pages and read them like photos.
  const canvases: HTMLCanvasElement[] = []
  for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
    progress?.(`Preparing scanned page ${p}`)
    const page = await doc.getPage(p)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
    canvases.push(canvas)
  }
  return ocr(canvases, progress)
}

/** The statement as "date, description, amount" text, ready for the statement reader. */
export async function readStatementFile(file: File, progress?: Progress): Promise<{ kind: StatementKind; text: string }> {
  const kind = kindOf(file)
  if (!kind) throw new StatementReadError('Use a CSV, PDF or photo of the statement.')
  if (kind === 'csv') return { kind, text: await file.text() }
  const raw = kind === 'pdf' ? await pdfText(file, progress) : await ocr([file], progress)
  const text = looseLinesToCsv(raw)
  if (!text) throw new StatementReadError(kind === 'pdf' ? 'Couldn’t find dated money lines in that PDF. A CSV export from your bank reads best.' : 'Couldn’t read money lines from that photo. Try a sharper, straight-on shot, or a CSV.')
  return { kind, text }
}
