import type { RecoveryEntry } from '../utils/recoveryStore'

interface Props {
  entries: RecoveryEntry[]
  onRestore: (entry: RecoveryEntry) => void
  onDismiss: () => void
}

function relativeTime(ts: number): string {
  const seconds = Math.floor((Date.now() - ts) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export function RecoveryDialog({ entries, onRestore, onDismiss }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 max-w-md w-full mx-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-amber-500 text-lg">⚠</span>
          <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200">Unsaved work recovered</h2>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          The following files had unsaved changes when the app last closed. You can restore them or discard.
        </p>
        <div className="flex flex-col gap-2 max-h-60 overflow-y-auto mb-4">
          {entries.map((entry) => (
            <div
              key={entry.tabId}
              className="flex items-center justify-between gap-3 border border-gray-200 dark:border-gray-600 rounded px-3 py-2"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{entry.fileName}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  Auto-saved {relativeTime(entry.savedAt)} · {(entry.bytes.byteLength / 1024).toFixed(0)} KB
                </p>
              </div>
              <button
                onClick={() => onRestore(entry)}
                className="px-2.5 py-1 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 shrink-0"
              >
                Restore
              </button>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={onDismiss}
            className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Discard all
          </button>
        </div>
      </div>
    </div>
  )
}
