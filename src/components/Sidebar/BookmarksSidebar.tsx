import { useEffect, useState } from 'react'
import { useDocumentStore } from '../../stores/documentStore'

interface OutlineItem {
  title: string
  dest: unknown
  items: OutlineItem[]
}

export function BookmarksSidebar() {
  const { activeDoc, activeTabId } = useDocumentStore()
  const [outline, setOutline] = useState<OutlineItem[]>([])

  useEffect(() => {
    const doc = activeDoc()
    if (!doc) { setOutline([]); return }
    doc.getOutline().then((items) => setOutline((items as OutlineItem[]) ?? []))
  }, [activeTabId])

  if (outline.length === 0) {
    return <p className="text-xs text-gray-400 p-3">No bookmarks in this document</p>
  }

  return (
    <div className="py-1">
      {outline.map((item, i) => (
        <OutlineNode key={i} item={item} depth={0} />
      ))}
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
            onClick={(e) => {
              e.stopPropagation()
              setExpanded((x) => !x)
            }}
            className="text-gray-400 w-3"
          >
            {expanded ? '▾' : '▸'}
          </button>
        )}
        <span className="truncate">{item.title}</span>
      </div>
      {expanded &&
        item.items?.map((child, i) => (
          <OutlineNode key={i} item={child} depth={depth + 1} />
        ))}
    </>
  )
}
