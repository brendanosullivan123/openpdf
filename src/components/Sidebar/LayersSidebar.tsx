import { useEffect, useState } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import { setLayerConfig, getLayerConfig } from '../../utils/layerConfig'

interface LayerItem {
  id: string
  name: string
  visible: boolean
}

export function LayersSidebar() {
  const { activeDoc, activeTabId } = useDocumentStore()
  const { bumpLayerRevision } = useUIStore()
  const [layers, setLayers] = useState<LayerItem[]>([])
  const [loading, setLoading] = useState(false)
  const pdfDoc = activeDoc()
  const tabId = activeTabId

  useEffect(() => {
    if (!pdfDoc || !tabId) { setLayers([]); return }
    setLoading(true)
    pdfDoc.getOptionalContentConfig().then((config) => {
      setLayerConfig(tabId, config)
      const groups = config.getGroups() as Record<string, { name: string; visible: boolean }> | null
      if (!groups) { setLayers([]); return }
      setLayers(
        Object.entries(groups).map(([id, g]) => ({ id, name: g.name ?? id, visible: g.visible }))
      )
    }).catch(() => setLayers([])).finally(() => setLoading(false))
  }, [pdfDoc, tabId])

  const toggle = (id: string) => {
    if (!tabId) return
    const config = getLayerConfig(tabId)
    if (!config) return

    setLayers((prev) => prev.map((l) => {
      if (l.id !== id) return l
      const next = !l.visible
      config.setVisibility(id, next)
      return { ...l, visible: next }
    }))
    bumpLayerRevision()
  }

  const showAll = () => {
    if (!tabId) return
    const config = getLayerConfig(tabId)
    if (!config) return
    setLayers((prev) => prev.map((l) => {
      config.setVisibility(l.id, true)
      return { ...l, visible: true }
    }))
    bumpLayerRevision()
  }

  if (loading) return <p className="text-xs text-gray-400 p-3">Loading layers…</p>
  if (layers.length === 0) return <p className="text-xs text-gray-400 p-3">No optional content layers in this PDF.</p>

  return (
    <div className="flex flex-col p-2 gap-1">
      <div className="flex items-center justify-between mb-1 px-1">
        <span className="text-[10px] text-gray-400 uppercase tracking-wide">Layers ({layers.length})</span>
        <button
          onClick={showAll}
          className="text-[10px] text-blue-500 hover:underline"
        >
          Show all
        </button>
      </div>
      {layers.map((layer) => (
        <label
          key={layer.id}
          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={layer.visible}
            onChange={() => toggle(layer.id)}
            className="accent-blue-500 shrink-0"
          />
          <span className="text-xs text-gray-700 dark:text-gray-300 truncate" title={layer.name}>
            {layer.name}
          </span>
        </label>
      ))}
    </div>
  )
}
