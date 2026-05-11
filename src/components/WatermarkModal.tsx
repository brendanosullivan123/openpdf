import { useState } from 'react'

interface Props {
  onApply: (text: string, opacity: number) => void
  onClose: () => void
}

export function WatermarkModal({ onApply, onClose }: Props) {
  const [text, setText] = useState('CONFIDENTIAL')
  const [opacity, setOpacity] = useState(0.3)

  const valid = text.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-4">Add Watermark</h2>

        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">Watermark text</span>
            <input
              type="text"
              value={text}
              autoFocus
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && valid) onApply(text.trim(), opacity) }}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
              placeholder="CONFIDENTIAL"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">Opacity — {Math.round(opacity * 100)}%</span>
            <input
              type="range"
              min={5}
              max={80}
              value={Math.round(opacity * 100)}
              onChange={(e) => setOpacity(parseInt(e.target.value) / 100)}
              className="w-full"
            />
          </label>

          <div className="bg-gray-50 dark:bg-gray-900/40 rounded px-3 py-3 flex items-center justify-center">
            <span
              className="text-2xl font-bold text-gray-800 dark:text-gray-200 tracking-widest select-none"
              style={{ opacity, transform: 'rotate(-30deg)' }}
            >
              {text || 'CONFIDENTIAL'}
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => { if (valid) onApply(text.trim(), opacity) }}
            disabled={!valid}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Apply & Save As…
          </button>
        </div>
      </div>
    </div>
  )
}
