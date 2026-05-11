import { useState } from 'react'
import { PAGE_SIZE_NAMES } from '../utils/pdfPageOps'

interface Props {
  onApply: (sizeName: string, keepAspect: boolean) => void
  onClose: () => void
}

export function ResizePagesModal({ onApply, onClose }: Props) {
  const [sizeName, setSizeName] = useState('A4')
  const [keepAspect, setKeepAspect] = useState(true)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-72" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-4">Resize All Pages</h2>

        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">Target size</span>
            <select
              value={sizeName}
              onChange={(e) => setSizeName(e.target.value)}
              autoFocus
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            >
              {PAGE_SIZE_NAMES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={keepAspect}
              onChange={(e) => setKeepAspect(e.target.checked)}
              className="w-4 h-4"
            />
            <span className="text-gray-700 dark:text-gray-300">Keep aspect ratio</span>
          </label>

          <p className="text-gray-400 dark:text-gray-500 leading-relaxed">
            {keepAspect
              ? 'Pages will be scaled to fit within the target size, preserving their proportions.'
              : 'Pages will be stretched to exactly fill the target size.'}
          </p>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => onApply(sizeName, keepAspect)}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            Apply & Save As…
          </button>
        </div>
      </div>
    </div>
  )
}
