import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { useDocumentStore } from '../../stores/documentStore'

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

  if (!activeTabId) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  if (attachments.length === 0) {
    return <p className="text-xs text-gray-400 p-3">No embedded files in this document.</p>
  }

  return (
    <div className="py-1">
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
  )
}
