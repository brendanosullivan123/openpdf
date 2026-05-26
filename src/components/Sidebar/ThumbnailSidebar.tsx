import { useEffect, useRef, useCallback, useState } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { useDocumentStore } from '../../stores/documentStore'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useUIStore } from '../../stores/uiStore'
import { cropPage, deletePage, rotatePage, reorderPages, insertBlankPage, insertPagesFrom } from '../../utils/pdfPageOps'
import { CropModal } from '../CropModal'

const THUMB_SCALE = 0.25

interface CtxMenu { pageNum: number; x: number; y: number }

interface Props {
  onOcrPage?: (pageNum: number) => void
}

export function ThumbnailSidebar({ onOcrPage }: Props) {
  const { activeDoc, activeTabId, activeMeta, activeBytes, reloadFromBytes, markDirty } = useDocumentStore()
  const { removePageAnnotations, remapPageIndices } = useAnnotationStore()
  const { viewMode } = useUIStore()
  const pdfDoc = activeDoc()
  const meta = activeMeta()
  const tabId = activeTabId!
  const [numPages, setNumPages] = useState(0)
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const renderedRef = useRef<Set<number>>(new Set())
  const containerRef = useRef<HTMLDivElement>(null)

  // Drag-to-reorder state
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  // Context menu state
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null)
  const [busy, setBusy] = useState(false)
  const [cropModalState, setCropModalState] = useState<{ pageNum: number; w: number; h: number } | null>(null)

  useEffect(() => {
    if (!pdfDoc) return
    setNumPages(pdfDoc.numPages)
    thumbRefs.current = new Array(pdfDoc.numPages).fill(null)
    renderedRef.current.clear()
  }, [pdfDoc])

  // Close context menu on outside click
  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [ctxMenu])

  const renderThumb = useCallback(
    async (pageNum: number) => {
      if (!pdfDoc || renderedRef.current.has(pageNum)) return
      const canvas = thumbRefs.current[pageNum - 1]
      if (!canvas) return
      renderedRef.current.add(pageNum)
      const page: PDFPageProxy = await pdfDoc.getPage(pageNum)
      const viewport = page.getViewport({ scale: THUMB_SCALE })
      canvas.width = viewport.width
      canvas.height = viewport.height
      canvas.style.width = `${Math.round(viewport.width)}px`
      canvas.style.height = `${Math.round(viewport.height)}px`
      const ctx = canvas.getContext('2d')!
      await page.render({ canvasContext: ctx, viewport }).promise
      page.cleanup()
    },
    [pdfDoc]
  )

  useEffect(() => {
    if (!pdfDoc || numPages === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const num = parseInt((entry.target as HTMLElement).dataset.page ?? '0')
            if (num > 0) renderThumb(num)
          }
        })
      },
      { root: containerRef.current, rootMargin: '100px 0px', threshold: 0 }
    )
    const wrappers = containerRef.current?.querySelectorAll('[data-page]')
    wrappers?.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [pdfDoc, numPages, renderThumb])

  const scrollToPage = (pageNum: number) => {
    if (viewMode === 'single') {
      if (activeTabId) useDocumentStore.getState().setCurrentPage(activeTabId, pageNum)
      return
    }
    // Both the sidebar thumbnail and the main viewer page carry a [data-page]
    // attribute. Scope the lookup to the viewer container so we don't end up
    // scrolling the sidebar's own thumbnail (which is what document.querySelector
    // would find — the sidebar comes first in the DOM).
    const viewer = document.querySelector('.pdf-viewer-container')
    const viewerPage = viewer?.querySelector(`[data-page="${pageNum}"]`) as HTMLElement | null
    viewerPage?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Page operations
  const doDelete = async (pageNum: number) => {
    const bytes = activeBytes()
    if (!bytes || numPages <= 1) return
    setBusy(true)
    try {
      const newBytes = await deletePage(bytes, pageNum - 1)
      removePageAnnotations(tabId, pageNum - 1)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doRotate = async (pageNum: number, delta: number) => {
    const bytes = activeBytes()
    if (!bytes) return
    setBusy(true)
    try {
      const newBytes = await rotatePage(bytes, pageNum - 1, delta)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doExtractPage = async (pageNum: number) => {
    const bytes = activeBytes()
    if (!bytes) return
    setBusy(true)
    try {
      const extracted = await reorderPages(bytes, [pageNum - 1])
      const savePath = await save({
        defaultPath: `page-${pageNum}.pdf`,
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
      })
      if (savePath) await invoke('write_file', { path: savePath, data: Array.from(extracted) })
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doDuplicatePage = async (pageNum: number) => {
    const bytes = activeBytes()
    if (!bytes) return
    setBusy(true)
    try {
      const { PDFDocument } = await import('pdf-lib')
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      const [copied] = await doc.copyPages(doc, [pageNum - 1])
      doc.insertPage(pageNum, copied)
      const newBytes = await doc.save()
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doInsertBlank = async (afterPageNum: number) => {
    const bytes = activeBytes()
    if (!bytes || !pdfDoc) return
    setBusy(true)
    try {
      const page = await pdfDoc.getPage(afterPageNum)
      const vp = page.getViewport({ scale: 1 })
      page.cleanup()
      const newBytes = await insertBlankPage(bytes, afterPageNum - 1, vp.width, vp.height)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doCropPage = async (pageNum: number) => {
    const pdfDoc = activeDoc()
    if (!pdfDoc) return
    const page = await pdfDoc.getPage(pageNum)
    const vp = page.getViewport({ scale: 1 })
    page.cleanup()
    setCtxMenu(null)
    setCropModalState({ pageNum, w: vp.width, h: vp.height })
  }

  const applyCrop = async (left: number, top: number, right: number, bottom: number) => {
    if (!cropModalState) return
    const bytes = activeBytes()
    if (!bytes) return
    setBusy(true)
    setCropModalState(null)
    try {
      const newBytes = await cropPage(bytes, cropModalState.pageNum - 1, left, bottom, right, top)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
    }
  }

  const doInsertFromPdf = async (afterPageNum: number) => {
    const bytes = activeBytes()
    if (!bytes) return
    const result = await open({ multiple: false, filters: [{ name: 'PDF Files', extensions: ['pdf'] }] })
    if (!result) return
    const sourcePath = Array.isArray(result) ? result[0] : result
    setBusy(true)
    try {
      const sourceRaw = await invoke<number[]>('read_file', { path: sourcePath })
      const sourceBytes = new Uint8Array(sourceRaw)
      const newBytes = await insertPagesFrom(bytes, sourceBytes, afterPageNum - 1)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setCtxMenu(null)
    }
  }

  const doReorder = async (dragIdx: number, dropIdx: number) => {
    const bytes = activeBytes()
    if (!bytes || dragIdx === dropIdx) return
    setBusy(true)
    try {
      // Build new page order: list of original indices in their new positions
      const order = Array.from({ length: numPages }, (_, i) => i)
      const [removed] = order.splice(dragIdx, 1)
      order.splice(dropIdx > dragIdx ? dropIdx - 1 : dropIdx, 0, removed)
      const newBytes = await reorderPages(bytes, order)
      remapPageIndices(tabId, order)
      await reloadFromBytes(tabId, newBytes)
      markDirty(tabId, true)
    } finally {
      setBusy(false)
      setDragIndex(null)
      setDropIndex(null)
    }
  }

  if (!pdfDoc || numPages === 0) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  const currentPage = meta?.currentPage ?? 1

  // Action-toolbar buttons: each operates on the currently-visible page.
  // Drag-to-reorder remains the primary way to move pages around.
  const ToolbarBtn = ({ onClick, disabled, title, d }: {
    onClick: () => void; disabled?: boolean; title: string; d: string
  }) => (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      aria-label={title}
      className="w-7 h-7 flex items-center justify-center rounded text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
    >
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  )

  return (
    <>
    <div ref={containerRef} className="flex flex-col items-center gap-1 py-2 px-1 relative select-none">
      {/* Page action toolbar — sticky at the top of the panel */}
      <div className="sticky top-0 z-10 w-full -mx-1 px-1 py-1 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wide text-gray-400 px-1" title={`Operating on page ${currentPage}`}>
          p.{currentPage}
        </span>
        <div className="flex items-center gap-0.5">
          <ToolbarBtn title={`Rotate page ${currentPage} 90° CCW`}
            onClick={() => doRotate(currentPage, -90)}
            d="M4 10a6 6 0 1 0 1.76-4.24 M4 4v5h5" />
          <ToolbarBtn title={`Rotate page ${currentPage} 90° CW`}
            onClick={() => doRotate(currentPage, 90)}
            d="M16 10a6 6 0 1 1-1.76-4.24 M16 4v5h-5" />
          <span className="w-px h-4 bg-gray-300 dark:bg-gray-600 mx-0.5" />
          <ToolbarBtn title={`Insert blank page after page ${currentPage}`}
            onClick={() => doInsertBlank(currentPage)}
            d="M5 4h7l3 3v9H5z M10 9v6 M7 12h6" />
          <ToolbarBtn title={`Insert pages from PDF after page ${currentPage}`}
            onClick={() => doInsertFromPdf(currentPage)}
            d="M5 6h7l3 3v8H5z M3 4h7l3 3v1 M10 11v4 M8 13h4" />
          <ToolbarBtn title={`Duplicate page ${currentPage}`}
            onClick={() => doDuplicatePage(currentPage)}
            d="M7 3h7l3 3v9H7z M3 7v10h10" />
          <ToolbarBtn title={`Extract page ${currentPage} to a new PDF`}
            onClick={() => doExtractPage(currentPage)}
            d="M5 4h7l3 3v9H5z M10 8v6 M7 11l3 3 3-3" />
          <span className="w-px h-4 bg-gray-300 dark:bg-gray-600 mx-0.5" />
          <ToolbarBtn title={numPages <= 1 ? 'Cannot delete the only page' : `Delete page ${currentPage}`}
            disabled={numPages <= 1}
            onClick={() => doDelete(currentPage)}
            d="M4 6h12 M7 6V4h6v2 M6 6l1 11h6l1-11 M9 9v5 M11 9v5" />
        </div>
      </div>

      {busy && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/70 dark:bg-gray-800/70 z-40">
          <span className="text-xs text-gray-500">Working…</span>
        </div>
      )}

      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
        <div key={pageNum} className="w-full flex flex-col items-center">
          {/* Drop indicator above this item */}
          {dropIndex === pageNum - 1 && dragIndex !== pageNum - 1 && (
            <div className="w-full h-0.5 bg-blue-500 rounded mb-0.5" />
          )}

          <div
            data-page={pageNum}
            draggable
            onClick={() => scrollToPage(pageNum)}
            onContextMenu={(e) => {
              e.preventDefault()
              setCtxMenu({ pageNum, x: e.clientX, y: e.clientY })
            }}
            onDragStart={() => setDragIndex(pageNum - 1)}
            onDragOver={(e) => {
              e.preventDefault()
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              const mid = rect.top + rect.height / 2
              setDropIndex(e.clientY < mid ? pageNum - 1 : pageNum)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragIndex !== null && dropIndex !== null) doReorder(dragIndex, dropIndex)
            }}
            onDragEnd={() => { setDragIndex(null); setDropIndex(null) }}
            className={`cursor-pointer rounded p-1 w-full flex flex-col items-center transition-opacity ${
              pageNum === currentPage
                ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-900'
                : 'hover:bg-gray-200 dark:hover:bg-gray-700'
            } ${dragIndex === pageNum - 1 ? 'opacity-40' : ''}`}
            title={`Page ${pageNum} — right-click for options`}
          >
            <canvas
              ref={(el) => { thumbRefs.current[pageNum - 1] = el }}
              style={{ display: 'block', maxWidth: 140 }}
              className="bg-white shadow-sm"
            />
            <p className="text-center text-xs text-gray-500 mt-0.5">{pageNum}</p>
          </div>
        </div>
      ))}

      {/* Drop indicator at the very end */}
      {dropIndex === numPages && dragIndex !== numPages - 1 && (
        <div className="w-full h-0.5 bg-blue-500 rounded mt-0.5" />
      )}

      {/* Context menu */}
      {ctxMenu && (
        <div
          className="fixed z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg py-1 text-sm min-w-[160px]"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doRotate(ctxMenu.pageNum, 90)}
          >
            Rotate CW 90°
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doRotate(ctxMenu.pageNum, -90)}
          >
            Rotate CCW 90°
          </button>
          <div className="my-1 border-t border-gray-200 dark:border-gray-600" />
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doCropPage(ctxMenu.pageNum)}
          >
            Crop Page…
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doDuplicatePage(ctxMenu.pageNum)}
          >
            Duplicate Page
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doExtractPage(ctxMenu.pageNum)}
          >
            Extract This Page…
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={async () => {
              const bytes = activeBytes()
              if (!bytes || !pdfDoc) return
              setBusy(true)
              setCtxMenu(null)
              try {
                const pageNum = ctxMenu.pageNum
                const page = await pdfDoc.getPage(pageNum)
                const vp = page.getViewport({ scale: 1 })
                page.cleanup()
                // insertBlankPage(bytes, afterIndex, w, h): afterIndex = pageNum - 2 inserts before pageNum
                const newBytes = await insertBlankPage(bytes, pageNum - 2, vp.width, vp.height)
                await reloadFromBytes(tabId, newBytes)
                markDirty(tabId, true)
              } finally { setBusy(false) }
            }}
          >
            Insert Blank Page Before
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doInsertBlank(ctxMenu.pageNum)}
          >
            Insert Blank Page After
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={() => doInsertFromPdf(ctxMenu.pageNum)}
          >
            Insert Pages From PDF…
          </button>
          {onOcrPage && (
            <>
              <div className="my-1 border-t border-gray-200 dark:border-gray-600" />
              <button
                className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => { onOcrPage(ctxMenu.pageNum); setCtxMenu(null) }}
              >
                OCR Preview for this page…
              </button>
            </>
          )}
          <div className="my-1 border-t border-gray-200 dark:border-gray-600" />
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 disabled:opacity-40"
            disabled={numPages <= 1}
            onClick={() => doDelete(ctxMenu.pageNum)}
          >
            Delete Page
          </button>
        </div>
      )}
    </div>
    {cropModalState && (
      <CropModal
        pageNum={cropModalState.pageNum}
        pageWidth={cropModalState.w}
        pageHeight={cropModalState.h}
        onApply={applyCrop}
        onClose={() => setCropModalState(null)}
      />
    )}
    </>
  )
}
