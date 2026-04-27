import { useState } from 'react'
import type { BatesPosition } from '../utils/pdfPageOps'

interface Props {
  totalPages: number
  onApply: (prefix: string, startNum: number, padDigits: number, position: BatesPosition, fontSize: number) => void
  onCancel: () => void
}

const POSITIONS: { value: BatesPosition; label: string }[] = [
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'bottom-center', label: 'Bottom center' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'top-center', label: 'Top center' },
  { value: 'top-left', label: 'Top left' },
]

export function BatesModal({ totalPages, onApply, onCancel }: Props) {
  const [prefix, setPrefix] = useState('BATES-')
  const [startNum, setStartNum] = useState(1)
  const [padDigits, setPadDigits] = useState(5)
  const [position, setPosition] = useState<BatesPosition>('bottom-right')
  const [fontSize, setFontSize] = useState(10)

  const preview = prefix + String(startNum).padStart(padDigits, '0')
  const previewLast = prefix + String(startNum + totalPages - 1).padStart(padDigits, '0')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-4">Add Bates Numbers</h2>

        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500">Prefix</span>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            />
          </label>

          <div className="flex gap-2">
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-gray-500">Start number</span>
              <input
                type="number"
                min={0}
                value={startNum}
                onChange={(e) => setStartNum(Math.max(0, parseInt(e.target.value) || 0))}
                className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-gray-500">Digits (padding)</span>
              <input
                type="number"
                min={1}
                max={12}
                value={padDigits}
                onChange={(e) => setPadDigits(Math.max(1, Math.min(12, parseInt(e.target.value) || 1)))}
                className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-gray-500">Position</span>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as BatesPosition)}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            >
              {POSITIONS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-gray-500">Font size (pt)</span>
            <input
              type="number"
              min={6}
              max={24}
              value={fontSize}
              onChange={(e) => setFontSize(Math.max(6, Math.min(24, parseInt(e.target.value) || 10)))}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            />
          </label>

          <div className="bg-gray-50 dark:bg-gray-900/40 rounded px-3 py-2 font-mono text-[11px] text-gray-600 dark:text-gray-400">
            <span className="text-gray-400">First: </span>{preview}
            <span className="mx-2 text-gray-300">·</span>
            <span className="text-gray-400">Last: </span>{previewLast}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => onApply(prefix, startNum, padDigits, position, fontSize)}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            Apply & Save As…
          </button>
        </div>
      </div>
    </div>
  )
}
