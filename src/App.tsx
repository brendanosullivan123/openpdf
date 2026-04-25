import { useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useUIStore } from './stores/uiStore'
import { useDocumentStore } from './stores/documentStore'
import { TabBar } from './components/Tabs/TabBar'
import { Toolbar } from './components/Viewer/Toolbar'
import { Sidebar } from './components/Sidebar/Sidebar'
import { PdfViewer } from './components/Viewer/PdfViewer'
import { StatusBar } from './components/StatusBar'
import { WelcomeScreen } from './components/WelcomeScreen'

export default function App() {
  const { theme, toggleSidebar } = useUIStore()
  const { openFile, activeDoc, closeTab, activeTabId } = useDocumentStore()

  const openFromPath = async (filePath: string) => {
    const raw = await invoke<number[]>('read_file', { path: filePath })
    const data = new Uint8Array(raw)
    const fileName = filePath.replace(/\\/g, '/').split('/').pop() ?? filePath
    await openFile(filePath, fileName, data)
    await invoke('add_recent_file', { filePath })
  }

  const handleOpen = async () => {
    const result = await open({
      multiple: true,
      filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
    })
    if (!result) return
    const paths = Array.isArray(result) ? result : [result]
    for (const p of paths) await openFromPath(p)
  }

  // Native file drag-and-drop via Tauri events
  useEffect(() => {
    const appWindow = getCurrentWebviewWindow()
    let unlisten: (() => void) | undefined
    appWindow
      .onDragDropEvent((event) => {
        if (event.payload.type === 'drop') {
          for (const path of event.payload.paths) {
            if (path.toLowerCase().endsWith('.pdf')) openFromPath(path)
          }
        }
      })
      .then((fn) => {
        unlisten = fn
      })
    return () => {
      unlisten?.()
    }
  }, [])

  // Keyboard shortcuts: Ctrl+O (open), Ctrl+W (close tab), Ctrl+\ (toggle sidebar)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
        e.preventDefault()
        handleOpen()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
        e.preventDefault()
        if (activeTabId) closeTab(activeTabId)
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [activeTabId])

  const themeClass = theme === 'dark' ? 'dark' : ''

  return (
    <div
      className={`flex flex-col h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 ${themeClass} ${theme === 'sepia' ? 'sepia-mode' : ''}`}
    >
      <TabBar onOpen={handleOpen} />
      <Toolbar onOpen={handleOpen} />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-hidden">
          {activeDoc() ? <PdfViewer /> : <WelcomeScreen onOpen={handleOpen} onOpenPath={openFromPath} />}
        </main>
      </div>
      <StatusBar />
    </div>
  )
}
