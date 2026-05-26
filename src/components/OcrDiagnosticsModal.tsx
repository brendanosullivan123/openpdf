import { useEffect, useState } from 'react'
import { diagnoseOcr, type OcrDiagnosticLine } from '../utils/ocrUtils'

interface Props {
  errorContext?: string
  onClose: () => void
}

export function OcrDiagnosticsModal({ errorContext, onClose }: Props) {
  const [report, setReport] = useState<OcrDiagnosticLine[]>([])
  const [running, setRunning] = useState(true)

  useEffect(() => {
    diagnoseOcr().then((r) => { setReport(r); setRunning(false) })
  }, [])

  const dot = (s: OcrDiagnosticLine['status']) =>
    s === 'ok' ? '🟢' : s === 'fail' ? '🔴' : '⚪'

  const allOk = report.length > 0 && report.every((l) => l.status === 'ok')

  const reportText =
    (errorContext ? `Failure: ${errorContext}\n\n` : '') +
    `App: PDF BOS · UA: ${navigator.userAgent}\n\n` +
    report.map((l) => `${l.status === 'ok' ? '[OK]  ' : '[FAIL]'} ${l.label} — ${l.detail}`).join('\n')

  const copy = () => navigator.clipboard.writeText(reportText)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-[640px] max-w-[92vw] max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-sm font-semibold">OCR diagnostics</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        <div className="px-5 py-3 overflow-y-auto flex-1">
          {errorContext && (
            <div className="mb-3 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-3 py-2 font-medium">
              {errorContext}
            </div>
          )}
          {running && <p className="text-xs text-gray-500">Running checks…</p>}
          {!running && (
            <>
              <div className={`mb-3 text-xs px-3 py-2 rounded ${allOk ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'}`}>
                {allOk
                  ? 'All asset checks passed. If OCR still hangs, the issue is inside tesseract.js itself — check the browser Console for [ocr] log lines.'
                  : 'One or more checks failed. The failed line is the most likely root cause.'}
              </div>
              <table className="w-full text-xs font-mono">
                <tbody>
                  {report.map((l, i) => (
                    <tr key={i} className="border-b border-gray-100 dark:border-gray-700 last:border-0">
                      <td className="py-1.5 pr-2 align-top w-5">{dot(l.status)}</td>
                      <td className="py-1.5 pr-3 align-top whitespace-nowrap text-gray-700 dark:text-gray-300">{l.label}</td>
                      <td className="py-1.5 align-top text-gray-500 dark:text-gray-400 break-all">{l.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
          <button onClick={copy} className="px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
            Copy report
          </button>
          <button onClick={onClose} className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
