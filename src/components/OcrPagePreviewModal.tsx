import { useState, useEffect, useCallback } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { runOcrPreviewPage } from '../utils/ocrUtils'
import type { OcrPreviewResult } from '../utils/ocrUtils'

const LANGUAGES = [
  { code: 'eng', label: 'English' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'spa', label: 'Spanish' },
  { code: 'ita', label: 'Italian' },
  { code: 'por', label: 'Portuguese' },
  { code: 'rus', label: 'Russian' },
  { code: 'chi_sim', label: 'Chinese (Simplified)' },
  { code: 'jpn', label: 'Japanese' },
  { code: 'kor', label: 'Korean' },
  { code: 'ara', label: 'Arabic' },
  { code: 'hin', label: 'Hindi' },
]

interface Props {
  pageNum: number
  pdfDoc: PDFDocumentProxy
  onApply: (lang: string) => void
  onCancel: () => void
}

function confColor(c: number): string {
  if (c >= 80) return 'text-green-700 dark:text-green-400'
  if (c >= 55) return 'text-amber-600 dark:text-amber-400'
  return 'text-red-500 dark:text-red-400'
}

export function OcrPagePreviewModal({ pageNum, pdfDoc, onApply, onCancel }: Props) {
  const [lang, setLang] = useState('eng')
  const [loading, setLoading] = useState(true)
  const [result, setResult] = useState<OcrPreviewResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const runPreview = useCallback(async (selectedLang: string) => {
    setLoading(true)
    setError(null)
    try {
      const r = await runOcrPreviewPage(pdfDoc, pageNum - 1, selectedLang)
      setResult(r)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }, [pdfDoc, pageNum])

  useEffect(() => { runPreview(lang) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const handleRerun = () => runPreview(lang)

  const avgConf = result && result.words.length > 0
    ? Math.round(result.words.reduce((s, w) => s + w.confidence, 0) / result.words.length)
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl flex flex-col"
        style={{ width: 780, maxHeight: '88vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200">OCR Preview — Page {pageNum}</h2>
            {avgConf !== null && (
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                avgConf >= 80 ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400'
                : avgConf >= 55 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400'
                : 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400'
              }`}>
                Avg confidence: {avgConf}%
              </span>
            )}
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        {/* Language bar */}
        <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-700 shrink-0 bg-gray-50 dark:bg-gray-900/40">
          <span className="text-xs text-gray-500">Language:</span>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
          >
            {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <button
            onClick={handleRerun}
            disabled={loading}
            className="px-3 py-1 text-xs rounded bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-40"
          >
            Re-run OCR
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Page image */}
          <div className="w-1/2 overflow-auto p-3 border-r border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900/30 flex items-start justify-center">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-full gap-2 text-gray-400 text-sm">
                <div className="w-6 h-6 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                Running OCR…
              </div>
            ) : result ? (
              <img
                src={result.canvasDataUrl}
                alt={`Page ${pageNum}`}
                className="max-w-full shadow"
              />
            ) : null}
          </div>

          {/* Recognized text */}
          <div className="w-1/2 overflow-auto p-3">
            {loading ? (
              <p className="text-xs text-gray-400 text-center mt-8">Recognizing text…</p>
            ) : error ? (
              <p className="text-xs text-red-500">{error}</p>
            ) : result && result.lines.length === 0 ? (
              <p className="text-xs text-gray-400 text-center mt-8">No text recognized on this page.</p>
            ) : result ? (
              <div className="flex flex-col gap-0.5">
                <p className="text-[10px] text-gray-400 mb-2 uppercase tracking-wide">
                  Recognized text · {result.words.length} words
                  <span className="ml-2 text-green-600 dark:text-green-400">■ &gt;80%</span>
                  <span className="ml-1 text-amber-500">■ 55–80%</span>
                  <span className="ml-1 text-red-400">■ &lt;55%</span>
                </p>
                {result.lines.map((line, i) => (
                  <p key={i} className={`text-xs leading-relaxed ${confColor(line.avgConfidence)}`}>
                    {line.text}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 dark:border-gray-700 shrink-0">
          <span className="text-xs text-gray-400 mr-auto">Applying embeds an invisible, searchable text layer on this page only.</span>
          <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Close
          </button>
          <button
            onClick={() => onApply(lang)}
            disabled={loading || !result}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Apply text layer to this page
          </button>
        </div>
      </div>
    </div>
  )
}
