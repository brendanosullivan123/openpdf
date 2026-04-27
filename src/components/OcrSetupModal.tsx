import { useState } from 'react'

const LANGUAGES = [
  { code: 'eng', label: 'English' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'spa', label: 'Spanish' },
  { code: 'por', label: 'Portuguese' },
  { code: 'ita', label: 'Italian' },
  { code: 'nld', label: 'Dutch' },
  { code: 'pol', label: 'Polish' },
  { code: 'rus', label: 'Russian' },
  { code: 'ara', label: 'Arabic' },
  { code: 'hin', label: 'Hindi' },
  { code: 'chi_sim', label: 'Chinese (Simplified)' },
  { code: 'chi_tra', label: 'Chinese (Traditional)' },
  { code: 'jpn', label: 'Japanese' },
  { code: 'kor', label: 'Korean' },
  { code: 'tur', label: 'Turkish' },
  { code: 'heb', label: 'Hebrew' },
  { code: 'swe', label: 'Swedish' },
  { code: 'dan', label: 'Danish' },
  { code: 'fin', label: 'Finnish' },
]

export type OcrPageMode = 'scanned' | 'all'

interface Props {
  scannedCount: number
  totalPages: number
  onStart: (lang: string, pageMode: OcrPageMode) => void
  onCancel: () => void
}

export function OcrSetupModal({ scannedCount, totalPages, onStart, onCancel }: Props) {
  const [lang, setLang] = useState('eng')
  const [pageMode, setPageMode] = useState<OcrPageMode>(scannedCount > 0 ? 'scanned' : 'all')

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold">Run OCR</h2>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">Language</label>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="text-sm px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
          <p className="text-[10px] text-gray-400 dark:text-gray-500">
            Non-English languages download on first use (~10 MB) and are cached offline.
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">Pages to process</label>
          <div className="flex flex-col gap-1.5">
            {scannedCount > 0 && (
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="radio"
                  checked={pageMode === 'scanned'}
                  onChange={() => setPageMode('scanned')}
                  className="accent-blue-600"
                />
                Scanned pages only ({scannedCount} detected)
              </label>
            )}
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="radio"
                checked={pageMode === 'all'}
                onChange={() => setPageMode('all')}
                className="accent-blue-600"
              />
              All pages ({totalPages} total)
            </label>
          </div>
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Cancel
          </button>
          <button
            onClick={() => onStart(lang, pageMode)}
            className="px-3 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            Start OCR
          </button>
        </div>
      </div>
    </div>
  )
}
