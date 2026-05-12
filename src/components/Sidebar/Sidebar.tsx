import { useUIStore } from '../../stores/uiStore'
import { useDocumentStore } from '../../stores/documentStore'
import { useAnnotationStore } from '../../stores/annotationStore'
import { ThumbnailSidebar } from './ThumbnailSidebar'
import { BookmarksSidebar } from './BookmarksSidebar'
import { NotesSidebar } from './NotesSidebar'
import { AttachmentsSidebar } from './AttachmentsSidebar'
import { LayersSidebar } from './LayersSidebar'
import type { SidebarTab } from '@shared/types'

interface Props {
  onOcrPage?: (pageNum: number) => void
}

// 20×20 inline SVG glyphs. Stroke-based so they inherit currentColor.
const Icon = ({ d, fill = false }: { d: string; fill?: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"
    fill={fill ? 'currentColor' : 'none'} stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)

const ICONS = {
  // Two stacked page thumbnails
  thumbnails: 'M6 4h7l3 3v9H6zM4 7h2v11h9',
  // Pen tip + dot
  notes: 'M3 17l4-1 9-9-3-3-9 9zM13 5l3 3M13 17h5',
  // Bookmark ribbon
  bookmarks: 'M6 3h8v15l-4-3-4 3z',
  // Paperclip
  attachments: 'M14 7l-6 6a3 3 0 104 4l7-7a5 5 0 10-7-7L5 10',
  // Stacked diamonds (layers)
  layers: 'M10 3l7 4-7 4-7-4zM3 11l7 4 7-4M3 15l7 4 7-4',
} as const

export function Sidebar({ onOcrPage }: Props) {
  const { sidebarOpen, activeSidebarTab, setActiveSidebarTab } = useUIStore()
  const { activeTabId } = useDocumentStore()
  const { getAnnotations } = useAnnotationStore()

  if (!sidebarOpen) return null

  const annotCount = activeTabId ? getAnnotations(activeTabId).length : 0

  const TABS: { id: SidebarTab; label: string; iconKey: keyof typeof ICONS; badge?: number }[] = [
    { id: 'thumbnails', label: 'Pages', iconKey: 'thumbnails' },
    { id: 'notes', label: 'Annotations', iconKey: 'notes', badge: annotCount > 0 ? annotCount : undefined },
    { id: 'bookmarks', label: 'Bookmarks', iconKey: 'bookmarks' },
    { id: 'attachments', label: 'Files', iconKey: 'attachments' },
    { id: 'layers', label: 'Layers', iconKey: 'layers' },
  ]

  return (
    <aside className="flex flex-row w-full h-full border-r border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden">
      {/* Vertical icon rail */}
      <div className="flex flex-col shrink-0 w-9 border-r border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-900/40">
        {TABS.map((tab) => {
          const active = activeSidebarTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSidebarTab(tab.id)}
              title={tab.label + (tab.badge !== undefined ? ` (${tab.badge})` : '')}
              aria-label={tab.label}
              className={`relative h-9 flex items-center justify-center transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 bg-white dark:bg-gray-800'
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              {/* Active indicator: 2px accent on the left */}
              {active && <span className="absolute left-0 top-1 bottom-1 w-0.5 bg-blue-500 rounded-r" />}
              <Icon d={ICONS[tab.iconKey]} />
              {tab.badge !== undefined && (
                <span className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-[14px] h-3.5 px-1 text-[9px] font-semibold bg-blue-500 text-white rounded-full leading-none">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {/* Panel content */}
      <div className="flex-1 overflow-y-auto">
        {activeSidebarTab === 'thumbnails' && <ThumbnailSidebar onOcrPage={onOcrPage} />}
        {activeSidebarTab === 'notes' && <NotesSidebar />}
        {activeSidebarTab === 'bookmarks' && <BookmarksSidebar />}
        {activeSidebarTab === 'attachments' && <AttachmentsSidebar />}
        {activeSidebarTab === 'layers' && <LayersSidebar />}
      </div>
    </aside>
  )
}
