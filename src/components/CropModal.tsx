import { useState } from 'react'

interface Props {
  pageNum: number
  pageWidth: number
  pageHeight: number
  onApply: (left: number, top: number, right: number, bottom: number) => void
  onClose: () => void
}

export function CropModal({ pageNum, pageWidth, pageHeight, onApply, onClose }: Props) {
  const [left, setLeft] = useState('')
  const [top, setTop] = useState('')
  const [right, setRight] = useState('')
  const [bottom, setBottom] = useState('')

  const toNum = (s: string) => parseFloat(s) || 0

  const previewW = pageWidth - toNum(left) - toNum(right)
  const previewH = pageHeight - toNum(top) - toNum(bottom)
  const valid = previewW > 0 && previewH > 0

  const handleApply = () => {
    if (!valid) return
    onApply(toNum(left), toNum(top), toNum(right), toNum(bottom))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 max-w-sm w-full mx-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200">Crop Page {pageNum}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
          Page size: {Math.round(pageWidth)} × {Math.round(pageHeight)} pt. Enter margins to remove from each edge.
        </p>

        <div className="grid grid-cols-3 gap-2 items-center mb-3 text-xs">
          <div />
          <div className="flex flex-col items-center gap-1">
            <label className="text-gray-500 dark:text-gray-400">Top</label>
            <input
              type="number" min={0} value={top} onChange={e => setTop(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-center bg-white dark:bg-gray-700 text-sm"
              placeholder="0"
            />
          </div>
          <div />

          <div className="flex flex-col items-center gap-1">
            <label className="text-gray-500 dark:text-gray-400">Left</label>
            <input
              type="number" min={0} value={left} onChange={e => setLeft(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-center bg-white dark:bg-gray-700 text-sm"
              placeholder="0"
            />
          </div>
          <div className="border border-gray-300 dark:border-gray-600 rounded h-16 flex items-center justify-center text-xs text-gray-400 bg-gray-50 dark:bg-gray-700">
            {valid ? `${Math.round(previewW)} × ${Math.round(previewH)}` : '⚠ invalid'}
          </div>
          <div className="flex flex-col items-center gap-1">
            <label className="text-gray-500 dark:text-gray-400">Right</label>
            <input
              type="number" min={0} value={right} onChange={e => setRight(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-center bg-white dark:bg-gray-700 text-sm"
              placeholder="0"
            />
          </div>

          <div />
          <div className="flex flex-col items-center gap-1">
            <label className="text-gray-500 dark:text-gray-400">Bottom</label>
            <input
              type="number" min={0} value={bottom} onChange={e => setBottom(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-center bg-white dark:bg-gray-700 text-sm"
              placeholder="0"
            />
          </div>
          <div />
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
          72 pt = 1 inch. Margins are removed from each edge.
        </p>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={handleApply}
            disabled={!valid}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Apply Crop
          </button>
        </div>
      </div>
    </div>
  )
}
