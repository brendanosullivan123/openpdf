import { useDocumentStore } from '../../stores/documentStore'

interface Props {
  onOpen: () => void
}

export function TabBar({ onOpen }: Props) {
  const { tabs, activeTabId, setActiveTab, closeTab, closeAllTabs } = useDocumentStore()

  return (
    <div className="flex items-center bg-gray-100 dark:bg-gray-800 border-b border-gray-300 dark:border-gray-700 min-h-[36px] overflow-x-auto shrink-0">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          onClick={() => setActiveTab(tab.id)}
          className={`flex items-center gap-1 px-3 py-1.5 text-sm cursor-pointer border-r border-gray-300 dark:border-gray-700 whitespace-nowrap max-w-[200px] shrink-0 relative ${
            tab.id === activeTabId
              ? 'bg-white dark:bg-gray-900 font-medium border-t-2 border-t-blue-500'
              : 'hover:bg-gray-200 dark:hover:bg-gray-700 border-t-2 border-t-transparent'
          }`}
          title={tab.fileName}
        >
          {tab.isDirty && <span className="text-amber-500 mr-0.5 leading-none">●</span>}
          <span className="truncate">{tab.fileName}</span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              if (tab.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes. Close anyway?`)) return
              closeTab(tab.id)
            }}
            className="ml-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 leading-none"
            aria-label={`Close ${tab.fileName}`}
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={onOpen}
        className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-700"
        aria-label="Open PDF"
        title="Open PDF (Ctrl+O)"
      >
        +
      </button>
      {tabs.length > 1 && (
        <button
          onClick={() => {
            const dirtyCount = tabs.filter((t) => t.isDirty).length
            if (dirtyCount > 0 && !window.confirm(`${dirtyCount} tab${dirtyCount > 1 ? 's have' : ' has'} unsaved changes. Close all anyway?`)) return
            closeAllTabs()
          }}
          className="ml-auto px-2 py-1.5 text-xs text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-gray-200 dark:hover:bg-gray-700 shrink-0"
          aria-label="Close all tabs"
          title="Close all tabs"
        >
          Close all
        </button>
      )}
    </div>
  )
}
