import { useState } from 'react'

type HFPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'

interface Props {
  onApply: (text: string, position: HFPosition) => void
  onClose: () => void
}

const POSITIONS: { value: HFPosition; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-center', label: 'Top center' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-center', label: 'Bottom center' },
  { value: 'bottom-right', label: 'Bottom right' },
]

export function HeaderFooterModal({ onApply, onClose }: Props) {
  const [text, setText] = useState('Page {page} of {pages}')
  const [position, setPosition] = useState<HFPosition>('bottom-center')

  const valid = text.trim().length > 0

  const preview = text.replace('{page}', '1').replace('{pages}', '12')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-96" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-4">Add Header / Footer</h2>

        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">
              Text <span className="text-gray-400 dark:text-gray-500">— use <code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">{'{page}'}</code> and <code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">{'{pages}'}</code></span>
            </span>
            <input
              type="text"
              value={text}
              autoFocus
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && valid) onApply(text.trim(), position) }}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-gray-500 dark:text-gray-400">Position</span>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as HFPosition)}
              className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm"
            >
              {POSITIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>

          <div className="bg-gray-50 dark:bg-gray-900/40 rounded px-3 py-2 font-mono text-[11px] text-gray-500 dark:text-gray-400">
            Preview: <span className="text-gray-700 dark:text-gray-300">{preview}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => { if (valid) onApply(text.trim(), position) }}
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
