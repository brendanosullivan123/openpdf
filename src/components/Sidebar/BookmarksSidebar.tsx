import { useEffect, useState } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { addBookmark } from '../../utils/pdfPageOps'

interface OutlineItem {
  title: string
  dest: unknown
  items: OutlineItem[]
}

export function BookmarksSidebar() {
  const { activeTabId, activeMeta, activeBytes, reloadFromBytes, markDirty } = useDocumentStore()
  // Subscribe to the pdfDoc object itself so the outline refreshes after reloadFromBytes
  const pdfDoc = useDocumentStore((s) => s.docs[s.activeTabId ?? '']?.pdfDoc ?? null)
  const [outline, setOutline] = useState<OutlineItem[]>([])
  const [busy, setBusy] = useState(false)
  const [addingTitle, setAddingTitle] = useState<string | null>(null)

  useEffect(() => {
    if (!pdfDoc) { setOutline([]); return }
    pdfDoc.getOutline().then((items: OutlineItem[] | null) => setOutline(items ?? []))
  }, [pdfDoc])

  const beginAdd = () => {
    const meta = activeMeta()
    if (!meta || !activeTabId) return
    setAddingTitle(`Page ${meta.currentPage}`)
  }

  const commitAdd = async () => {
    if (addingTitle === null) return
    const title = addingTitle.trim()
    setAddingTitle(null)
    if (!title) return
    const bytes = activeBytes()
    const meta = activeMeta()
    if (!bytes || !meta || !activeTabId) return
    setBusy(true)
    try {
      const newBytes = await addBookmark(bytes, meta.currentPage - 1, title)
      await reloadFromBytes(activeTabId, newBytes)
      markDirty(activeTabId, true)
    } catch {
      // silently ignore bookmark write errors
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-2 py-1 border-b border-gray-200 dark:border-gray-700 shrink-0">
        <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">Bookmarks</span>
        <button
          onClick={beginAdd}
          disabled={busy || !activeTabId || addingTitle !== null}
          className="text-xs px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-800 disabled:opacity-40"
          title="Add bookmark at current page"
        >
          + Add
        </button>
      </div>
      {addingTitle !== null && (
        <div className="flex items-center gap-1 px-2 py-1 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <input
            autoFocus
            type="text"
            value={addingTitle}
            onChange={(e) => setAddingTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commitAdd(); if (e.key === 'Escape') setAddingTitle(null) }}
            className="flex-1 text-xs px-1.5 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
            placeholder="Bookmark name…"
          />
          <button onClick={commitAdd} className="text-xs text-blue-600 dark:text-blue-400 font-medium px-1 hover:text-blue-800">✓</button>
          <button onClick={() => setAddingTitle(null)} className="text-xs text-gray-400 hover:text-gray-600 px-1">✕</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-1">
        {outline.length === 0 ? (
          <p className="text-xs text-gray-400 p-3">No bookmarks. Click "+ Add" to bookmark the current page.</p>
        ) : (
          outline.map((item, i) => (
            <OutlineNode key={i} item={item} depth={0} />
          ))
        )}
      </div>
    </div>
  )
}

function OutlineNode({ item, depth }: { item: OutlineItem; depth: number }) {
  const { activeDoc } = useDocumentStore()
  const [expanded, setExpanded] = useState(depth === 0)

  const navigate = async () => {
    const doc = activeDoc()
    if (!doc || !item.dest) return
    try {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest
      if (!dest) return
      const ref = (dest as unknown[])[0] as { num: number; gen: number }
      const pageIndex = await doc.getPageIndex(ref)
      const viewerPage = document.querySelectorAll('[data-page]')[pageIndex] as HTMLElement | null
      viewerPage?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch {
      // some destinations cannot be resolved
    }
  }

  return (
    <>
      <div
        className="flex items-center gap-1 px-2 py-1 text-xs cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-700"
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        onClick={navigate}
      >
        {item.items?.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded((x) => !x) }}
            className="text-gray-400 w-3"
          >
            {expanded ? '▾' : '▸'}
          </button>
        )}
        {!item.items?.length && <span className="w-3" />}
        <span className="truncate">{item.title}</span>
      </div>
      {expanded && item.items?.map((child, i) => (
        <OutlineNode key={i} item={child} depth={depth + 1} />
      ))}
    </>
  )
}
