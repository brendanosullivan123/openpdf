import type { PDFDocumentProxy } from 'pdfjs-dist'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const OCR_RENDER_SCALE = 2

// Force the scalar (non-SIMD) LSTM core. See spawnTessWorker for why SIMD cores
// hang during recognition on this ARM64 / WebView2 target.
const TESSERACT_CORE_PATH = '/tesseract/tesseract-core-lstm.wasm.js'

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

// First 32 bytes of a Uint8Array as hex + printable ASCII.
function bytesPreview(bytes: Uint8Array): string {
  const slice = bytes.slice(0, 32)
  const hex = Array.from(slice).map((b) => b.toString(16).padStart(2, '0')).join(' ')
  const ascii = Array.from(slice).map((b) => (b >= 32 && b < 127) ? String.fromCharCode(b) : '·').join('')
  return `[${ascii}] ${hex}`
}

// Recognise common file magic bytes to verify each asset is actually the file
// we expect rather than (e.g.) an HTML 404 fallback served with status 200.
function fileKindFromHead(bytes: Uint8Array): string {
  if (bytes.length < 4) return 'too short'
  if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return 'WASM (correct)'
  // tessdata file format: starts with 0x00 0x09 magic for endianness marker, then version
  if (bytes[0] === 0x00 && (bytes[1] === 0x09 || bytes[1] === 0x05)) return 'tessdata (correct)'
  const head = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 32))).trim().toLowerCase()
  if (head.startsWith('<!doctype') || head.startsWith('<html')) return 'HTML — Tauri is serving the SPA fallback, file not bundled correctly'
  if (head.startsWith('!function') || head.startsWith('(function') || head.startsWith('"use strict"') || head.startsWith('var ') || head.startsWith('(()=>')
    || head.startsWith('//') || head.startsWith('!(') || head.startsWith('/*')) return 'JavaScript (correct)'
  return 'unknown'
}

// Run a full self-check: are the bundled assets reachable AND actually the
// expected files, and does tesseract.js's createWorker actually complete?
// Returns a structured report so the UI can render it in a copyable modal.
export async function diagnoseOcr(): Promise<OcrDiagnosticLine[]> {
  const report: OcrDiagnosticLine[] = []
  const origin = window.location.origin
  report.push({ label: 'app origin', status: 'ok', detail: origin })

  // Step 1: GET each asset, sniff first 32 bytes to verify it's the right file.
  // A 200 response with HTML body would mean Tauri served the SPA fallback.
  const paths = [
    '/tesseract/worker.min.js',
    '/tesseract/eng.traineddata',
    '/tesseract/tesseract-core-simd-lstm.wasm.js',
    '/tesseract/tesseract-core-simd-lstm.wasm',
  ]
  for (const p of paths) {
    try {
      const res = await fetch(p)
      const buf = new Uint8Array(await res.arrayBuffer())
      const kind = fileKindFromHead(buf)
      const expected = (p.endsWith('.wasm') && kind.startsWith('WASM'))
        || (p.endsWith('.traineddata') && kind.startsWith('tessdata'))
        || ((p.endsWith('.js') || p.endsWith('.min.js')) && kind.startsWith('JavaScript'))
      report.push({
        label: `GET ${p}`,
        status: res.ok && expected ? 'ok' : 'fail',
        detail: `HTTP ${res.status} · ${buf.byteLength} bytes · ${res.headers.get('content-type') ?? '?'} · ${kind}`,
      })
    } catch (e) {
      report.push({ label: `GET ${p}`, status: 'fail', detail: `${e}` })
    }
  }

  // Step 2: Actually call createWorker with the same options the real OCR uses.
  // Capture every logger event and the final outcome with a 25 s timeout.
  // This is the ground truth — if this fails, OCR will fail.
  const tessEvents: string[] = []
  const phaseLogger = (m: { status: string; progress?: number }) => {
    const pct = Math.round((m.progress ?? 0) * 100)
    tessEvents.push(`${m.status} ${pct}%`)
  }
  try {
    const { createWorker, OEM } = await import('tesseract.js')
    const startedAt = performance.now()
    const worker = await Promise.race([
      createWorker('eng', OEM.LSTM_ONLY, tesseractOptions('eng', phaseLogger)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timeout after 25s · logger events: ${tessEvents.join(' | ') || '(none)'}`)), 25000))
    ])
    const elapsed = Math.round(performance.now() - startedAt)
    await worker.terminate()
    report.push({
      label: 'createWorker eng',
      status: 'ok',
      detail: `OK in ${elapsed} ms · phases: ${tessEvents.join(' | ') || '(none logged)'}`,
    })
  } catch (e) {
    report.push({
      label: 'createWorker eng',
      status: 'fail',
      detail: `${e}`,
    })
  }

  // Sample preview line so we can also see asset body bytes directly if needed.
  try {
    const wres = await fetch('/tesseract/worker.min.js')
    const wbuf = new Uint8Array(await wres.arrayBuffer())
    report.push({ label: 'worker.min.js first bytes', status: 'ok', detail: bytesPreview(wbuf) })
  } catch (e) {
    report.push({ label: 'worker.min.js first bytes', status: 'fail', detail: `${e}` })
  }

  // Step 3: DEEP — replicate tesseract's load → loadLanguage → initialize
  // chain manually so we can capture the reject reason that createWorker's
  // empty .catch() swallows. If api.Init() fails inside the worker, this is
  // where we'll see the actual error string.
  await diagnoseOcrDeep(report)

  return report
}

// Manually spawn the tesseract worker and run the same protocol that
// createWorker uses, capturing every message reply (resolve / reject / progress)
// for each phase. Adds detail lines to the report.
async function diagnoseOcrDeep(report: OcrDiagnosticLine[]): Promise<void> {
  let w: Worker
  try {
    w = new Worker('/tesseract/worker.min.js')
  } catch (e) {
    report.push({ label: 'deep: spawn worker', status: 'fail', detail: `${e}` })
    return
  }

  // Collect every message the worker posts so we can inspect what came back.
  const log: string[] = []
  w.addEventListener('message', (ev) => {
    const m = ev.data as { status?: string; action?: string; jobId?: string; data?: unknown }
    let dataStr: string
    if (typeof m.data === 'string') dataStr = m.data
    else if (m.data && typeof m.data === 'object') dataStr = JSON.stringify(m.data).slice(0, 200)
    else dataStr = String(m.data)
    log.push(`${m.action}:${m.status} ${dataStr}`)
  })
  w.addEventListener('error', (ev) => { log.push(`Worker error: ${ev.message || String(ev)}`) })

  const sendJob = (action: string, payload: unknown, timeoutMs = 20000): Promise<{ status: string; data: unknown }> => {
    const jobId = `diag-${action}-${Date.now()}`
    return new Promise((resolve) => {
      const handler = (ev: MessageEvent) => {
        const m = ev.data as { status?: string; action?: string; jobId?: string; data?: unknown }
        if (m.action !== action || m.jobId !== jobId) return
        if (m.status === 'resolve' || m.status === 'reject') {
          w.removeEventListener('message', handler)
          resolve({ status: m.status, data: m.data })
        }
      }
      w.addEventListener('message', handler)
      setTimeout(() => {
        w.removeEventListener('message', handler)
        resolve({ status: 'timeout', data: `no resolve/reject within ${timeoutMs}ms` })
      }, timeoutMs)
      w.postMessage({ workerId: 'diag-worker', jobId, action, payload })
    })
  }

  try {
    // Phase 1: load (the wasm core)
    const load = await sendJob('load', {
      options: {
        lstmOnly: true,
        corePath: TESSERACT_CORE_PATH,
        logging: false,
      },
    })
    report.push({
      label: 'deep: load',
      status: load.status === 'resolve' ? 'ok' : 'fail',
      detail: `${load.status} · ${String(load.data).slice(0, 200)}`,
    })
    if (load.status !== 'resolve') { w.terminate(); return }

    // Phase 2: loadLanguage
    const loadLang = await sendJob('loadLanguage', {
      langs: 'eng',
      options: {
        langPath: '/tesseract/',
        cacheMethod: 'none',
        gzip: false,
        lstmOnly: true,
      },
    })
    report.push({
      label: 'deep: loadLanguage eng',
      status: loadLang.status === 'resolve' ? 'ok' : 'fail',
      detail: `${loadLang.status} · ${String(loadLang.data).slice(0, 200)}`,
    })
    if (loadLang.status !== 'resolve') { w.terminate(); return }

    // Phase 3: initialize — this is where api.Init() runs. THE LIKELY CULPRIT.
    const init = await sendJob('initialize', {
      langs: 'eng',
      oem: 1, // LSTM_ONLY
      config: {},
    })
    report.push({
      label: 'deep: initialize eng',
      status: init.status === 'resolve' ? 'ok' : 'fail',
      detail: `${init.status} · ${String(init.data).slice(0, 200)}`,
    })
    if (init.status !== 'resolve') { w.terminate(); return }

    // Phase 4: recognize a tiny synthetic image. THIS is the step that hangs
    // with a SIMD core on ARM64/WebView2 — running it here proves the scalar
    // core actually completes recognition end-to-end.
    const probe = document.createElement('canvas')
    probe.width = 240; probe.height = 70
    const pctx = probe.getContext('2d')!
    pctx.fillStyle = '#ffffff'; pctx.fillRect(0, 0, probe.width, probe.height)
    pctx.fillStyle = '#000000'; pctx.font = '40px sans-serif'; pctx.fillText('Test 1234', 12, 48)
    const probePng = await canvasToPngBytes(probe)
    const recStart = performance.now()
    const rec = await sendJob('recognize', { image: probePng, options: {}, output: { blocks: false, text: true } }, 60000)
    const recMs = Math.round(performance.now() - recStart)
    const recText = (rec.data as { text?: string } | undefined)?.text?.trim?.() ?? ''
    report.push({
      label: 'deep: recognize probe (THIS IS WHERE OCR HUNG)',
      status: rec.status === 'resolve' ? 'ok' : 'fail',
      detail: `${rec.status} in ${recMs}ms · text="${recText.slice(0, 40)}"`,
    })

    // Always include the full message log so we can see retry/cache-delete activity.
    report.push({
      label: 'deep: full worker message log',
      status: 'ok',
      detail: log.slice(-12).join(' || '),
    })
  } finally {
    w.terminate()
  }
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

// ─── Manual tesseract worker driver ──────────────────────────────────────────
// Bypasses tesseract.js's main-thread createWorker, which has an empty
// `.catch(() => {})` on its load → loadLanguage → initialize chain that silently
// swallows any error inside the worker — confirmed reproducible on the user's
// ARM64 Windows / WebView2 build (createWorker hangs forever despite the worker
// itself resolving every job correctly, as verified by diagnoseOcrDeep). We
// drive the worker's message protocol ourselves and surface real errors.

interface TessWord {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}
interface TessLine { words: TessWord[] }
interface TessParagraph { lines: TessLine[] }
interface TessBlock { paragraphs: TessParagraph[] }
interface TessRecognizeResult { blocks?: TessBlock[]; text?: string }

interface TessWorker {
  recognize(canvas: HTMLCanvasElement, onProgress?: (status: string, pct: number) => void): Promise<TessRecognizeResult>
  terminate(): void
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) { reject(new Error('canvas.toBlob returned null')); return }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/png')
  })
}

async function spawnTessWorker(
  lang: string,
  onPhase?: (status: string, pct: number) => void
): Promise<TessWorker> {
  const w = new Worker('/tesseract/worker.min.js')
  // Each in-flight job is keyed by `${action}-${jobId}`.
  const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()
  let progressHandler: ((status: string, pct: number) => void) | undefined = onPhase

  w.addEventListener('message', (ev) => {
    const m = ev.data as { status?: string; action?: string; jobId?: string; data?: unknown }
    const key = `${m.action}-${m.jobId}`
    if (m.status === 'progress') {
      const d = (m.data ?? {}) as { status?: string; progress?: number }
      progressHandler?.(d.status ?? '', Math.round((d.progress ?? 0) * 100))
      return
    }
    const slot = pending.get(key)
    if (!slot) return
    if (m.status === 'resolve') { pending.delete(key); slot.resolve(m.data) }
    else if (m.status === 'reject') { pending.delete(key); slot.reject(new Error(`${m.action} rejected: ${m.data}`)) }
  })
  w.addEventListener('error', (ev) => {
    for (const slot of pending.values()) slot.reject(new Error(`worker error: ${ev.message || String(ev)}`))
    pending.clear()
  })

  const sendJob = <T>(action: string, payload: unknown, timeoutMs = 90_000): Promise<T> => {
    const jobId = `j${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    return new Promise<T>((resolve, reject) => {
      pending.set(`${action}-${jobId}`, { resolve: resolve as (v: unknown) => void, reject })
      const timer = setTimeout(() => {
        if (pending.delete(`${action}-${jobId}`)) reject(new Error(`${action} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      // Wrap resolve/reject so the timer is always cleared.
      const slot = pending.get(`${action}-${jobId}`)!
      const origR = slot.resolve, origJ = slot.reject
      slot.resolve = (v) => { clearTimeout(timer); origR(v) }
      slot.reject = (e) => { clearTimeout(timer); origJ(e) }
      w.postMessage({ workerId: 'pdfbos', jobId, action, payload })
    })
  }

  // 1. load wasm core.
  // corePath points at a SPECIFIC .wasm.js file (not the /tesseract/ directory)
  // to bypass getCore's wasm-feature-detect SIMD selection. On this ARM64
  // Windows / WebView2 build, the SIMD and relaxed-SIMD cores instantiate and
  // initialize fine but trap mid-compute inside api.Recognize() — the worker
  // then hangs with no resolve/reject (observed as "stalls at 0%"). The scalar
  // LSTM core is slower but runs recognition to completion reliably.
  await sendJob('load', { options: { lstmOnly: true, corePath: TESSERACT_CORE_PATH, logging: false } })
  // 2. load eng.traineddata (or other lang from /tesseract/)
  await sendJob('loadLanguage', {
    langs: lang,
    options: {
      langPath: '/tesseract/',
      cacheMethod: 'none',
      gzip: false,
      lstmOnly: true,
    },
  })
  // 3. initialize tesseract API
  await sendJob('initialize', { langs: lang, oem: 1 /* LSTM_ONLY */, config: {} })

  return {
    async recognize(canvas, onProgress) {
      progressHandler = onProgress ?? onPhase
      const pngBytes = await canvasToPngBytes(canvas)
      const result = await sendJob<TessRecognizeResult>('recognize', {
        image: pngBytes,
        options: {},
        output: { blocks: true, text: true },
      })
      return result
    },
    terminate() { w.terminate() },
  }
}

export async function runOcrPreviewPage(
  pdfDoc: PDFDocumentProxy,
  pageIndex: number,
  lang: string
): Promise<OcrPreviewResult> {
  const worker = await spawnTessWorker(lang,
    (s, p) => console.log('[ocr]', s, p + '%'))
  try {
    const pdfPage = await pdfDoc.getPage(pageIndex + 1)
    const canvas = await renderPageToCanvas(pdfPage, OCR_RENDER_SCALE)
    const canvasDataUrl = canvas.toDataURL('image/png')
    const result = await worker.recognize(canvas)

    const words: OcrWord[] = []
    const lines: Array<{ text: string; avgConfidence: number }> = []

    for (const block of result.blocks ?? []) {
      for (const para of block.paragraphs) {
        for (const line of para.lines) {
          const lineWords = line.words.filter((w) => w.text.trim())
          if (lineWords.length === 0) continue
          const lineText = lineWords.map((w) => w.text).join(' ')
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
    worker.terminate()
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
  // Surface init phases ("loading tesseract core", "loading language traineddata",
  // "initializing api") in the progress modal so the user sees movement during
  // the long first-time wasm + traineddata load.
  let recognising = false
  const onPhase = (status: string, pct: number) => {
    console.log('[ocr]', status, pct + '%')
    if (recognising) return  // per-page recognition logs swamp the counter; ignore
    onProgress({ current: 0, total: pageIndices.length, status: `${status} ${pct}%` })
  }

  onProgress({ current: 0, total: pageIndices.length, status: 'Checking OCR assets…' })
  await probeTesseractAssets()

  onProgress({ current: 0, total: pageIndices.length, status: 'Loading OCR engine…' })
  const worker = await spawnTessWorker(lang, onPhase)
  recognising = true

  try {
    const libDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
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
      for (const block of result.blocks ?? []) {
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
    worker.terminate()
  }
}
