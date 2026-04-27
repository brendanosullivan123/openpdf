import { useState } from 'react'

export interface SanitizeOptions {
  removeAnnotations: boolean
  removeMetadata: boolean
  removeJavaScript: boolean
  removeAttachments: boolean
  clearFormData: boolean
}

interface Props {
  onApply: (opts: SanitizeOptions) => void
  onCancel: () => void
}

export function SanitizeModal({ onApply, onCancel }: Props) {
  const [opts, setOpts] = useState<SanitizeOptions>({
    removeAnnotations: false,
    removeMetadata: true,
    removeJavaScript: true,
    removeAttachments: false,
    clearFormData: false,
  })

  const toggle = (key: keyof SanitizeOptions) =>
    setOpts((o) => ({ ...o, [key]: !o[key] }))

  const anySelected = Object.values(opts).some(Boolean)

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2 className="text-sm font-semibold">Sanitize PDF</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Select content to remove, then save a sanitized copy.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          {([
            ['removeAnnotations', 'Remove all annotations & comments'],
            ['clearFormData', 'Clear form field values'],
            ['removeMetadata', 'Remove author, title and other metadata'],
            ['removeJavaScript', 'Remove embedded JavaScript'],
            ['removeAttachments', 'Remove embedded file attachments'],
          ] as [keyof SanitizeOptions, string][]).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={opts[key]}
                onChange={() => toggle(key)}
                className="accent-blue-600 w-3.5 h-3.5"
              />
              <span className="text-xs">{label}</span>
            </label>
          ))}
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Cancel
          </button>
          <button
            onClick={() => onApply(opts)}
            disabled={!anySelected}
            className="px-3 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Sanitize & Save As…
          </button>
        </div>
      </div>
    </div>
  )
}
