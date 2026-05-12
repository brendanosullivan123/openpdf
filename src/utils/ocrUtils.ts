import type { PDFDocumentProxy } from 'pdfjs-dist'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const OCR_RENDER_SCALE = 2

async function renderPageToCanvas(pdfPage: Awaited<ReturnType<PDFDocumentProxy['getPage']>>, scale: number): Promise<HTMLCanvasElement> {
  const viewport = pdfPage.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  await pdfPage.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
  pdfPage.cleanup()
  return canvas
}

// Returns 0-indexed page numbers that have less than 10 chars of extracted text.
export async function detectScannedPages(pdfDoc: PDFDocumentProxy): Promise<number[]> {
  const scanned: number[] = []
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i)
    const content = await page.getTextContent()
    const text = (content.items as Array<{ str?: string }>)
      .map((item) => item.str ?? '')
      .join('')
      .trim()
    page.cleanup()
    if (text.length < 10) scanned.push(i - 1)
  }
  return scanned
}

export interface OcrWord {
  text: string
  confidence: number
  lineText: string
}

export interface OcrPreviewResult {
  canvasDataUrl: string
  words: OcrWord[]
  lines: Array<{ text: string; avgConfidence: number }>
}

// Bundled tesseract assets live under /public/tesseract/ (worker, all wasm core
// variants, and eng.traineddata). Non-English traineddata is fetched from the
// jsdelivr CDN on first use and cached by tesseract.js in IndexedDB.
// Paths must be absolute so the blob-URL worker resolves them against the app origin.
const BUNDLED_LANGS = new Set(['eng'])

// Build the createWorker options. The optional logger forwards tesseract's
// internal phase events ("loading tesseract core", "loading language traineddata",
// "initializing api", "recognizing text", etc.) so the user sees movement during
// the long initial load (worker.min.js → wasm → traineddata can take ~5–15 s).
const tesseractOptions = (lang: string, logger?: (m: { status: string; progress: number }) => void) => ({
  workerPath: '/tesseract/worker.min.js',
  corePath: '/tesseract/',
  ...(BUNDLED_LANGS.has(lang) ? { langPath: '/tesseract/' } : {}),
  ...(logger ? { logger } : {}),
})

export async function runOcrPreviewPage(
  pdfDoc: PDFDocumentProxy,
  pageIndex: number,
  lang: string
): Promise<OcrPreviewResult> {
  const { createWorker, OEM } = await import('tesseract.js')
  const worker = await createWorker(lang, OEM.LSTM_ONLY, tesseractOptions(lang,
    (m) => console.log('[ocr]', m.status, Math.round((m.progress ?? 0) * 100) + '%')))
  try {
    const pdfPage = await pdfDoc.getPage(pageIndex + 1)
    const canvas = await renderPageToCanvas(pdfPage, OCR_RENDER_SCALE)
    const canvasDataUrl = canvas.toDataURL('image/png')
    const result = await worker.recognize(canvas)

    const words: OcrWord[] = []
    const lines: Array<{ text: string; avgConfidence: number }> = []

    for (const block of result.data.blocks ?? []) {
      for (const para of block.paragraphs) {
        for (const line of para.lines) {
          const lineWords = line.words.filter(w => w.text.trim())
          if (lineWords.length === 0) continue
          const lineText = lineWords.map(w => w.text).join(' ')
          const avgConf = lineWords.reduce((s, w) => s + w.confidence, 0) / lineWords.length
          lines.push({ text: lineText, avgConfidence: avgConf })
          for (const word of lineWords) {
            words.push({ text: word.text, confidence: word.confidence, lineText })
          }
        }
      }
    }

    return { canvasDataUrl, words, lines }
  } finally {
    await worker.terminate()
  }
}

export interface OcrProgress {
  current: number
  total: number
  status: string
}

// Run OCR on the given 0-indexed pages, embed an invisible text layer, return new PDF bytes.
// Set cancelledRef.current = true to abort after the current page finishes.
export async function runOcr(
  bytes: Uint8Array,
  pdfDoc: PDFDocumentProxy,
  pageIndices: number[],
  onProgress: (p: OcrProgress) => void,
  cancelledRef: { current: boolean },
  lang = 'eng'
): Promise<Uint8Array> {
  const { createWorker, OEM } = await import('tesseract.js')

  // Wire tesseract's internal logger to the progress modal so the user sees the
  // load phases ("loading tesseract core", "loading eng.traineddata", etc.)
  // instead of a frozen "Loading OCR engine…" while ~10 MB of assets initialise.
  let recognising = false
  const tessLogger = (m: { status: string; progress: number }) => {
    const pct = Math.round((m.progress ?? 0) * 100)
    console.log('[ocr]', m.status, pct + '%')
    if (recognising) return  // suppress per-page recognition spam — page counter is more informative
    onProgress({ current: 0, total: pageIndices.length, status: `${m.status} ${pct}%` })
  }

  onProgress({ current: 0, total: pageIndices.length, status: 'Loading OCR engine…' })
  let worker
  try {
    worker = await createWorker(lang, OEM.LSTM_ONLY, tesseractOptions(lang, tessLogger))
  } catch (e) {
    throw new Error(`Failed to initialise OCR worker — ${e}`)
  }
  recognising = true

  try {
    const libDoc = await PDFDocument.load(bytes)
    const helvetica = await libDoc.embedFont(StandardFonts.Helvetica)
    const libPages = libDoc.getPages()

    for (let i = 0; i < pageIndices.length; i++) {
      if (cancelledRef.current) break
      const pageIndex = pageIndices[i]
      onProgress({ current: i + 1, total: pageIndices.length, status: `OCR page ${i + 1} of ${pageIndices.length}…` })

      const pdfPage = await pdfDoc.getPage(pageIndex + 1)
      const canvas = await renderPageToCanvas(pdfPage, OCR_RENDER_SCALE)
      const result = await worker.recognize(canvas)

      const page = libPages[pageIndex]
      if (!page) continue

      const { width: pageW, height: pageH } = page.getSize()
      const scaleX = pageW / canvas.width
      const scaleY = pageH / canvas.height

      // Flatten all words from the recognition tree
      const words: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }> = []
      for (const block of result.data.blocks ?? []) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            for (const word of line.words) {
              if (word.text.trim() && word.confidence > 40) words.push(word)
            }
          }
        }
      }

      // Draw invisible text (opacity 0) so it exists in the content stream for search/select
      for (const word of words) {
        const { bbox } = word
        const x = bbox.x0 * scaleX
        // In image coords y increases downward; in PDF it increases upward.
        // bbox.y1 is the bottom of the word box in image pixels → maps to text baseline in PDF.
        const y = pageH - bbox.y1 * scaleY
        const fontSize = Math.max(4, (bbox.y1 - bbox.y0) * scaleY)
        const text = word.text.replace(/[^\x20-\x7E]/g, '').trim()
        if (!text) continue
        try {
          page.drawText(text, { x, y, size: fontSize, font: helvetica, opacity: 0 })
        } catch {
          // skip words that can't be drawn (e.g. font encoding issues)
        }
      }
    }

    if (!cancelledRef.current) {
      onProgress({ current: pageIndices.length, total: pageIndices.length, status: 'Finalising PDF…' })
    }

    return libDoc.save()
  } finally {
    await worker.terminate()
  }
}
