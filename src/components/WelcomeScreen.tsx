import { useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { RecentFile } from '../shared/types'

interface Props {
  onOpen: () => void
  onOpenPath: (path: string) => void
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
        className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium"
      >
        Open PDF
      </button>
      <p className="text-xs">or drag a PDF file here · Ctrl+O</p>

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
                <div className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {f.name}
                </div>
                <div className="text-xs text-gray-400 truncate">{f.path}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
