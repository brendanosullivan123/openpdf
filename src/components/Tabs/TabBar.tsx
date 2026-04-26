import { useDocumentStore } from '../../stores/documentStore'

interface Props {
  onOpen: () => void
}

export function TabBar({ onOpen }: Props) {
  const { tabs, activeTabId, setActiveTab, closeTab } = useDocumentStore()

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
    </div>
  )
}
