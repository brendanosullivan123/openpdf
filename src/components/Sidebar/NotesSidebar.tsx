import { useRef, useEffect } from 'react'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import type { Annotation } from '@shared/types'

function scrollPdfToPage(pageNum: number) {
  // The PDF viewer pages have data-page attributes; scroll to that page
  const el = document.querySelector(`[data-page="${pageNum}"]`) as HTMLElement | null
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function NotesSidebar() {
  const { activeTabId } = useDocumentStore()
  const { getAnnotations, deleteAnnotation } = useAnnotationStore()
  const { selectedAnnotId, setSelectedAnnotId } = useUIStore()

  const annotations = activeTabId ? getAnnotations(activeTabId) : []
  // Only show notes and freetexts, sorted by page then vertical position (top of page first)
  const notes = annotations
    .filter((a) => a.type === 'note' || a.type === 'freetext')
    .sort((a, b) => {
      if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex
      // Higher PDF y = higher on page (PDF y=0 is bottom)
      const ay = a.rects[0]?.y ?? 0
      const by = b.rects[0]?.y ?? 0
      return by - ay
    })

  const selectedRef = useRef<HTMLDivElement | null>(null)

  // Auto-scroll sidebar to selected note
  useEffect(() => {
    if (selectedAnnotId && selectedRef.current) {
      selectedRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedAnnotId])

  if (!activeTabId) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  if (notes.length === 0) {
    return (
      <div className="p-4 text-center">
        <p className="text-xs text-gray-400">No notes yet.</p>
        <p className="text-xs text-gray-400 mt-1">Use the Note or Text Box tools to add notes.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1 py-2 px-1">
      {notes.map((annot) => (
        <NoteCard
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
  )
}

import { forwardRef } from 'react'

const NoteCard = forwardRef<HTMLDivElement, {
  annot: Annotation
  isSelected: boolean
  onSelect: () => void
  onDelete: () => void
}>(({ annot, isSelected, onSelect, onDelete }, ref) => {
  const label = annot.type === 'note' ? 'Note' : 'Text Box'
  const preview = annot.contents?.trim() || '(empty)'

  return (
    <div
      ref={ref}
      onClick={onSelect}
      className={`relative flex flex-col gap-0.5 px-2 py-2 rounded cursor-pointer text-xs transition-colors ${
        isSelected
          ? 'bg-blue-50 dark:bg-blue-900/40 ring-1 ring-blue-400'
          : 'hover:bg-gray-100 dark:hover:bg-gray-700'
      }`}
    >
      {/* Left color bar — the "connection" indicator matching the annotation color */}
      <div
        className="absolute left-0 top-1 bottom-1 w-1 rounded-r"
        style={{ backgroundColor: annot.color }}
      />

      <div className="pl-2 flex items-center justify-between gap-1">
        <span className="font-semibold text-gray-700 dark:text-gray-300">
          {label} · p.{annot.pageIndex + 1}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          className="text-gray-300 hover:text-red-500 dark:text-gray-600 dark:hover:text-red-400 leading-none px-0.5"
          title="Delete"
        >
          ×
        </button>
      </div>
      <p className="pl-2 text-gray-500 dark:text-gray-400 truncate" title={annot.contents}>
        {preview}
      </p>
    </div>
  )
})
NoteCard.displayName = 'NoteCard'
