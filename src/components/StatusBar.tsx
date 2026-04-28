import { useDocumentStore } from '../stores/documentStore'
import { useAnnotationStore } from '../stores/annotationStore'
import { useUIStore } from '../stores/uiStore'

export function StatusBar() {
  const { activeTabId, activeMeta, activeDoc, activeTabData } = useDocumentStore()
  const { getAnnotations, activeTool } = useAnnotationStore()
  const meta = activeMeta()
  const doc = activeDoc()
  const tabData = activeTabData()

  if (!activeTabId || !meta || !doc) {
    return (
      <div className="flex items-center px-3 py-0.5 text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-300 dark:border-gray-700 shrink-0">
        No document open
      </div>
    )
  }

  const zoomLabel =
    meta.zoom === -1 ? 'Fit Width' : meta.zoom === -2 ? 'Fit Page' : `${Math.round(meta.zoom * 100)}%`

  const annotCount = getAnnotations(activeTabId).length
  const isDirty = tabData?.isDirty ?? false

  const { stampLabel } = useAnnotationStore()

  const toolLabel: Record<string, string> = {
    select: 'Select',
    highlight: 'Highlight (H)',
    underline: 'Underline (U)',
    strikethrough: 'Strikethrough (S)',
    note: 'Note (N)',
    freetext: 'Text Box (T)',
    ink: 'Draw (D)',
    rect: 'Rectangle (R)',
    ellipse: 'Ellipse (E)',
    polygon: 'Polygon (O)',
    line: 'Line (L)',
    arrow: 'Arrow (A)',
    link: 'Link Area (K)',
    signature: 'Signature (G)',
    redact: 'Redact (X)',
    image: 'Insert Image (I)',
    stamp: `Stamp: ${stampLabel ?? 'none'} (B)`,
  }

  return (
    <div className="flex items-center gap-3 px-3 py-0.5 text-xs text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-300 dark:border-gray-700 shrink-0 select-none">
      <span>Page {meta.currentPage} of {doc.numPages}</span>
      <span className="text-gray-300 dark:text-gray-600">|</span>
      <span>{zoomLabel}</span>
      {annotCount > 0 && (
        <>
          <span className="text-gray-300 dark:text-gray-600">|</span>
          <span>{annotCount} annotation{annotCount !== 1 ? 's' : ''}</span>
        </>
      )}
      {isDirty && (
        <>
          <span className="text-gray-300 dark:text-gray-600">|</span>
          <span className="text-amber-600 dark:text-amber-400 font-medium">● Unsaved</span>
        </>
      )}
      <span className="ml-auto text-gray-400 dark:text-gray-500">{toolLabel[activeTool] ?? activeTool}</span>
    </div>
  )
}
