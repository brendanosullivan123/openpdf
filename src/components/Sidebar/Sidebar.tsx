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

export function Sidebar({ onOcrPage }: Props) {
  const { sidebarOpen, activeSidebarTab, setActiveSidebarTab } = useUIStore()
  const { activeTabId } = useDocumentStore()
  const { getAnnotations } = useAnnotationStore()

  if (!sidebarOpen) return null

  const annotCount = activeTabId ? getAnnotations(activeTabId).length : 0

  const TABS: { id: SidebarTab; label: string; badge?: number }[] = [
    { id: 'thumbnails', label: 'Pages' },
    { id: 'notes', label: 'Annotations', badge: annotCount > 0 ? annotCount : undefined },
    { id: 'bookmarks', label: 'Bookmarks' },
    { id: 'attachments', label: 'Files' },
    { id: 'layers', label: 'Layers' },
  ]

  return (
    <aside className="flex flex-col w-full h-full border-r border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden">
      <div className="flex border-b border-gray-300 dark:border-gray-700 shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSidebarTab(tab.id)}
            className={`flex-1 py-1.5 text-xs font-medium relative ${
              activeSidebarTab === tab.id
                ? 'bg-white dark:bg-gray-900 border-b-2 border-blue-500 text-blue-600 dark:text-blue-400'
                : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            {tab.label}
            {tab.badge !== undefined && (
              <span className="ml-1 inline-flex items-center justify-center w-4 h-4 text-[10px] bg-blue-500 text-white rounded-full">
                {tab.badge > 9 ? '9+' : tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>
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
