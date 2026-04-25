import { useUIStore } from '../../stores/uiStore'
import { ThumbnailSidebar } from './ThumbnailSidebar'
import { BookmarksSidebar } from './BookmarksSidebar'

export function Sidebar() {
  const { sidebarOpen, activeSidebarTab, setActiveSidebarTab } = useUIStore()

  if (!sidebarOpen) return null

  return (
    <aside className="flex flex-col w-52 shrink-0 border-r border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden">
      <div className="flex border-b border-gray-300 dark:border-gray-700 shrink-0">
        {(['thumbnails', 'bookmarks'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveSidebarTab(tab)}
            className={`flex-1 py-1.5 text-xs font-medium capitalize ${
              activeSidebarTab === tab
                ? 'bg-white dark:bg-gray-900 border-b-2 border-blue-500'
                : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {activeSidebarTab === 'thumbnails' ? <ThumbnailSidebar /> : <BookmarksSidebar />}
      </div>
    </aside>
  )
}
