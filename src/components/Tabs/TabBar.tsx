import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useDocumentStore } from '../../stores/documentStore'
import { showToast } from '../../stores/toastStore'

interface Props {
  onOpen: () => void
}

interface TabMenu { tabId: string; x: number; y: number }

export function TabBar({ onOpen }: Props) {
  const { tabs, activeTabId, setActiveTab, closeTab, closeAllTabs } = useDocumentStore()
  const [tabMenu, setTabMenu] = useState<TabMenu | null>(null)

  const closeOthers = (keepId: string) => {
    const others = tabs.filter((t) => t.id !== keepId)
    const dirtyCount = others.filter((t) => t.isDirty).length
    if (dirtyCount > 0 && !window.confirm(`${dirtyCount} other tab${dirtyCount > 1 ? 's have' : ' has'} unsaved changes. Close anyway?`)) return
    others.forEach((t) => closeTab(t.id))
  }

  const closeToRight = (fromId: string) => {
    const idx = tabs.findIndex((t) => t.id === fromId)
    const right = tabs.slice(idx + 1)
    const dirtyCount = right.filter((t) => t.isDirty).length
    if (dirtyCount > 0 && !window.confirm(`${dirtyCount} tab${dirtyCount > 1 ? 's have' : ' has'} unsaved changes. Close anyway?`)) return
    right.forEach((t) => closeTab(t.id))
  }

  return (
    <div
      className="flex items-center bg-gray-100 dark:bg-gray-800 border-b border-gray-300 dark:border-gray-700 min-h-[36px] overflow-x-auto shrink-0"
      onClick={() => setTabMenu(null)}
    >
      {tabs.map((tab) => {
        const tabIdx = tabs.findIndex((t) => t.id === tab.id)
        return (
          <div
            key={tab.id}
            draggable={!!tab.filePath}
            onClick={() => { setActiveTab(tab.id); setTabMenu(null) }}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault()
                if (tab.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes. Close anyway?`)) return
                closeTab(tab.id)
              }
            }}
            onContextMenu={(e) => { e.preventDefault(); setTabMenu({ tabId: tab.id, x: e.clientX, y: e.clientY }) }}
            onDragStart={(e) => {
              // HTML5 drag-and-drop only fires inside this window. We use Tauri
              // IPC at dragend to detect cross-window drops. dataTransfer needs
              // *something* set or dragend won't reliably fire on Windows.
              if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', tab.id)
              }
            }}
            onDragEnd={async () => {
              if (!tab.filePath) return
              try {
                const sourceLabel = getCurrentWebviewWindow().label
                const targetLabel = await invoke<string | null>('find_window_at_cursor')
                if (targetLabel === sourceLabel) return  // dropped on self — no-op
                if (tab.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes that will be lost when moved. Continue?`)) return
                if (targetLabel) {
                  // Dropped on another PDF BOS window → hand off the path.
                  await invoke('request_tab_drop', { targetLabel, path: tab.filePath })
                } else {
                  // Dropped outside any PDF BOS window → tear off into a new one,
                  // but first surface why drop-on-other-window failed (if any other
                  // PDF BOS windows are open) so we can diagnose coordinate issues.
                  const otherWindowsOpen = await invoke<string>('diagnose_drag_target')
                  if (otherWindowsOpen.includes('[w') || otherWindowsOpen.split('[').length > 2) {
                    // multiple windows but none matched — show the math
                    showToast(`Drop missed all windows. ${otherWindowsOpen}`, 'info')
                  }
                  await invoke('spawn_window_with_pdf', { path: tab.filePath })
                }
                closeTab(tab.id)
              } catch (e) {
                showToast(`Tab move failed: ${e}`, 'error')
              }
            }}
            className={`flex items-center gap-1 px-3 py-1.5 text-sm cursor-pointer border-r border-gray-300 dark:border-gray-700 whitespace-nowrap max-w-[200px] shrink-0 relative ${
              tab.id === activeTabId
                ? 'bg-white dark:bg-gray-900 font-medium border-t-2 border-t-blue-500'
                : 'hover:bg-gray-200 dark:hover:bg-gray-700 border-t-2 border-t-transparent'
            }`}
            title={tab.filePath ? `${tab.fileName} — drag to a different PDF BOS window to move` : tab.fileName}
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

            {/* Tab context menu */}
            {tabMenu?.tabId === tab.id && (
              <div
                className="fixed z-50 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded shadow-lg py-1 min-w-[160px]"
                style={{ left: tabMenu.x, top: tabMenu.y }}
                onClick={(e) => e.stopPropagation()}
              >
                {[
                  {
                    label: 'Move to new window',
                    disabled: !tab.filePath,
                    action: async () => {
                      if (!tab.filePath) { showToast('Save the tab first so it has a file path.', 'info'); return }
                      if (tab.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes that will be lost when moved. Continue?`)) return
                      try {
                        await invoke('spawn_window_with_pdf', { path: tab.filePath })
                        // Remove from source — the new window owns this tab now.
                        closeTab(tab.id)
                      } catch (e) {
                        showToast(`Could not move to new window: ${e}`, 'error')
                      }
                    },
                  },
                  { label: 'Close tab', action: () => { if (tab.isDirty && !window.confirm(`"${tab.fileName}" has unsaved changes. Close anyway?`)) return; closeTab(tab.id) } },
                  { label: 'Close others', action: () => closeOthers(tab.id), disabled: tabs.length <= 1 },
                  { label: 'Close to the right', action: () => closeToRight(tab.id), disabled: tabIdx >= tabs.length - 1 },
                ].map(({ label, action, disabled }) => (
                  <button
                    key={label}
                    onClick={() => { setTabMenu(null); action() }}
                    disabled={disabled}
                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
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
