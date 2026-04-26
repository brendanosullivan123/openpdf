import { useRef, useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import type { Theme } from '@shared/types'

const ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0]

interface Props {
  onOpen: () => void
  onSave: () => void
  onMerge: () => void
  onExportPng: () => void
  onExportText: () => void
  onPrint: () => void
  onFlatten: () => void
}

export function Toolbar({ onOpen, onSave, onMerge, onExportPng, onExportText, onPrint, onFlatten }: Props) {
  const { activeTabId, activeMeta, activeDoc, setZoom } = useDocumentStore()
  const {
    searchVisible, searchQuery, setSearchVisible, setSearchQuery,
    theme, setTheme, searchMatches, currentMatchIndex, setCurrentMatchIndex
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
      const el = document.querySelector(`[data-page="${n}"]`) as HTMLElement | null
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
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
      <button onClick={onMerge} className="toolbar-btn" title="Merge PDFs…" aria-label="Merge PDFs">⊕</button>
      <button onClick={onExportPng} className="toolbar-btn" title="Export current page as PNG" aria-label="Export PNG" disabled={!activeTabId}>🖼</button>
      <button onClick={onExportText} className="toolbar-btn" title="Export full text as .txt" aria-label="Export text" disabled={!activeTabId}>📄</button>
      <button onClick={onPrint} className="toolbar-btn" title="Print (Ctrl+P)" aria-label="Print" disabled={!activeTabId}>🖨</button>
      <button onClick={onFlatten} className="toolbar-btn" title="Flatten annotations &amp; form fields into page content, then Save As…" aria-label="Flatten and save" disabled={!activeTabId}>⬛</button>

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
