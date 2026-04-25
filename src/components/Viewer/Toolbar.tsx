import { useRef } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'

const ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0]

interface Props {
  onOpen: () => void
}

export function Toolbar({ onOpen }: Props) {
  const { activeTabId, activeMeta, setZoom } = useDocumentStore()
  const { searchVisible, searchQuery, setSearchVisible, setSearchQuery } = useUIStore()
  const searchRef = useRef<HTMLInputElement>(null)
  const meta = activeMeta()
  const zoom = meta?.zoom ?? 1.0

  const adjustZoom = (delta: number) => {
    if (!activeTabId) return
    // When in a fit mode (zoom < 0), start adjusting from 100%
    const base = zoom < 0 ? 1.0 : zoom
    const next = Math.min(5.0, Math.max(0.1, base + delta))
    setZoom(activeTabId, parseFloat(next.toFixed(2)))
  }

  const applyZoomPreset = (value: string) => {
    if (!activeTabId) return
    if (value === 'fit-width') {
      // Viewer picks this up via store
      setZoom(activeTabId, -1)
    } else if (value === 'fit-page') {
      setZoom(activeTabId, -2)
    } else {
      setZoom(activeTabId, parseFloat(value))
    }
  }

  const toggleSearch = () => {
    setSearchVisible(!searchVisible)
    if (!searchVisible) setTimeout(() => searchRef.current?.focus(), 50)
  }

  const zoomLabel =
    zoom === -1 ? 'Fit Width' : zoom === -2 ? 'Fit Page' : `${Math.round(zoom * 100)}%`

  return (
    <div className="flex items-center gap-1 px-2 py-1 bg-gray-50 dark:bg-gray-800 border-b border-gray-300 dark:border-gray-700 shrink-0">
      {/* File actions */}
      <button onClick={onOpen} className="toolbar-btn" title="Open (Ctrl+O)" aria-label="Open">
        📂
      </button>
      <button
        onClick={() => invoke('print_window')}
        className="toolbar-btn"
        title="Print (Ctrl+P)"
        aria-label="Print"
        disabled={!activeTabId}
      >
        🖨
      </button>

      <div className="w-px h-5 bg-gray-300 dark:bg-gray-600 mx-1" />

      {/* Zoom controls */}
      <button
        onClick={() => adjustZoom(-0.25)}
        className="toolbar-btn"
        title="Zoom Out (Ctrl+-)"
        aria-label="Zoom out"
        disabled={!activeTabId}
      >
        −
      </button>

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
          <option key={z} value={z}>
            {Math.round(z * 100)}%
          </option>
        ))}
      </select>

      <button
        onClick={() => adjustZoom(0.25)}
        className="toolbar-btn"
        title="Zoom In (Ctrl++)"
        aria-label="Zoom in"
        disabled={!activeTabId}
      >
        +
      </button>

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
        <input
          ref={searchRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setSearchVisible(false)
              setSearchQuery('')
            }
          }}
          placeholder="Find in document…"
          className="text-sm px-2 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 w-48"
          aria-label="Search query"
        />
      )}
    </div>
  )
}
