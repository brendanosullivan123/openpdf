import { useRef, useEffect } from 'react'
import { forwardRef } from 'react'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import type { Annotation, AnnotationType } from '@shared/types'

function scrollPdfToPage(pageNum: number) {
  const el = document.querySelector(`[data-page="${pageNum}"]`) as HTMLElement | null
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const TYPE_ICON: Record<AnnotationType, string> = {
  highlight: '🟨',
  underline: '▁',
  strikethrough: '━',
  note: '📝',
  freetext: '🗒',
  ink: '✏️',
  rect: '▭',
  ellipse: '◯',
  line: '—',
  arrow: '→',
  redact: '▓',
  image: '🖼',
  link: '🔗',
  polygon: '⬠',
}

const TYPE_LABEL: Record<AnnotationType, string> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  note: 'Note',
  freetext: 'Text Box',
  ink: 'Drawing',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  arrow: 'Arrow',
  redact: 'Redaction',
  image: 'Image',
  link: 'Link',
  polygon: 'Polygon',
}

export function NotesSidebar() {
  const { activeTabId } = useDocumentStore()
  const { getAnnotations, deleteAnnotation } = useAnnotationStore()
  const { selectedAnnotId, setSelectedAnnotId } = useUIStore()

  const annotations = activeTabId ? getAnnotations(activeTabId) : []
  const sorted = [...annotations].sort((a, b) => {
    if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex
    const ay = a.rects[0]?.y ?? 0
    const by = b.rects[0]?.y ?? 0
    return by - ay
  })

  const selectedRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (selectedAnnotId && selectedRef.current) {
      selectedRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedAnnotId])

  if (!activeTabId) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  if (sorted.length === 0) {
    return (
      <div className="p-4 text-center">
        <p className="text-xs text-gray-400">No annotations yet.</p>
        <p className="text-xs text-gray-400 mt-1">Use the annotation tools to mark up this document.</p>
      </div>
    )
  }

  // Group by page
  const byPage = new Map<number, Annotation[]>()
  for (const a of sorted) {
    const arr = byPage.get(a.pageIndex) ?? []
    arr.push(a)
    byPage.set(a.pageIndex, arr)
  }

  return (
    <div className="flex flex-col py-2 px-1 gap-2">
      {Array.from(byPage.entries()).map(([pageIndex, annots]) => (
        <div key={pageIndex}>
          <div className="px-2 py-0.5 text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide">
            Page {pageIndex + 1}
          </div>
          <div className="flex flex-col gap-0.5">
            {annots.map((annot) => (
              <AnnotCard
                key={annot.id}
                annot={annot}
                isSelected={selectedAnnotId === annot.id}
                onSelect={() => {
                  setSelectedAnnotId(annot.id)
                  scrollPdfToPage(annot.pageIndex + 1)
                }}
                onDelete={() => {
                  if (activeTabId) deleteAnnotation(activeTabId, annot.id)
                  if (selectedAnnotId === annot.id) setSelectedAnnotId(null)
                }}
                ref={selectedAnnotId === annot.id ? selectedRef : null}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

const AnnotCard = forwardRef<HTMLDivElement, {
  annot: Annotation
  isSelected: boolean
  onSelect: () => void
  onDelete: () => void
}>(({ annot, isSelected, onSelect, onDelete }, ref) => {
  const icon = TYPE_ICON[annot.type]
  const label = TYPE_LABEL[annot.type]
  const preview = annot.type === 'link' ? (annot.uri ?? '(no URL)')
    : annot.type === 'note' || annot.type === 'freetext' ? (annot.contents?.trim() || '(empty)')
    : null

  return (
    <div
      ref={ref}
      onClick={onSelect}
      className={`relative flex flex-col gap-0.5 px-2 py-1.5 rounded cursor-pointer text-xs transition-colors ${
        isSelected
          ? 'bg-blue-50 dark:bg-blue-900/40 ring-1 ring-blue-400'
          : 'hover:bg-gray-100 dark:hover:bg-gray-700'
      }`}
    >
      <div className="absolute left-0 top-1 bottom-1 w-1 rounded-r" style={{ backgroundColor: annot.color }} />
      <div className="pl-2 flex items-center justify-between gap-1">
        <span className="font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1">
          <span className="text-[11px]">{icon}</span>
          {label}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          className="text-gray-300 hover:text-red-500 dark:text-gray-600 dark:hover:text-red-400 leading-none px-0.5"
          title="Delete annotation"
        >
          ×
        </button>
      </div>
      {preview && (
        <p className="pl-2 text-gray-500 dark:text-gray-400 truncate" title={preview}>
          {preview}
        </p>
      )}
    </div>
  )
})
AnnotCard.displayName = 'AnnotCard'
