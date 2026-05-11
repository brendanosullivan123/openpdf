import { useState } from 'react'

interface Props {
  initialUrl?: string
  onApply: (url: string) => void
  onClose: () => void
}

export function LinkUrlModal({ initialUrl = '', onApply, onClose }: Props) {
  const [url, setUrl] = useState(initialUrl)

  const valid = url.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-3">Link URL</h2>

        <input
          type="url"
          value={url}
          autoFocus
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && valid) onApply(url.trim()); if (e.key === 'Escape') onClose() }}
          placeholder="https://example.com"
          className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-sm mb-4"
        />

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={() => { if (valid) onApply(url.trim()) }}
            disabled={!valid}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}
