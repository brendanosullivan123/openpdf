import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useUIStore } from './stores/uiStore'
import { useDocumentStore } from './stores/documentStore'
import { useAnnotationStore } from './stores/annotationStore'
import { useFormStore } from './stores/formStore'
import { TabBar } from './components/Tabs/TabBar'
import { PasswordDialog } from './components/PasswordDialog'
import { Toolbar } from './components/Viewer/Toolbar'
import { AnnotationToolbar } from './components/Viewer/AnnotationToolbar'
import { Sidebar } from './components/Sidebar/Sidebar'
import { PdfViewer } from './components/Viewer/PdfViewer'
import { StatusBar } from './components/StatusBar'
import { WelcomeScreen } from './components/WelcomeScreen'
import { ShortcutsModal } from './components/ShortcutsModal'
import { OcrProgressModal } from './components/OcrProgressModal'
import { OcrSetupModal, type OcrPageMode } from './components/OcrSetupModal'
import { OcrDiagnosticsModal } from './components/OcrDiagnosticsModal'
import { DocumentPropertiesModal } from './components/DocumentPropertiesModal'
import { saveAnnotations, flattenAndSave } from './utils/pdfWriter'
import { mergePdfs, addTextWatermark, imagesToPdf, removeMetadata, extractPages, addHeaderFooter, resizePages, PAGE_SIZE_NAMES, sanitizePdf, addBatesNumbers, insertPagesFrom, type BatesPosition } from './utils/pdfPageOps'
import { BatesModal } from './components/BatesModal'
import { SanitizeModal, type SanitizeOptions } from './components/SanitizeModal'
import { WatermarkModal } from './components/WatermarkModal'
import { HeaderFooterModal } from './components/HeaderFooterModal'
import { ResizePagesModal } from './components/ResizePagesModal'
import { SplitPagesModal } from './components/SplitPagesModal'
import { GoToPageModal } from './components/GoToPageModal'
import { Toaster } from './components/Toaster'
import { showToast } from './stores/toastStore'
import { detectScannedPages, runOcr, type OcrProgress } from './utils/ocrUtils'
import { exportToDocx } from './utils/docxExport'
import { OcrPagePreviewModal } from './components/OcrPagePreviewModal'
import { RecoveryDialog } from './components/RecoveryDialog'
import { saveRecovery, loadRecoveries, clearRecovery, clearAllRecoveries, type RecoveryEntry } from './utils/recoveryStore'

function generateXfdf(values: Record<string, string | boolean>): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const fields = Object.entries(values)
    .map(([n, v]) => `    <field name="${esc(n)}">\n      <value>${esc(String(v))}</value>\n    </field>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n  <fields>\n${fields}\n  </fields>\n</xfdf>`
}

function parseXfdf(xml: string): Record<string, string | boolean> {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const result: Record<string, string | boolean> = {}
  for (const field of Array.from(doc.getElementsByTagName('field'))) {
    const name = field.getAttribute('name')
    const val = field.getElementsByTagName('value')[0]?.textContent ?? ''
    if (!name) continue
    result[name] = val === 'true' ? true : val === 'false' ? false : val
  }
  return result
}

function parsePageRanges(input: string, numPages: number): { label: string; indices: number[] }[] {
  // Support "every:N" syntax — split into groups of N pages
  const everyMatch = input.trim().match(/^every[:\s]+(\d+)$/i)
  if (everyMatch) {
    const n = Math.max(1, parseInt(everyMatch[1]))
    const result: { label: string; indices: number[] }[] = []
    for (let start = 1; start <= numPages; start += n) {
      const end = Math.min(start + n - 1, numPages)
      const indices: number[] = []
      for (let i = start; i <= end; i++) indices.push(i - 1)
      result.push({ label: `${start}_${end}`, indices })
    }
    return result
  }
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean)
  const result: { label: string; indices: number[] }[] = []
  for (const part of parts) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/)
    if (!m) continue
    const start = parseInt(m[1])
    const end = m[2] ? parseInt(m[2]) : start
    const indices: number[] = []
    for (let i = start; i <= end; i++) {
      if (i >= 1 && i <= numPages) indices.push(i - 1)
    }
    if (indices.length) result.push({ label: part.replace(/-/g, '_'), indices })
  }
  return result
}

export default function App() {
  const { theme, toggleSidebar, selectedAnnotId, setSelectedAnnotId, searchVisible, setSearchVisible, setSearchMatches, setCurrentMatchIndex, resetViewRotation, presentationMode, togglePresentationMode, viewMode, sidebarWidth, setSidebarWidth } = useUIStore()
  const { openFile, activeDoc, closeTab, closeAllTabs, activeTabId, activeTabData, markDirty, activeBytes, activeMeta, setZoom, pushOpUndo, popOpUndo, hasOpUndo } = useDocumentStore()
  const { undo, redo, getAnnotations, deleteAnnotation, setActiveTool, addAnnotation, updateAnnotation } = useAnnotationStore()
  const { getValues: getFormValues, clearTab: clearFormTab } = useFormStore()

  // Annotation clipboard (copy/paste)
  const annotClipboardRef = useRef<import('./shared/types').Annotation | null>(null)

  // Keyboard shortcuts modal
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [propertiesOpen, setPropertiesOpen] = useState(false)
  const [sanitizeOpen, setSanitizeOpen] = useState(false)
  const [ocrPagePreview, setOcrPagePreview] = useState<number | null>(null)
  const [recoveryEntries, setRecoveryEntries] = useState<RecoveryEntry[]>([])
  const [batesOpen, setBatesOpen] = useState(false)
  const [watermarkOpen, setWatermarkOpen] = useState(false)
  const [headerFooterOpen, setHeaderFooterOpen] = useState(false)
  const [resizePagesOpen, setResizePagesOpen] = useState(false)
  const [splitPagesOpen, setSplitPagesOpen] = useState(false)
  const [goToPageOpen, setGoToPageOpen] = useState(false)

  // OCR state
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null)
  const ocrCancelledRef = useRef(false)
  const [ocrSetup, setOcrSetup] = useState<{ scannedIndices: number[]; numPages: number } | null>(null)
  const ocrPendingRef = useRef<{ bytes: Uint8Array; scannedIndices: number[] } | null>(null)
  // When OCR fails (or the user requests it), open a diagnostics modal with
  // structured self-check results so we can debug without devtools.
  const [ocrDiag, setOcrDiag] = useState<{ open: boolean; errorContext?: string }>({ open: false })

  // Password prompt state
  const [pwdPending, setPwdPending] = useState<{ filePath: string; fileName: string; data: Uint8Array; wrong: boolean } | null>(null)

  const openFromPath = async (filePath: string, password?: string) => {
    const raw = await invoke<number[]>('read_file', { path: filePath })
    const data = new Uint8Array(raw)
    const fileName = filePath.replace(/\\/g, '/').split('/').pop() ?? filePath
    try {
      await openFile(filePath, fileName, data, password)
      await invoke('add_recent_file', { filePath })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('PasswordException') || msg.includes('password') || msg.toLowerCase().includes('encrypted')) {
        setPwdPending({ filePath, fileName, data, wrong: !!password })
      }
    }
  }

  const handleOpen = async () => {
    const result = await open({
      multiple: true,
      filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
    })
    if (!result) return
    const paths = Array.isArray(result) ? result : [result]
    for (const p of paths) await openFromPath(p)
  }

  const handleExportPng = async () => {
    if (!activeTabId) return
    const pdfDoc = activeDoc()
    const meta = useDocumentStore.getState().docs[activeTabId]
    if (!pdfDoc || !meta) return
    const pageNum = meta.currentPage
    const page = await pdfDoc.getPage(pageNum)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
    page.cleanup()
    const savePath = await save({
      defaultPath: `page-${pageNum}.png`,
      filters: [
        { name: 'PNG Image', extensions: ['png'] },
        { name: 'JPEG Image', extensions: ['jpg'] },
      ]
    })
    if (!savePath) return
    const isJpeg = savePath.toLowerCase().endsWith('.jpg') || savePath.toLowerCase().endsWith('.jpeg')
    const dataUrl = canvas.toDataURL(isJpeg ? 'image/jpeg' : 'image/png', isJpeg ? 0.92 : undefined)
    const base64 = dataUrl.split(',')[1]
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleExportAllPng = async () => {
    if (!activeTabId) return
    const pdfDoc = activeDoc()
    if (!pdfDoc) return
    const folderPath = await open({ directory: true, title: 'Select folder to save PNG files' })
    if (!folderPath || typeof folderPath !== 'string') return
    const pad = String(pdfDoc.numPages).length
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
      page.cleanup()
      const base64 = canvas.toDataURL('image/png').split(',')[1]
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const fileName = `page-${String(p).padStart(pad, '0')}.png`
      await invoke('write_file', { path: `${folderPath}/${fileName}`, data: Array.from(bytes) })
    }
  }

  const handleExportText = async () => {
    if (!activeTabId) return
    const pdfDoc = activeDoc()
    if (!pdfDoc) return
    let text = ''
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p)
      const content = await page.getTextContent()
      const items = (content.items as Array<{ str?: string }>).filter((i) => i.str != null)
      text += items.map((i) => i.str).join(' ').trim() + '\n\n'
      page.cleanup()
    }
    const bytes = new TextEncoder().encode(text)
    const savePath = await save({ defaultPath: 'document.txt', filters: [{ name: 'Text Files', extensions: ['txt'] }] })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleExportHtml = async () => {
    const pdfDoc = activeDoc()
    const tabData = activeTabData()
    if (!pdfDoc || !tabData) return
    const title = tabData.fileName.replace(/\.pdf$/i, '')
    let pagesHtml = ''
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p)
      const vp = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const W = vp.width
      const H = vp.height
      let items = ''
      for (const item of content.items as Array<{ str?: string; transform?: number[]; width?: number; height?: number }>) {
        if (!item.str?.trim() || !item.transform) continue
        const [, , , fontSize, tx, ty] = item.transform
        const x = (tx / W * 100).toFixed(2)
        const y = ((H - ty - (item.height ?? fontSize)) / H * 100).toFixed(2)
        const fs = Math.abs(fontSize).toFixed(1)
        const w = item.width ? (item.width / W * 100).toFixed(2) + '%' : 'auto'
        const esc = item.str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        items += `<span style="position:absolute;left:${x}%;top:${y}%;font-size:${fs}px;width:${w}">${esc}</span>`
      }
      pagesHtml += `<div class="page" id="page-${p}" style="position:relative;width:${W}px;height:${H}px;margin:0 auto 24px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2);">${items}</div>\n`
      page.cleanup()
    }
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${title.replace(/</g, '&lt;')}</title>
<style>
body{margin:0;padding:24px;background:#e5e5e5;font-family:sans-serif;}
.page{overflow:hidden;}
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`
    const bytes = new TextEncoder().encode(html)
    const savePath = await save({
      defaultPath: tabData.fileName.replace(/\.pdf$/i, '.html'),
      filters: [{ name: 'HTML Files', extensions: ['html', 'htm'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleExportDocx = async () => {
    const pdfDoc = activeDoc()
    const tabData = activeTabData()
    if (!pdfDoc || !tabData) return
    const bytes = await exportToDocx(pdfDoc)
    const savePath = await save({
      defaultPath: tabData.fileName.replace(/\.pdf$/i, '.docx'),
      filters: [{ name: 'Word Document', extensions: ['docx'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleOfficeToPdf = async () => {
    const result = await open({
      multiple: false,
      filters: [{ name: 'Office Documents', extensions: ['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'csv', 'ppt', 'pptx', 'odp'] }]
    })
    if (!result) return
    const filePath = Array.isArray(result) ? result[0] : result
    try {
      const raw = await invoke<number[]>('convert_office_to_pdf', { path: filePath })
      const pdfBytes = new Uint8Array(raw)
      const baseName = filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '.pdf') ?? 'converted.pdf'
      const newTabId = await openFile(null, baseName, pdfBytes)
      markDirty(newTabId, true)
    } catch (err) {
      showToast(`Could not convert file: ${err}`, 'error')
    }
  }

  const handleMerge = async () => {
    const result = await open({ multiple: true, filters: [{ name: 'PDF Files', extensions: ['pdf'] }] })
    if (!result) return
    const paths = Array.isArray(result) ? result : [result]
    if (paths.length < 2) return
    const bytesList: Uint8Array[] = await Promise.all(
      paths.map(async (p) => {
        const raw = await invoke<number[]>('read_file', { path: p })
        return new Uint8Array(raw)
      })
    )
    const merged = await mergePdfs(bytesList)
    const newTabId = await openFile(null, 'merged.pdf', merged)
    markDirty(newTabId, true)
  }

  const handleSave = async (saveAs = false) => {
    if (!activeTabId) return
    const tabData = activeTabData()
    if (!tabData) return

    const annotations = getAnnotations(activeTabId)
    const bytes = activeBytes()
    if (!bytes) return

    const formValues = activeTabId ? getFormValues(activeTabId) : {}
    const updatedBytes = await saveAnnotations(bytes, annotations, formValues)

    let savePath = saveAs ? null : tabData.filePath
    if (!savePath) {
      savePath = await save({
        defaultPath: tabData.fileName,
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
      })
      if (!savePath) return
    }

    await invoke('write_file', { path: savePath, data: Array.from(updatedBytes) })
    markDirty(activeTabId, false)
    clearRecovery(activeTabId).catch(() => {})
    showToast(`Saved ${tabData.fileName}`, 'success')
  }

  const handlePrint = () => invoke('print_window')

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen().catch(() => {})
    }
  }

  const handleWatermark = () => {
    if (!activeBytes()) return
    setWatermarkOpen(true)
  }

  // In-place document operations: snapshot current bytes for op-undo, reload
  // the tab with the new bytes, mark dirty. The user can then Ctrl+S to save,
  // Ctrl+Z to undo, or close-without-save to discard. Replaces the old
  // immediate-save-dialog model that forced a destination before any preview.
  const applyOpInPlace = async (
    opLabel: string,
    run: (bytes: Uint8Array) => Promise<Uint8Array>
  ) => {
    const tabId = activeTabId
    if (!tabId) return
    const bytes = activeBytes()
    if (!bytes) return
    try {
      const result = await run(bytes)
      // Tab may have been switched mid-op — write to the captured tabId only.
      if (useDocumentStore.getState().activeTabId !== tabId) return
      pushOpUndo(tabId, bytes)
      await useDocumentStore.getState().reloadFromBytes(tabId, result)
      markDirty(tabId, true)
      showToast(`${opLabel} applied. Ctrl+S to save · Ctrl+Z to undo.`, 'success')
    } catch (e) {
      showToast(`${opLabel} failed: ${e}`, 'error')
    }
  }

  const applyWatermark = async (text: string, opacity: number) => {
    setWatermarkOpen(false)
    await applyOpInPlace('Watermark', (bytes) => addTextWatermark(bytes, text, { opacity }))
  }

  const handleHeaderFooter = () => {
    if (!activeBytes()) return
    setHeaderFooterOpen(true)
  }

  const applyHeaderFooter = async (text: string, position: string) => {
    setHeaderFooterOpen(false)
    await applyOpInPlace('Header / footer', (bytes) => addHeaderFooter(bytes, text, { position }))
  }

  const handleImagesToPdf = async () => {
    const result = await open({ multiple: true, filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] })
    if (!result) return
    const paths = Array.isArray(result) ? result : [result]
    const imageList = await Promise.all(paths.map(async (p) => {
      const raw = await invoke<number[]>('read_file', { path: p })
      const lower = p.toLowerCase()
      const mimeType = lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg' : 'image/png'
      return { data: new Uint8Array(raw), mimeType }
    }))
    const pdfBytes = await imagesToPdf(imageList)
    const savePath = await save({ defaultPath: 'images.pdf', filters: [{ name: 'PDF Files', extensions: ['pdf'] }] })
    if (savePath) {
      await invoke('write_file', { path: savePath, data: Array.from(pdfBytes) })
      await openFile(savePath, 'images.pdf', pdfBytes)
    }
  }

  const handleCompressPdf = async () => {
    const before = activeBytes()?.byteLength ?? 0
    await applyOpInPlace('Compress', async (bytes) => {
      const { PDFDocument } = await import('pdf-lib')
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      const compressed = await doc.save({ useObjectStreams: true })
      const newKB = (compressed.byteLength / 1024).toFixed(0)
      const origKB = (before / 1024).toFixed(0)
      showToast(`Compressed: ${origKB} KB → ${newKB} KB`, 'info')
      return compressed
    })
  }

  const handleRemoveMetadata = async () => {
    await applyOpInPlace('Remove metadata', (bytes) => removeMetadata(bytes))
  }

  const handleRestore = async (entry: RecoveryEntry) => {
    setRecoveryEntries((prev) => prev.filter((e) => e.tabId !== entry.tabId))
    const tabId = await openFile(null, entry.fileName, entry.bytes)
    if (entry.annotationsJson) {
      try {
        const annotations = JSON.parse(entry.annotationsJson)
        const { setAnnotations } = useAnnotationStore.getState()
        setAnnotations(tabId, annotations)
      } catch { /* skip bad annotation data */ }
    }
    markDirty(tabId, true)
    clearRecovery(entry.tabId).catch(() => {})
  }

  const handleDismissRecovery = () => {
    for (const entry of recoveryEntries) clearRecovery(entry.tabId).catch(() => {})
    setRecoveryEntries([])
  }

  const handleBatesApply = async (prefix: string, startNum: number, padDigits: number, position: BatesPosition, fontSize: number) => {
    setBatesOpen(false)
    await applyOpInPlace('Bates numbers',
      (bytes) => addBatesNumbers(bytes, prefix, startNum, padDigits, position, fontSize))
  }

  const handleExportRtf = async () => {
    const pdfDoc = activeDoc()
    const tabData = activeTabData()
    if (!pdfDoc || !tabData) return
    let rtf = '{\\rtf1\\ansi\\ansicpg1252{\\fonttbl\\f0\\froman\\fcharset0 Times New Roman;}\n'
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      if (i > 1) rtf += '\\page\n'
      rtf += `{\\b Page ${i}}\\par\n`
      const page = await pdfDoc.getPage(i)
      const content = await page.getTextContent()
      const text = (content.items as Array<{ str?: string; hasEOL?: boolean }>)
        .map((item) => {
          const s = (item.str ?? '').replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}')
          return item.hasEOL ? s + '\\par\n' : s + ' '
        })
        .join('')
      rtf += text + '\\par\n'
      page.cleanup()
    }
    rtf += '}'
    const bytes = new TextEncoder().encode(rtf)
    const savePath = await save({
      defaultPath: tabData.fileName.replace(/\.pdf$/i, '.rtf'),
      filters: [{ name: 'Rich Text Format', extensions: ['rtf'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleSanitize = async (opts: SanitizeOptions) => {
    setSanitizeOpen(false)
    await applyOpInPlace('Sanitize', (bytes) => sanitizePdf(bytes, opts))
  }

  const handleResizePages = () => {
    if (!activeBytes() || !activeTabId) return
    setResizePagesOpen(true)
  }

  const applyResizePages = async (sizeName: string, keepAspect: boolean) => {
    setResizePagesOpen(false)
    await applyOpInPlace(`Resize → ${sizeName}`,
      (bytes) => resizePages(bytes, sizeName, keepAspect))
  }

  const handleSplitPages = () => {
    if (!activeDoc() || !activeBytes()) return
    setSplitPagesOpen(true)
  }

  const applySplitPages = async (spec: string) => {
    setSplitPagesOpen(false)
    const doc = activeDoc()
    const bytes = activeBytes()
    if (!doc || !bytes) return
    const numPages = doc.numPages
    const ranges = parsePageRanges(spec, numPages)
    if (!ranges.length) return
    for (const range of ranges) {
      const pdfBytes = await extractPages(bytes, range.indices)
      const savePath = await save({ defaultPath: `pages_${range.label}.pdf`, filters: [{ name: 'PDF Files', extensions: ['pdf'] }] })
      if (savePath) await invoke('write_file', { path: savePath, data: Array.from(pdfBytes) })
    }
  }

  const handleExportAnnotations = async () => {
    if (!activeTabId) return
    const annotations = getAnnotations(activeTabId)
    if (annotations.length === 0) { showToast('No annotations to export.', 'info'); return }
    const tabData = activeTabData()
    const json = JSON.stringify(annotations, null, 2)
    const bytes = new TextEncoder().encode(json)
    const savePath = await save({
      defaultPath: tabData?.fileName.replace(/\.pdf$/i, '.annotations.json') ?? 'annotations.json',
      filters: [{ name: 'JSON Files', extensions: ['json'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(bytes) })
  }

  const handleImportAnnotations = async () => {
    if (!activeTabId) return
    const result = await open({ multiple: false, filters: [{ name: 'JSON Files', extensions: ['json'] }] })
    if (!result || typeof result !== 'string') return
    try {
      const raw = await invoke<number[]>('read_file', { path: result })
      const text = new TextDecoder().decode(new Uint8Array(raw))
      const parsed = JSON.parse(text)
      if (!Array.isArray(parsed)) throw new Error('Not an array')
      const { addAnnotation, updateAnnotation } = useAnnotationStore.getState()
      for (const a of parsed) {
        const newAnnot = addAnnotation(activeTabId, a.type, a.pageIndex, a.rects)
        updateAnnotation(activeTabId, newAnnot.id, {
          color: a.color, opacity: a.opacity, contents: a.contents,
          inkStrokes: a.inkStrokes, strokeWidth: a.strokeWidth,
          lineStart: a.lineStart, lineEnd: a.lineEnd,
          imageData: a.imageData, imageMimeType: a.imageMimeType, uri: a.uri
        })
      }
      markDirty(activeTabId, true)
    } catch (e) {
      showToast(`Failed to import annotations: ${e}`, 'error')
    }
  }

  const handleOcr = async () => {
    if (!activeTabId) return
    const pdfDoc = activeDoc()
    const bytes = activeBytes()
    if (!pdfDoc || !bytes) return

    const scanned = await detectScannedPages(pdfDoc)
    ocrPendingRef.current = { bytes, scannedIndices: scanned }
    setOcrSetup({ scannedIndices: scanned, numPages: pdfDoc.numPages })
  }

  const handleOcrStart = async (lang: string, pageMode: OcrPageMode) => {
    setOcrSetup(null)
    const pending = ocrPendingRef.current
    const tabId = activeTabId
    if (!pending || !tabId) return
    const pdfDoc = activeDoc()
    if (!pdfDoc) return

    const pageIndices = pageMode === 'scanned' && pending.scannedIndices.length > 0
      ? pending.scannedIndices
      : Array.from({ length: pdfDoc.numPages }, (_, i) => i)

    ocrCancelledRef.current = false
    setOcrProgress({ current: 0, total: pageIndices.length, status: 'Starting…' })

    try {
      const result = await runOcr(pending.bytes, pdfDoc, pageIndices, setOcrProgress, ocrCancelledRef, lang)
      setOcrProgress(null)
      if (ocrCancelledRef.current) return
      if (useDocumentStore.getState().activeTabId !== tabId) return
      // Apply OCR result in-place — user reviews searchable PDF, then Ctrl+S
      // (or Ctrl+Z to revert to the un-OCR'd original).
      pushOpUndo(tabId, pending.bytes)
      await useDocumentStore.getState().reloadFromBytes(tabId, result)
      markDirty(tabId, true)
      showToast('OCR complete. Ctrl+S to save · Ctrl+Z to undo.', 'success')
    } catch (e) {
      setOcrProgress(null)
      showToast(`OCR failed: ${e}`, 'error')
      setOcrDiag({ open: true, errorContext: `OCR failed during initial load: ${e}` })
    }
  }

  const handleOcrSinglePage = async (pageNum: number, lang: string) => {
    const bytes = activeBytes()
    const pdfDoc = activeDoc()
    const tabId = activeTabId
    if (!bytes || !pdfDoc || !tabId) return
    setOcrPagePreview(null)
    ocrCancelledRef.current = false
    setOcrProgress({ current: 0, total: 1, status: `OCR page ${pageNum}…` })
    try {
      const result = await runOcr(bytes, pdfDoc, [pageNum - 1], setOcrProgress, ocrCancelledRef, lang)
      setOcrProgress(null)
      if (!ocrCancelledRef.current) {
        await useDocumentStore.getState().reloadFromBytes(tabId, result)
        markDirty(tabId, true)
        showToast(`OCR complete — page ${pageNum} is now searchable.`, 'success')
      }
    } catch (e) {
      setOcrProgress(null)
      showToast(`OCR failed: ${e}`, 'error')
    }
  }

  const handleExportFormData = async () => {
    if (!activeTabId) return
    const values = getFormValues(activeTabId)
    if (Object.keys(values).length === 0) { showToast('No form data to export.', 'info'); return }
    const tabData = activeTabData()
    const baseName = tabData?.fileName.replace(/\.pdf$/i, '') ?? 'formdata'
    const savePath = await save({
      defaultPath: baseName + '.xfdf',
      filters: [
        { name: 'XFDF Form Data', extensions: ['xfdf'] },
        { name: 'JSON', extensions: ['json'] },
      ]
    })
    if (!savePath) return
    const isJson = savePath.toLowerCase().endsWith('.json')
    const text = isJson ? JSON.stringify(values, null, 2) : generateXfdf(values)
    await invoke('write_file', { path: savePath, data: Array.from(new TextEncoder().encode(text)) })
  }

  const handleImportFormData = async () => {
    if (!activeTabId) return
    const result = await open({ multiple: false, filters: [{ name: 'Form Data (XFDF / JSON)', extensions: ['xfdf', 'json'] }] })
    if (!result || typeof result !== 'string') return
    try {
      const raw = await invoke<number[]>('read_file', { path: result })
      const text = new TextDecoder().decode(new Uint8Array(raw))
      const values: Record<string, string | boolean> = result.toLowerCase().endsWith('.xfdf')
        ? parseXfdf(text)
        : JSON.parse(text)
      const { setValue } = useFormStore.getState()
      for (const [fieldName, value] of Object.entries(values)) {
        setValue(activeTabId, fieldName, value)
      }
      markDirty(activeTabId, true)
    } catch (e) {
      showToast(`Failed to import form data: ${e}`, 'error')
    }
  }

  const handleResetForm = () => {
    if (activeTabId) clearFormTab(activeTabId)
  }

  const handleRemovePassword = async () => {
    const bytes = activeBytes()
    const tabData = activeTabData()
    if (!bytes || !tabData) return
    // rawBytes are already decrypted in memory; save them unencrypted
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const saved = await doc.save()
    const savePath = await save({
      defaultPath: tabData.fileName.replace(/\.pdf$/i, '_unlocked.pdf'),
      filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(saved) })
  }

  const handleFlattenSave = async () => {
    if (!activeTabId) return
    const tabData = activeTabData()
    const bytes = activeBytes()
    if (!tabData || !bytes) return
    const annotations = getAnnotations(activeTabId)
    const formValues = getFormValues(activeTabId)
    const flattened = await flattenAndSave(bytes, annotations, formValues)
    const savePath = await save({
      defaultPath: tabData.fileName.replace(/\.pdf$/i, '_flat.pdf'),
      filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
    })
    if (savePath) await invoke('write_file', { path: savePath, data: Array.from(flattened) })
  }

  const scrollToPage = (pageNum: number) => {
    if (viewMode === 'single') {
      if (activeTabId) useDocumentStore.getState().setCurrentPage(activeTabId, pageNum)
      return
    }
    // Scope to the viewer container — both the sidebar thumbnails and the
    // viewer pages carry [data-page] and the sidebar comes first in the DOM.
    const viewer = document.querySelector('.pdf-viewer-container')
    const el = viewer?.querySelector(`[data-page="${pageNum}"]`) as HTMLElement | null
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Mark document dirty whenever annotations or form values change for the active tab
  const prevAnnotCountRef = useRef(0)
  const prevFormCountRef = useRef(0)
  useEffect(() => {
    if (!activeTabId) return
    const annotCount = getAnnotations(activeTabId).length
    const formCount = Object.keys(getFormValues(activeTabId)).length
    if (annotCount !== prevAnnotCountRef.current) {
      prevAnnotCountRef.current = annotCount
      if (annotCount > 0) markDirty(activeTabId, true)
    }
    if (formCount !== prevFormCountRef.current) {
      prevFormCountRef.current = formCount
      if (formCount > 0) markDirty(activeTabId, true)
    }
  })

  // Auto-save every 60 seconds when document is dirty and has a file path
  useEffect(() => {
    const timer = setInterval(async () => {
      const tabData = activeTabData()
      if (!tabData?.isDirty || !tabData.filePath || !activeTabId) return
      const bytes = activeBytes()
      if (!bytes) return
      const annotations = getAnnotations(activeTabId)
      const formValues = getFormValues(activeTabId)
      try {
        const updated = await saveAnnotations(bytes, annotations, formValues)
        const autoPath = tabData.filePath + '.autosave.pdf'
        await invoke('write_file', { path: autoPath, data: Array.from(updated) })
      } catch { /* silent; don't interrupt the user */ }
    }, 60000)
    return () => clearInterval(timer)
  }, [activeTabId])

  // On startup: check IndexedDB for crash-recovery data
  useEffect(() => {
    loadRecoveries().then((entries) => {
      if (entries.length > 0) setRecoveryEntries(entries)
    }).catch(() => {})
  }, [])

  // Periodic IndexedDB crash-recovery snapshot (every 30 s) for all dirty tabs
  useEffect(() => {
    const timer = setInterval(() => {
      const { tabs, docs } = useDocumentStore.getState()
      for (const tab of tabs) {
        if (!tab.isDirty) continue
        const meta = docs[tab.id]
        if (!meta?.rawBytes) continue
        const annotations = useAnnotationStore.getState().getAnnotations(tab.id)
        saveRecovery({
          tabId: tab.id,
          fileName: tab.fileName,
          bytes: meta.rawBytes,
          annotationsJson: JSON.stringify(annotations),
          savedAt: Date.now(),
        }).catch(() => {})
      }
    }, 30000)
    return () => clearInterval(timer)
  }, [])

  // Open file passed via command-line (file association / CLI) at first launch.
  useEffect(() => {
    invoke<string | null>('get_open_with_path').then((path) => {
      if (path) openFromPath(path)
    })
  }, [])

  // Single-instance: when a second copy of PDF BOS is launched from the OS
  // (Explorer double-click, Start menu, etc), Tauri's single-instance plugin
  // forwards its argv to us as an `open-file-request` event. Open it as a new
  // tab in the existing window instead of spawning a fresh process.
  useEffect(() => {
    const appWindow = getCurrentWebviewWindow()
    let unlisten: (() => void) | undefined
    appWindow.listen<string>('open-file-request', (event) => {
      if (event.payload) openFromPath(event.payload)
    }).then((u) => { unlisten = u })
    return () => { if (unlisten) unlisten() }
  }, [])

  // Native file drag-and-drop via Tauri events
  useEffect(() => {
    const appWindow = getCurrentWebviewWindow()
    let unlisten: (() => void) | undefined
    appWindow
      .onDragDropEvent(async (event) => {
        if (event.payload.type === 'drop') {
          const pos = event.payload.position
          const dpr = window.devicePixelRatio || 1
          const cssX = pos.x / dpr
          const cssY = pos.y / dpr
          const sidebarEl = document.querySelector('[data-thumbnail-sidebar]')
          const sidebarRect = sidebarEl?.getBoundingClientRect()
          const onSidebar = sidebarRect
            && cssX >= sidebarRect.left && cssX <= sidebarRect.right
            && cssY >= sidebarRect.top && cssY <= sidebarRect.bottom

          const pdfPaths = event.payload.paths.filter(p => p.toLowerCase().endsWith('.pdf'))

          if (onSidebar && activeTabId && pdfPaths.length > 0) {
            // Insert pages from dropped PDFs into current document
            const bytes = useDocumentStore.getState().activeBytes()
            if (bytes) {
              try {
                let result = bytes
                for (const path of pdfPaths) {
                  const raw = await invoke<number[]>('read_file', { path })
                  const srcBytes = new Uint8Array(raw)
                  const numPages = useDocumentStore.getState().activeDoc()?.numPages ?? 0
                  result = await insertPagesFrom(result, srcBytes, numPages - 1)
                }
                await useDocumentStore.getState().reloadFromBytes(activeTabId, result)
                useDocumentStore.getState().markDirty(activeTabId, true)
              } catch (e) {
                showToast(`Failed to insert pages: ${e}`, 'error')
              }
            }
          } else {
            for (const path of pdfPaths) {
              openFromPath(path)
            }
          }
        }
      })
      .then((fn) => { unlisten = fn })
    return () => { unlisten?.() }
  }, [])

  // Clear search results and reset view rotation when switching tabs
  useEffect(() => {
    setSearchMatches([])
    setCurrentMatchIndex(0)
    resetViewRotation()
  }, [activeTabId])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const tag = (e.target as HTMLElement).tagName

      // Ctrl+F works even when focused on an input
      if (mod && e.key === 'f') { e.preventDefault(); setSearchVisible(!searchVisible); return }

      // Don't intercept other shortcuts when typing in an input/textarea
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      if (mod && e.key === 'o') { e.preventDefault(); handleOpen() }
      if (mod && e.key === 't') { e.preventDefault(); handleOpen() }
      if (mod && e.key === 'p') { e.preventDefault(); handlePrint() }
      if (mod && e.key === 'l') { e.preventDefault(); handleFullscreen() }
      if (e.key === 'F5') { e.preventDefault(); togglePresentationMode() }
      if (mod && e.key === 'w') {
        e.preventDefault()
        if (!activeTabId) return
        const tab = activeTabData()
        if (tab?.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes. Close anyway?`)) return
        clearRecovery(activeTabId).catch(() => {})
        closeTab(activeTabId)
      }
      if (mod && e.key === '\\') { e.preventDefault(); toggleSidebar() }
      if (e.key === 'F4') { e.preventDefault(); toggleSidebar() }
      if (mod && e.shiftKey && (e.key === 'N' || e.key === 'n')) {
        e.preventDefault()
        if (!activeTabId || !activeDoc()) return
        setGoToPageOpen(true)
      }
      if (mod && e.shiftKey && (e.key === 'S' || e.key === 's')) { e.preventDefault(); handleSave(true) }
      else if (mod && e.key === 's') { e.preventDefault(); handleSave(false) }
      // F12 = Save As (Word/Excel convention). Devtools remain reachable via right-click → Inspect.
      if (e.key === 'F12') { e.preventDefault(); handleSave(true) }
      if (mod && e.shiftKey && (e.key === 'Z' || e.key === 'z')) { e.preventDefault(); if (activeTabId) redo(activeTabId) }
      else if (mod && e.key === 'z') {
        e.preventDefault()
        if (!activeTabId) return
        // Prefer annotation undo when there's annotation history; otherwise
        // fall back to the page-op undo stack (watermark, OCR, header/footer, etc).
        const annotHas = (useAnnotationStore.getState().undoStack[activeTabId]?.length ?? 0) > 0
        if (annotHas) {
          undo(activeTabId)
        } else if (hasOpUndo(activeTabId)) {
          const prev = popOpUndo(activeTabId)
          if (prev) {
            useDocumentStore.getState().reloadFromBytes(activeTabId, prev).then(() => {
              showToast('Reverted last operation.', 'info')
            })
          }
        }
      }

      // Copy/paste annotations
      if (mod && e.key === 'c' && selectedAnnotId && activeTabId) {
        e.preventDefault()
        const annot = getAnnotations(activeTabId).find(a => a.id === selectedAnnotId)
        if (annot) annotClipboardRef.current = annot
      }
      if (mod && e.key === 'v' && activeTabId) {
        e.preventDefault()
        const src = annotClipboardRef.current
        if (!src) return
        const OFFSET = 10
        const newRects = src.rects.map(r => ({ ...r, x: r.x + OFFSET, y: r.y - OFFSET }))
        const newAnnot = addAnnotation(activeTabId, src.type, src.pageIndex, newRects)
        updateAnnotation(activeTabId, newAnnot.id, {
          color: src.color, opacity: src.opacity, contents: src.contents,
          inkStrokes: src.inkStrokes?.map(s => ({ ...s, points: [...s.points] })),
          strokeWidth: src.strokeWidth,
          lineStart: src.lineStart ? { ...src.lineStart, x: src.lineStart.x + OFFSET, y: src.lineStart.y - OFFSET } : undefined,
          lineEnd: src.lineEnd ? { ...src.lineEnd, x: src.lineEnd.x + OFFSET, y: src.lineEnd.y - OFFSET } : undefined,
          imageData: src.imageData, imageMimeType: src.imageMimeType, uri: src.uri,
          polygonPoints: src.polygonPoints ? src.polygonPoints.map((v, i) => i % 2 === 0 ? v + OFFSET : v - OFFSET) : undefined
        })
        setSelectedAnnotId(newAnnot.id)
        markDirty(activeTabId, true)
      }

      // Zoom shortcuts
      if (activeTabId && mod && (e.key === '+' || e.key === '=' || e.key === 'Add')) {
        e.preventDefault()
        const m = activeMeta(); const base = (m?.zoom ?? 1) < 0 ? 1 : (m?.zoom ?? 1)
        setZoom(activeTabId, parseFloat(Math.min(5, base + 0.25).toFixed(2)))
      }
      if (activeTabId && mod && (e.key === '-' || e.key === 'Subtract')) {
        e.preventDefault()
        const m = activeMeta(); const base = (m?.zoom ?? 1) < 0 ? 1 : (m?.zoom ?? 1)
        setZoom(activeTabId, parseFloat(Math.max(0.1, base - 0.25).toFixed(2)))
      }
      if (activeTabId && mod && e.key === '1') { e.preventDefault(); setZoom(activeTabId, 1.0) }
      if (activeTabId && mod && e.key === '2') { e.preventDefault(); setZoom(activeTabId, -1) }
      if (activeTabId && mod && e.key === '0') { e.preventDefault(); setZoom(activeTabId, -2) }

      // Delete selected annotation
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnotId && activeTabId) {
        e.preventDefault()
        deleteAnnotation(activeTabId, selectedAnnotId)
        setSelectedAnnotId(null)
      }

      // Page navigation
      if (!activeTabId) return
      const meta = activeMeta()
      const numPages = activeDoc()?.numPages ?? 0
      if (e.key === 'PageDown' && !mod) { e.preventDefault(); scrollToPage(Math.min(numPages, (meta?.currentPage ?? 1) + 1)) }
      if (e.key === 'PageUp' && !mod) { e.preventDefault(); scrollToPage(Math.max(1, (meta?.currentPage ?? 1) - 1)) }
      // Arrow keys jump to the top of the next / previous page (input/textarea
      // already excluded above, so this won't fight cursor movement in fields).
      if (e.key === 'ArrowRight' && !mod) { e.preventDefault(); scrollToPage(Math.min(numPages, (meta?.currentPage ?? 1) + 1)) }
      if (e.key === 'ArrowLeft' && !mod) { e.preventDefault(); scrollToPage(Math.max(1, (meta?.currentPage ?? 1) - 1)) }
      if (e.key === 'Home' && mod) { e.preventDefault(); scrollToPage(1) }
      if (e.key === 'End' && mod) { e.preventDefault(); scrollToPage(numPages) }

      // Search: F3 / Shift+F3
      if (e.key === 'F3') {
        e.preventDefault()
        const { searchMatches, currentMatchIndex, setCurrentMatchIndex } = useUIStore.getState()
        if (searchMatches.length === 0) return
        if (e.shiftKey) setCurrentMatchIndex((currentMatchIndex - 1 + searchMatches.length) % searchMatches.length)
        else setCurrentMatchIndex((currentMatchIndex + 1) % searchMatches.length)
      }

      // Keyboard shortcuts help
      if (!mod && (e.key === '?' || e.key === '/')) { e.preventDefault(); setShortcutsOpen((v) => !v) }

      // Annotation tool shortcuts (only when a doc is open)
      if (!mod) {
        if (e.key === 'Escape') { setActiveTool('select'); setSelectedAnnotId(null); setShortcutsOpen(false); if (presentationMode) togglePresentationMode() }
        if (e.key === 'v' || e.key === 'V') { setActiveTool('select'); setSelectedAnnotId(null) }
        if (e.key === 'h' || e.key === 'H') setActiveTool('highlight')
        if (e.key === 'u' || e.key === 'U') setActiveTool('underline')
        if (e.key === 's' || e.key === 'S') setActiveTool('strikethrough')
        if (e.key === 'n' || e.key === 'N') setActiveTool('note')
        if (e.key === 't' || e.key === 'T') setActiveTool('freetext')
        if (e.key === 'd' || e.key === 'D') setActiveTool('ink')
        if (e.key === 'r' || e.key === 'R') setActiveTool('rect')
        if (e.key === 'e' || e.key === 'E') setActiveTool('ellipse')
        if (e.key === 'l' || e.key === 'L') setActiveTool('line')
        if (e.key === 'a' || e.key === 'A') setActiveTool('arrow')
        if (e.key === 'g' || e.key === 'G') setActiveTool('signature')
        if (e.key === 'x' || e.key === 'X') setActiveTool('redact')
        if (e.key === 'i' || e.key === 'I') setActiveTool('image')
        if (e.key === 'b' || e.key === 'B') setActiveTool('stamp')
        if (e.key === 'o' || e.key === 'O') setActiveTool('polygon')
        if (e.key === 'k' || e.key === 'K') setActiveTool('link')
      }
    }
    window.addEventListener('keydown', handleKey)
    // F12 needs capture-phase so WebView2's default devtools handler doesn't
    // swallow it before our JS sees it. preventDefault + stopPropagation block
    // any downstream interpretation.
    const handleF12 = (e: KeyboardEvent) => {
      if (e.key === 'F12' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (activeTabId) handleSave(true)
      }
    }
    window.addEventListener('keydown', handleF12, { capture: true })
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('keydown', handleF12, { capture: true })
    }
  }, [activeTabId, selectedAnnotId])

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = sidebarWidth
    const onMove = (ev: MouseEvent) => {
      const newW = Math.min(500, Math.max(120, startW + ev.clientX - startX))
      setSidebarWidth(newW)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const themeClass = theme === 'dark' ? 'dark' : ''

  return (
    <div
      className={`flex flex-col h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 ${themeClass} ${theme === 'sepia' ? 'sepia-mode' : ''}`}
    >
      {!presentationMode && <div data-no-print><TabBar onOpen={handleOpen} /></div>}
      {!presentationMode && <div data-no-print><Toolbar onOpen={handleOpen} onSave={() => handleSave(false)} onSaveAs={() => handleSave(true)} onDiagnoseOcr={() => setOcrDiag({ open: true })} onMerge={handleMerge} onExportPng={handleExportPng} onExportAllPng={handleExportAllPng} onExportText={handleExportText} onPrint={handlePrint} onFlatten={handleFlattenSave} onWatermark={handleWatermark} onHeaderFooter={handleHeaderFooter} onImagesToPdf={handleImagesToPdf} onRemoveMetadata={handleRemoveMetadata} onSplitPages={handleSplitPages} onResetForm={handleResetForm} onRemovePassword={handleRemovePassword} onFullscreen={handleFullscreen} onExportAnnotations={handleExportAnnotations} onImportAnnotations={handleImportAnnotations} onShowShortcuts={() => setShortcutsOpen(true)} onOcr={handleOcr} onProperties={() => setPropertiesOpen(true)} onCompress={handleCompressPdf} onExportFormData={handleExportFormData} onImportFormData={handleImportFormData} onResizePages={handleResizePages} onSanitize={() => setSanitizeOpen(true)} onBatesNumbers={() => setBatesOpen(true)} onExportRtf={handleExportRtf} onExportHtml={handleExportHtml} onExportDocx={handleExportDocx} onOfficeToPdf={handleOfficeToPdf} /></div>}
      {!presentationMode && activeDoc() && <div data-no-print><AnnotationToolbar /></div>}
      <div className="flex flex-1 overflow-hidden">
        {!presentationMode && (
          <div data-no-print className="flex shrink-0 overflow-hidden">
            <div data-thumbnail-sidebar style={{ width: sidebarWidth, flexShrink: 0 }} className="overflow-hidden">
              <Sidebar onOcrPage={(pageNum) => setOcrPagePreview(pageNum)} />
            </div>
            <div
              className="w-1 shrink-0 bg-gray-300 dark:bg-gray-600 hover:bg-blue-400 dark:hover:bg-blue-500 cursor-col-resize transition-colors"
              onMouseDown={startSidebarResize}
              title="Drag to resize sidebar"
            />
          </div>
        )}
        <main className="flex-1 overflow-hidden relative pdf-viewer-container">
          {activeDoc() ? <PdfViewer /> : <WelcomeScreen onOpen={handleOpen} onOpenPath={openFromPath} />}
          {presentationMode && (
            <button
              onClick={togglePresentationMode}
              className="absolute top-2 right-2 px-2 py-1 text-xs bg-black/40 text-white rounded opacity-0 hover:opacity-100 transition-opacity z-50"
              title="Exit presentation mode (Esc or F5)"
            >
              Exit presentation (Esc)
            </button>
          )}
        </main>
      </div>
      {!presentationMode && <div data-no-print><StatusBar /></div>}
      {batesOpen && activeDoc() && (
        <BatesModal
          totalPages={activeDoc()!.numPages}
          onApply={handleBatesApply}
          onCancel={() => setBatesOpen(false)}
        />
      )}
      {recoveryEntries.length > 0 && (
        <RecoveryDialog
          entries={recoveryEntries}
          onRestore={handleRestore}
          onDismiss={handleDismissRecovery}
        />
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {propertiesOpen && <DocumentPropertiesModal onClose={() => setPropertiesOpen(false)} />}
      {sanitizeOpen && (
        <SanitizeModal
          onApply={handleSanitize}
          onCancel={() => setSanitizeOpen(false)}
        />
      )}
      {ocrPagePreview !== null && activeDoc() && (
        <OcrPagePreviewModal
          pageNum={ocrPagePreview}
          pdfDoc={activeDoc()!}
          onApply={(lang) => handleOcrSinglePage(ocrPagePreview, lang)}
          onCancel={() => setOcrPagePreview(null)}
        />
      )}
      {ocrSetup && (
        <OcrSetupModal
          scannedCount={ocrSetup.scannedIndices.length}
          totalPages={ocrSetup.numPages}
          onStart={handleOcrStart}
          onCancel={() => { setOcrSetup(null); ocrPendingRef.current = null }}
        />
      )}
      {ocrProgress && (
        <OcrProgressModal
          progress={ocrProgress}
          onCancel={() => { ocrCancelledRef.current = true; setOcrProgress(null) }}
        />
      )}
      {ocrDiag.open && (
        <OcrDiagnosticsModal
          errorContext={ocrDiag.errorContext}
          onClose={() => setOcrDiag({ open: false })}
        />
      )}
      {pwdPending && (
        <PasswordDialog
          fileName={pwdPending.fileName}
          isWrong={pwdPending.wrong}
          onSubmit={async (pwd) => {
            const pending = pwdPending
            setPwdPending(null)
            try {
              await openFile(pending.filePath, pending.fileName, pending.data, pwd)
              if (pending.filePath) await invoke('add_recent_file', { filePath: pending.filePath })
            } catch {
              setPwdPending({ ...pending, wrong: true })
            }
          }}
          onCancel={() => setPwdPending(null)}
        />
      )}
      {watermarkOpen && (
        <WatermarkModal
          onApply={applyWatermark}
          onClose={() => setWatermarkOpen(false)}
        />
      )}
      {headerFooterOpen && (
        <HeaderFooterModal
          onApply={applyHeaderFooter}
          onClose={() => setHeaderFooterOpen(false)}
        />
      )}
      {resizePagesOpen && (
        <ResizePagesModal
          onApply={applyResizePages}
          onClose={() => setResizePagesOpen(false)}
        />
      )}
      {splitPagesOpen && activeDoc() && (
        <SplitPagesModal
          numPages={activeDoc()!.numPages}
          onApply={applySplitPages}
          onClose={() => setSplitPagesOpen(false)}
        />
      )}
      {goToPageOpen && activeDoc() && (
        <GoToPageModal
          numPages={activeDoc()!.numPages}
          currentPage={activeMeta()?.currentPage ?? 1}
          onGo={(n) => {
            if (viewMode === 'single' && activeTabId) {
              useDocumentStore.getState().setCurrentPage(activeTabId, n)
            } else {
              const el = document.querySelector(`[data-page="${n}"]`) as HTMLElement | null
              el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          }}
          onClose={() => setGoToPageOpen(false)}
        />
      )}
      <Toaster />
    </div>
  )
}
