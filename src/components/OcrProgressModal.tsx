import type { OcrProgress } from '../utils/ocrUtils'

interface Props {
  progress: OcrProgress
  onCancel: () => void
}

export function OcrProgressModal({ progress, onCancel }: Props) {
  const pct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0
  const done = progress.current >= progress.total && progress.total > 0

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-80">
        <h2 className="text-sm font-semibold mb-1">Running OCR</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">{progress.status}</p>

        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
          <div
            className="bg-blue-500 h-2 rounded-full transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs text-right text-gray-400 mb-4">
          {progress.current} / {progress.total} pages ({pct}%)
        </p>

        {!done && (
          <button
            onClick={onCancel}
            className="w-full py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
