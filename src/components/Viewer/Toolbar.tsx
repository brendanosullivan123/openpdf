import { useRef, useState, useEffect } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import type { Theme, ViewMode } from '@shared/types'

const ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0]

interface Props {
  onOpen: () => void
  onSave: () => void
  onSaveAs: () => void
  onDiagnoseOcr: () => void
  onMerge: () => void
  onExportPng: () => void
  onExportAllPng: () => void
  onExportText: () => void
  onPrint: () => void
  onFullscreen: () => void
  onFlatten: () => void
  onWatermark: () => void
  onHeaderFooter: () => void
  onImagesToPdf: () => void
  onRemoveMetadata: () => void
  onSplitPages: () => void
  onResetForm: () => void
  onRemovePassword: () => void
  onExportAnnotations: () => void
  onImportAnnotations: () => void
  onShowShortcuts: () => void
  onOcr: () => void
  onProperties: () => void
  onCompress: () => void
  onExportFormData: () => void
  onImportFormData: () => void
  onResizePages: () => void
  onSanitize: () => void
  onBatesNumbers: () => void
  onExportRtf: () => void
  onExportHtml: () => void
  onExportDocx: () => void
  onOfficeToPdf: () => void
}

export function Toolbar({ onOpen, onSave, onSaveAs, onDiagnoseOcr, onMerge, onExportPng, onExportAllPng, onExportText, onPrint, onFullscreen, onFlatten, onWatermark, onHeaderFooter, onImagesToPdf, onRemoveMetadata, onSplitPages, onResetForm, onRemovePassword, onExportAnnotations, onImportAnnotations, onShowShortcuts, onOcr, onProperties, onCompress, onExportFormData, onImportFormData, onResizePages, onSanitize, onBatesNumbers, onExportRtf, onExportHtml, onExportDocx, onOfficeToPdf }: Props) {
  const { activeTabId, activeMeta, activeDoc, setZoom } = useDocumentStore()
  const {
    searchVisible, searchQuery, setSearchVisible, setSearchQuery,
    searchCaseSensitive, toggleSearchCaseSensitive,
    theme, setTheme, searchMatches, currentMatchIndex, setCurrentMatchIndex,
    viewRotation, rotateView, resetViewRotation, presentationMode, togglePresentationMode,
    viewMode, setViewMode
  } = useUIStore()
  const searchRef = useRef<HTMLInputElement>(null)
  const [pageInput, setPageInput] = useState('')
  const meta = activeMeta()
  const doc = activeDoc()
  const zoom = meta?.zoom ?? 1.0
  const numPages = doc?.numPages ?? 0

  const adjustZoom = (delta: number) => {
    if (!activeTabId) return
    const base = zoom < 0 ? 1.0 : zoom
    const next = Math.min(5.0, Math.max(0.1, base + delta))
    setZoom(activeTabId, parseFloat(next.toFixed(2)))
  }

  const applyZoomPreset = (value: string) => {
    if (!activeTabId) return
    if (value === 'fit-width') setZoom(activeTabId, -1)
    else if (value === 'fit-page') setZoom(activeTabId, -2)
    else setZoom(activeTabId, parseFloat(value))
  }

  const toggleSearch = () => setSearchVisible(!searchVisible)

  useEffect(() => {
    if (searchVisible) setTimeout(() => searchRef.current?.focus(), 50)
  }, [searchVisible])

  const jumpToPage = (raw: string) => {
    const n = parseInt(raw)
    if (!isNaN(n) && n >= 1 && n <= numPages) {
      if (viewMode === 'single') {
        if (activeTabId) useDocumentStore.getState().setCurrentPage(activeTabId, n)
      } else {
        const el = document.querySelector(`[data-page="${n}"]`) as HTMLElement | null
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
    setPageInput('')
  }

  const zoomLabel =
    zoom === -1 ? 'Fit Width' : zoom === -2 ? 'Fit Page' : `${Math.round(zoom * 100)}%`

  return (
    <div className="flex items-center gap-1 px-2 py-1 bg-gray-50 dark:bg-gray-800 border-b border-gray-300 dark:border-gray-700 shrink-0 flex-wrap">
      {/* File actions */}
      <button onClick={onOpen} className="toolbar-btn" title="Open (Ctrl+O)" aria-label="Open">📂</button>
      <button onClick={onSave} className="toolbar-btn" title="Save (Ctrl+S)" aria-label="Save" disabled={!activeTabId}>💾</button>
      <button onClick={onSaveAs} className="toolbar-btn" title="Save As… (Ctrl+Shift+S or F12)" aria-label="Save As" disabled={!activeTabId}>💾⇣</button>
      <button onClick={onPrint} className="toolbar-btn" title="Print (Ctrl+P)" aria-label="Print" disabled={!activeTabId}>🖨</button>
      <button onClick={onFullscreen} className="toolbar-btn" title="Fullscreen (Ctrl+L)" aria-label="Fullscreen">⛶</button>
      <button
        onClick={togglePresentationMode}
        className={`toolbar-btn text-xs ${presentationMode ? 'bg-blue-100 dark:bg-blue-900' : ''}`}
        title="Presentation mode — hides all chrome (F5 or Esc to exit)"
        aria-label="Presentation mode"
        disabled={!activeTabId}
      >▶</button>
      <ToolsMenu
        hasDoc={!!activeTabId}
        onSaveAs={onSaveAs}
        onDiagnoseOcr={onDiagnoseOcr}
        onMerge={onMerge}
        onExportPng={onExportPng}
        onExportAllPng={onExportAllPng}
        onExportText={onExportText}
        onFlatten={onFlatten}
        onWatermark={onWatermark}
        onHeaderFooter={onHeaderFooter}
        onExportAnnotations={onExportAnnotations}
        onImportAnnotations={onImportAnnotations}
        onImagesToPdf={onImagesToPdf}
        onRemoveMetadata={onRemoveMetadata}
        onSplitPages={onSplitPages}
        onResetForm={onResetForm}
        onRemovePassword={onRemovePassword}
        onOcr={onOcr}
        onProperties={onProperties}
        onCompress={onCompress}
        onExportFormData={onExportFormData}
        onImportFormData={onImportFormData}
        onResizePages={onResizePages}
        onSanitize={onSanitize}
        onBatesNumbers={onBatesNumbers}
        onExportRtf={onExportRtf}
        onExportHtml={onExportHtml}
        onExportDocx={onExportDocx}
        onOfficeToPdf={onOfficeToPdf}
      />

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* Page navigation */}
      {activeTabId && (
        <div className="flex items-center gap-1 text-xs">
          <span className="text-gray-500 dark:text-gray-400">p.</span>
          <input
            type="number"
            min={1}
            max={numPages}
            value={pageInput}
            placeholder={String(meta?.currentPage ?? 1)}
            onChange={(e) => setPageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jumpToPage(pageInput)
              if (e.key === 'Escape') setPageInput('')
            }}
            onBlur={() => { if (pageInput) jumpToPage(pageInput) }}
            className="w-10 text-center text-xs px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
            title="Jump to page"
            aria-label="Page number"
          />
          <span className="text-gray-400">/ {numPages}</span>
        </div>
      )}

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* Zoom controls */}
      <button onClick={() => adjustZoom(-0.25)} className="toolbar-btn" title="Zoom Out" aria-label="Zoom out" disabled={!activeTabId}>−</button>

      <select
        value={zoom === -1 ? 'fit-width' : zoom === -2 ? 'fit-page' : zoom}
        onChange={(e) => applyZoomPreset(e.target.value)}
        className="text-xs px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 disabled:opacity-50"
        disabled={!activeTabId}
        aria-label="Zoom level"
        title={zoomLabel}
      >
        <option value="fit-width">Fit Width</option>
        <option value="fit-page">Fit Page</option>
        {ZOOM_PRESETS.map((z) => (
          <option key={z} value={z}>{Math.round(z * 100)}%</option>
        ))}
      </select>

      <button onClick={() => adjustZoom(0.25)} className="toolbar-btn" title="Zoom In" aria-label="Zoom in" disabled={!activeTabId}>+</button>

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* View rotation (does not modify PDF) */}
      <button
        onClick={rotateView}
        className={`toolbar-btn text-xs ${viewRotation !== 0 ? 'bg-amber-100 dark:bg-amber-900' : ''}`}
        title={viewRotation !== 0 ? `View rotated ${viewRotation}° (click to continue rotating)` : 'Rotate view (does not modify PDF)'}
        aria-label="Rotate view"
        disabled={!activeTabId}
      >⟳</button>
      {viewRotation !== 0 && (
        <button
          onClick={resetViewRotation}
          className="toolbar-btn text-xs text-amber-700 dark:text-amber-300"
          title="Reset view rotation"
          aria-label="Reset rotation"
        >{viewRotation}°×</button>
      )}

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* View mode */}
      <select
        value={viewMode}
        onChange={(e) => setViewMode(e.target.value as ViewMode)}
        className="text-xs px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
        title="Page layout"
        aria-label="View mode"
        disabled={!activeTabId}
      >
        <option value="continuous">≡ Continuous</option>
        <option value="single">□ Single page</option>
        <option value="two-up">□□ Two-up</option>
      </select>

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* Theme selector */}
      <select
        value={theme}
        onChange={(e) => setTheme(e.target.value as Theme)}
        className="text-xs px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 ml-auto"
        title="Color theme"
        aria-label="Theme"
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="sepia">Sepia</option>
      </select>

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* Shortcuts help */}
      <button
        onClick={onShowShortcuts}
        className="toolbar-btn text-xs font-bold"
        title="Keyboard shortcuts (?)"
        aria-label="Keyboard shortcuts"
      >?</button>

      {/* Search toggle */}
      <button
        onClick={toggleSearch}
        className={`toolbar-btn ${searchVisible ? 'bg-blue-100 dark:bg-blue-900' : ''}`}
        title="Find (Ctrl+F)"
        aria-label="Search"
        disabled={!activeTabId}
      >
        🔍
      </button>

      {searchVisible && (
        <>
          <input
            ref={searchRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { setSearchVisible(false); setSearchQuery('') }
              if (e.key === 'Enter') {
                if (searchMatches.length === 0) return
                setCurrentMatchIndex((currentMatchIndex + 1) % searchMatches.length)
              }
            }}
            placeholder="Find in document…"
            className="text-sm px-2 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 w-44"
            aria-label="Search query"
          />
          <button
            onClick={toggleSearchCaseSensitive}
            className={`toolbar-btn text-xs font-mono font-bold ${searchCaseSensitive ? 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300' : 'text-gray-400'}`}
            title={searchCaseSensitive ? 'Case sensitive (click to disable)' : 'Case insensitive (click to enable)'}
            aria-label="Toggle case sensitive search"
          >Aa</button>
          {searchMatches.length > 0 && (
            <>
              <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                {currentMatchIndex + 1} / {searchMatches.length}
              </span>
              <button
                onClick={() => setCurrentMatchIndex((currentMatchIndex - 1 + searchMatches.length) % searchMatches.length)}
                className="toolbar-btn text-xs"
                title="Previous match"
                aria-label="Previous match"
              >▲</button>
              <button
                onClick={() => setCurrentMatchIndex((currentMatchIndex + 1) % searchMatches.length)}
                className="toolbar-btn text-xs"
                title="Next match"
                aria-label="Next match"
              >▼</button>
            </>
          )}
          {searchQuery.trim() && searchMatches.length === 0 && (
            <span className="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap">No results</span>
          )}
        </>
      )}
    </div>
  )
}

function ToolsMenu({ hasDoc, onSaveAs, onDiagnoseOcr, onMerge, onExportPng, onExportAllPng, onExportText, onFlatten, onWatermark, onHeaderFooter, onExportAnnotations, onImportAnnotations, onImagesToPdf, onRemoveMetadata, onSplitPages, onResetForm, onRemovePassword, onOcr, onProperties, onCompress, onExportFormData, onImportFormData, onResizePages, onSanitize, onBatesNumbers, onExportRtf, onExportHtml, onExportDocx, onOfficeToPdf }: {
  hasDoc: boolean
  onSaveAs: () => void
  onDiagnoseOcr: () => void
  onMerge: () => void
  onExportPng: () => void
  onExportAllPng: () => void
  onExportText: () => void
  onFlatten: () => void
  onWatermark: () => void
  onHeaderFooter: () => void
  onExportAnnotations: () => void
  onImportAnnotations: () => void
  onImagesToPdf: () => void
  onRemoveMetadata: () => void
  onSplitPages: () => void
  onResetForm: () => void
  onRemovePassword: () => void
  onOcr: () => void
  onProperties: () => void
  onCompress: () => void
  onExportFormData: () => void
  onImportFormData: () => void
  onResizePages: () => void
  onSanitize: () => void
  onBatesNumbers: () => void
  onExportRtf: () => void
  onExportHtml: () => void
  onExportDocx: () => void
  onOfficeToPdf: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const item = (label: string, action: () => void, disabled = false) => (
    <button
      key={label}
      onClick={() => { setOpen(false); action() }}
      disabled={disabled}
      className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
    >
      {label}
    </button>
  )

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`toolbar-btn ${open ? 'bg-blue-100 dark:bg-blue-900' : ''}`}
        title="Tools menu"
        aria-label="Tools"
      >
        Tools ▾
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded shadow-lg py-1 min-w-[180px] max-h-[70vh] overflow-y-auto">
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">Document</div>
          {item('Document properties…', onProperties, !hasDoc)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">File</div>
          {item('Save As…  (Ctrl+Shift+S · F12)', onSaveAs, !hasDoc)}
          {item('Merge PDFs…', onMerge)}
          {item('Images → PDF…', onImagesToPdf)}
          {item('Office → PDF (Word/Excel/PPT)…', onOfficeToPdf)}
          {item('Split pages…', onSplitPages, !hasDoc)}
          {item('Resize pages to standard size…', onResizePages, !hasDoc)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">Export</div>
          {item('Export page as PNG', onExportPng, !hasDoc)}
          {item('Export all pages as PNG…', onExportAllPng, !hasDoc)}
          {item('Export text (.txt)', onExportText, !hasDoc)}
          {item('Export to Word (.rtf)…', onExportRtf, !hasDoc)}
          {item('Export to Word (.docx)…', onExportDocx, !hasDoc)}
          {item('Export to HTML…', onExportHtml, !hasDoc)}
          {item('Export annotations (.json)', onExportAnnotations, !hasDoc)}
          {item('Import annotations (.json)…', onImportAnnotations, !hasDoc)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">Page content</div>
          {item('Add watermark…', onWatermark, !hasDoc)}
          {item('Add header/footer…', onHeaderFooter, !hasDoc)}
          {item('Add Bates numbers…', onBatesNumbers, !hasDoc)}
          {item('Flatten & Save As…', onFlatten, !hasDoc)}
          {item('Compress PDF (Save As…)', onCompress, !hasDoc)}
          {item('Remove metadata', onRemoveMetadata, !hasDoc)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">Forms</div>
          {item('Export form data (.json)…', onExportFormData, !hasDoc)}
          {item('Import form data (.json)…', onImportFormData, !hasDoc)}
          {item('Reset form fields', onResetForm, !hasDoc)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">OCR</div>
          {item('Run OCR (make searchable)…', onOcr, !hasDoc)}
          {item('Diagnose OCR…', onDiagnoseOcr)}
          <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
          <div className="px-3 py-1 text-[10px] text-gray-400 uppercase tracking-wide">Security</div>
          {item('Remove password (Save As…)', onRemovePassword, !hasDoc)}
          {item('Sanitize PDF (remove hidden content)…', onSanitize, !hasDoc)}
        </div>
      )}
    </div>
  )
}
