import { useState } from 'react'

interface Props {
  numPages: number
  currentPage: number
  onGo: (page: number) => void
  onClose: () => void
}

export function GoToPageModal({ numPages, currentPage, onGo, onClose }: Props) {
  const [value, setValue] = useState(String(currentPage))

  const n = parseInt(value)
  const valid = !isNaN(n) && n >= 1 && n <= numPages

  const commit = () => { if (valid) { onGo(n); onClose() } }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 w-64" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-3">Go to page</h2>
        <input
          type="number"
          min={1}
          max={numPages}
          value={value}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') onClose() }}
          className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm mb-1"
        />
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">1 – {numPages}</p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={commit}
            disabled={!valid}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Go
          </button>
        </div>
      </div>
    </div>
  )
}
