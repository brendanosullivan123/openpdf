import { useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { RecentFile } from '../shared/types'

interface Props {
  onOpen: () => void
  onOpenPath: (path: string) => void
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(ts).toLocaleDateString()
}

export function WelcomeScreen({ onOpen, onOpenPath }: Props) {
  const [recents, setRecents] = useState<RecentFile[]>([])

  useEffect(() => {
    invoke<RecentFile[]>('get_recent_files').then(setRecents).catch(() => {})
  }, [])

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-gray-500 dark:text-gray-400 select-none overflow-y-auto py-8">
      <div className="text-6xl">📄</div>
      <h1 className="text-2xl font-semibold text-gray-700 dark:text-gray-300">OpenPDF</h1>
      <p className="text-sm">No ads. No accounts. No telemetry.</p>
      <button
        onClick={onOpen}
        className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium shadow-sm"
      >
        Open PDF
      </button>
      <p className="text-xs">Drag a PDF here · Ctrl+O · or double-click in Explorer</p>

      {recents.length > 0 && (
        <div className="mt-4 w-full max-w-lg">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 px-6 mb-2">
            Recent Files
          </p>
          <div className="flex flex-col">
            {recents.slice(0, 10).map((f) => (
              <button
                key={f.path}
                onClick={() => onOpenPath(f.path)}
                className="text-left px-6 py-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors group"
                title={f.path}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                    {f.name}
                  </span>
                  <span className="text-xs text-gray-400 shrink-0">{relativeTime(f.lastOpened)}</span>
                </div>
                <div className="text-xs text-gray-400 truncate">{f.path}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 text-xs text-gray-300 dark:text-gray-600">
        Press <kbd className="px-1 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-gray-500 dark:text-gray-400">?</kbd> at any time to see keyboard shortcuts
      </div>
    </div>
  )
}
