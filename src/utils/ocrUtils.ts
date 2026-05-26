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
// Paths must be absolute so the worker resolves them against the app origin.
const BUNDLED_LANGS = new Set(['eng'])

// Build the createWorker options.
//   workerBlobURL: false bypasses tesseract.js's default
//   `new Worker(URL.createObjectURL(new Blob([importScripts(workerPath)])))`
//   dance. That blob-URL worker silently fails to load under Tauri's
//   custom-scheme origin (https://tauri.localhost) — the blob worker can't
//   reach the parent origin's bundled assets via importScripts. Using
//   `new Worker(workerPath)` directly works because the worker URL is
//   resolved as same-origin to the app.
const tesseractOptions = (lang: string, logger?: (m: { status: string; progress: number }) => void) => ({
  workerPath: '/tesseract/worker.min.js',
  corePath: '/tesseract/',
  workerBlobURL: false,
  ...(BUNDLED_LANGS.has(lang) ? { langPath: '/tesseract/' } : {}),
  ...(logger ? { logger } : {}),
})

export interface OcrDiagnosticLine {
  label: string
  status: 'ok' | 'fail' | 'pending'
  detail: string
}

// Run a full self-check: are the bundled assets reachable, can we spawn a
// generic Web Worker against them, and does tesseract.js's createWorker
// actually complete? Returns a structured report so the UI can render it
// in a copyable diagnostic modal.
export async function diagnoseOcr(): Promise<OcrDiagnosticLine[]> {
  const report: OcrDiagnosticLine[] = []
  const origin = window.location.origin
  report.push({ label: 'app origin', status: 'ok', detail: origin })

  // Step 1: HEAD-fetch the four assets that matter.
  const paths = [
    '/tesseract/worker.min.js',
    '/tesseract/eng.traineddata',
    '/tesseract/tesseract-core-simd-lstm.wasm.js',
    '/tesseract/tesseract-core-simd-lstm.wasm',
  ]
  for (const p of paths) {
    try {
      const res = await fetch(p, { method: 'HEAD' })
      const len = res.headers.get('content-length') ?? '?'
      const ct = res.headers.get('content-type') ?? '?'
      report.push({
        label: `HEAD ${p}`,
        status: res.ok ? 'ok' : 'fail',
        detail: `HTTP ${res.status} · ${len} bytes · ${ct}`,
      })
    } catch (e) {
      report.push({ label: `HEAD ${p}`, status: 'fail', detail: `${e}` })
    }
  }

  // Step 2: try to spawn a generic Web Worker pointing at worker.min.js with a
  // short timeout. If this fails, the bundled worker is unreachable as a worker
  // even though the HEAD fetch succeeded (CSP / content-type / MIME issue).
  try {
    const w = new Worker('/tesseract/worker.min.js')
    const ok = await new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), 4000)
      w.onerror = (ev) => { clearTimeout(t); report.push({ label: 'Worker onerror', status: 'fail', detail: ev.message || String(ev) }); resolve(false) }
      w.onmessage = () => { clearTimeout(t); resolve(true) }
    })
    w.terminate()
    report.push({
      label: 'new Worker(workerPath)',
      status: ok ? 'ok' : 'fail',
      detail: ok ? 'worker spawned and posted a message' : 'no message within 4s (worker may be silently failing)',
    })
  } catch (e) {
    report.push({ label: 'new Worker(workerPath)', status: 'fail', detail: `${e}` })
  }

  return report
}

// Diagnostic helper: verify the bundled tesseract assets are reachable before
// we spawn the worker. A 404 or fetch failure here gives a clear error message
// instead of a silent hang inside createWorker.
async function probeTesseractAssets(): Promise<void> {
  const paths = ['/tesseract/worker.min.js', '/tesseract/eng.traineddata', '/tesseract/tesseract-core-simd-lstm.wasm.js']
  for (const p of paths) {
    try {
      const res = await fetch(p, { method: 'HEAD' })
      console.log('[ocr] asset probe', p, res.status, res.headers.get('content-length') ?? '?', 'bytes')
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${p}`)
    } catch (e) {
      throw new Error(`Bundled tesseract asset not reachable: ${p} — ${e}. Re-run the regen snippet in public/tesseract/README.md and rebuild.`)
    }
  }
}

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

  onProgress({ current: 0, total: pageIndices.length, status: 'Checking OCR assets…' })
  await probeTesseractAssets()

  onProgress({ current: 0, total: pageIndices.length, status: 'Loading OCR engine…' })
  let worker
  try {
    // Guard against silent hangs — createWorker should resolve in well under 60s on any machine.
    worker = await Promise.race([
      createWorker(lang, OEM.LSTM_ONLY, tesseractOptions(lang, tessLogger)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('createWorker timed out after 60s — worker likely failed to load. Check devtools console for [ocr] log lines.')), 60000))
    ]) as Awaited<ReturnType<typeof createWorker>>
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
