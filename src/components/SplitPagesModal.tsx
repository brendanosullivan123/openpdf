import { useState } from 'react'

interface Props {
  numPages: number
  onApply: (spec: string) => void
  onClose: () => void
}

export function SplitPagesModal({ numPages, onApply, onClose }: Props) {
  const [spec, setSpec] = useState('every 1')

  const valid = spec.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-96" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-4">Split Pages</h2>

        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">Split specification</span>
            <input
              type="text"
              value={spec}
              autoFocus
              onChange={(e) => setSpec(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && valid) onApply(spec.trim()) }}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm font-mono"
              placeholder="every 1"
            />
          </label>

          <div className="bg-gray-50 dark:bg-gray-900/40 rounded px-3 py-2 leading-relaxed text-gray-500 dark:text-gray-400">
            <p className="font-medium text-gray-600 dark:text-gray-300 mb-1">Examples ({numPages} pages total):</p>
            <p><code className="text-gray-700 dark:text-gray-300">every 1</code> — one file per page</p>
            <p><code className="text-gray-700 dark:text-gray-300">every 5</code> — groups of 5 pages</p>
            <p><code className="text-gray-700 dark:text-gray-300">1-3,4-{numPages}</code> — two custom files</p>
            <p><code className="text-gray-700 dark:text-gray-300">1,2,3</code> — three single-page files</p>
          </div>

          <p className="text-gray-400 dark:text-gray-500">
            Each group will open a save dialog. Save As dialogs will appear one at a time.
          </p>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => { if (valid) onApply(spec.trim()) }}
            disabled={!valid}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Split & Save…
          </button>
        </div>
      </div>
    </div>
  )
}
