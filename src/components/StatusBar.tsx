import { useDocumentStore } from '../stores/documentStore'

export function StatusBar() {
  const { activeTabId, activeMeta, activeDoc } = useDocumentStore()
  const meta = activeMeta()
  const doc = activeDoc()

  if (!activeTabId || !meta || !doc) {
    return (
      <div className="flex items-center px-3 py-0.5 text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-300 dark:border-gray-700 shrink-0">
        No document open
      </div>
    )
  }

  const zoomLabel =
    meta.zoom === -1
      ? 'Fit Width'
      : meta.zoom === -2
        ? 'Fit Page'
        : `${Math.round(meta.zoom * 100)}%`

  return (
    <div className="flex items-center gap-4 px-3 py-0.5 text-xs text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-300 dark:border-gray-700 shrink-0">
      <span>
        Page {meta.currentPage} of {doc.numPages}
      </span>
      <span>|</span>
      <span>{zoomLabel}</span>
    </div>
  )
}
