import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { useDocumentStore } from '../../stores/documentStore'
import { addFileAttachment } from '../../utils/pdfPageOps'

interface Attachment {
  name: string
  filename: string
  content: Uint8Array
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

export function AttachmentsSidebar() {
  const { activeDoc, activeTabId } = useDocumentStore()
  const pdfDoc = useDocumentStore((s) => s.docs[s.activeTabId ?? '']?.pdfDoc ?? null)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [saving, setSaving] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const { activeBytes, reloadFromBytes, markDirty } = useDocumentStore()

  useEffect(() => {
    if (!pdfDoc) { setAttachments([]); return }
    pdfDoc.getAttachments().then((raw) => {
      if (!raw) { setAttachments([]); return }
      const list: Attachment[] = Object.entries(raw as Record<string, { filename: string; content: Uint8Array }>)
        .map(([name, val]) => ({
          name,
          filename: val.filename ?? name,
          content: new Uint8Array(val.content ?? [])
        }))
      setAttachments(list)
    }).catch(() => setAttachments([]))
  }, [pdfDoc])

  const handleSave = async (att: Attachment) => {
    setSaving(att.name)
    try {
      const savePath = await save({
        defaultPath: att.filename,
        filters: [{ name: 'All Files', extensions: ['*'] }]
      })
      if (savePath) {
        await invoke('write_file', { path: savePath, data: Array.from(att.content) })
      }
    } finally {
      setSaving(null)
    }
  }

  const handleAdd = async () => {
    if (!activeTabId) return
    const bytes = activeBytes()
    if (!bytes) return
    const result = await open({ multiple: false, filters: [{ name: 'All Files', extensions: ['*'] }] })
    if (!result) return
    const filePath = Array.isArray(result) ? result[0] : result
    const fileName = filePath.replace(/\\/g, '/').split('/').pop() ?? 'file'
    setAdding(true)
    try {
      const raw = await invoke<number[]>('read_file', { path: filePath })
      const fileBytes = new Uint8Array(raw)
      const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
      const mimeMap: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
      const mimeType = mimeMap[ext] ?? 'application/octet-stream'
      const newBytes = await addFileAttachment(bytes, fileName, fileBytes, mimeType)
      await reloadFromBytes(activeTabId, newBytes)
      markDirty(activeTabId, true)
    } finally {
      setAdding(false)
    }
  }

  if (!activeTabId) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-2 py-1.5 border-b border-gray-200 dark:border-gray-700 shrink-0">
        <button
          onClick={handleAdd}
          disabled={adding}
          className="text-xs px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
        >
          {adding ? 'Adding…' : '+ Attach File…'}
        </button>
      </div>
      {attachments.length === 0 ? (
        <p className="text-xs text-gray-400 p-3">No embedded files in this document.</p>
      ) : (
      <div className="py-1 flex-1 overflow-y-auto">
      {attachments.map((att) => (
        <div
          key={att.name}
          className="flex items-center gap-2 px-2 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 border-b border-gray-100 dark:border-gray-700 last:border-0"
        >
          <span className="text-base shrink-0">📎</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium truncate text-gray-800 dark:text-gray-200">{att.filename}</p>
            <p className="text-[10px] text-gray-400">{fmtBytes(att.content.byteLength)}</p>
          </div>
          <button
            onClick={() => handleSave(att)}
            disabled={saving === att.name}
            className="text-xs px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-800 disabled:opacity-40 shrink-0"
            title={`Save "${att.filename}"`}
          >
            {saving === att.name ? '…' : '⬇'}
          </button>
        </div>
      ))}
      </div>
      )}
    </div>
  )
}
