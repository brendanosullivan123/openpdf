import { useEffect, useState } from 'react'
import { useDocumentStore } from '../stores/documentStore'
import { PDFDocument } from 'pdf-lib'
import { invoke } from '@tauri-apps/api/core'
import { showToast } from '../stores/toastStore'

interface Props {
  onClose: () => void
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

function fmtDate(val: unknown): string {
  if (!val) return '—'
  const s = String(val)
  // PDF date format: D:YYYYMMDDHHmmSSOHH'mm'
  const m = s.match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/)
  if (!m) return s
  const [, y, mo, d, hh = '00', mm = '00'] = m
  return `${y}-${mo}-${d} ${hh}:${mm}`
}

export function DocumentPropertiesModal({ onClose }: Props) {
  const { activeDoc, activeBytes, activeTabData, markDirty, activeTabId } = useDocumentStore()
  const [info, setInfo] = useState<Record<string, string>>({})
  const [edited, setEdited] = useState<{ title: string; author: string; subject: string; keywords: string }>({
    title: '', author: '', subject: '', keywords: ''
  })
  const [pageSize, setPageSize] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const doc = activeDoc()
    if (!doc) return
    doc.getMetadata().then((meta) => {
      const raw = (meta.info ?? {}) as Record<string, string>
      setInfo(raw)
      setEdited({
        title: raw.Title ?? '',
        author: raw.Author ?? '',
        subject: raw.Subject ?? '',
        keywords: raw.Keywords ?? '',
      })
    })
    doc.getPage(1).then((p) => {
      const vp = p.getViewport({ scale: 1 })
      setPageSize(`${Math.round(vp.width)} × ${Math.round(vp.height)} pts`)
      p.cleanup()
    })
  }, [])

  const tabData = activeTabData()
  const bytes = activeBytes()
  const doc = activeDoc()

  const handleSave = async () => {
    if (!bytes || !activeTabId) return
    setSaving(true)
    try {
      const libDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      if (edited.title) libDoc.setTitle(edited.title)
      if (edited.author) libDoc.setAuthor(edited.author)
      if (edited.subject) libDoc.setSubject(edited.subject)
      if (edited.keywords) libDoc.setKeywords(edited.keywords.split(',').map((k) => k.trim()))
      const saved = await libDoc.save()
      const tabD = activeTabData()
      if (tabD?.filePath) {
        await invoke('write_file', { path: tabD.filePath, data: Array.from(saved) })
      }
      // Update rawBytes in the store without reloading (metadata only change)
      useDocumentStore.getState().reloadFromBytes(activeTabId, new Uint8Array(saved))
      markDirty(activeTabId, false)
      onClose()
    } catch (e) {
      showToast(`Failed to save properties: ${e}`, 'error')
    } finally {
      setSaving(false)
    }
  }

  const row = (label: string, value: string) => (
    <tr key={label} className="border-b border-gray-100 dark:border-gray-700 last:border-0">
      <td className="py-1 pr-4 text-gray-500 dark:text-gray-400 w-32 whitespace-nowrap">{label}</td>
      <td className="py-1 text-gray-800 dark:text-gray-200">{value || '—'}</td>
    </tr>
  )

  const field = (label: string, key: keyof typeof edited) => (
    <div key={key} className="flex items-center gap-2">
      <label className="text-xs text-gray-500 w-24 shrink-0">{label}</label>
      <input
        type="text"
        value={edited[key]}
        onChange={(e) => setEdited((p) => ({ ...p, [key]: e.target.value }))}
        className="flex-1 text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
      />
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[480px] max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold">Document Properties</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        {/* Read-only info */}
        <h3 className="text-[10px] uppercase tracking-wide text-gray-400 mb-1">File</h3>
        <table className="w-full text-xs mb-4">
          <tbody>
            {row('Filename', tabData?.fileName ?? '—')}
            {row('File size', bytes ? fmtBytes(bytes.byteLength) : '—')}
            {row('Pages', String(doc?.numPages ?? '—'))}
            {row('Page size', pageSize)}
            {row('PDF version', info.PDFFormatVersion ?? '—')}
            {row('Creator', info.Creator ?? '—')}
            {row('Producer', info.Producer ?? '—')}
            {row('Created', fmtDate(info.CreationDate))}
            {row('Modified', fmtDate(info.ModDate))}
          </tbody>
        </table>

        {/* Editable metadata */}
        <h3 className="text-[10px] uppercase tracking-wide text-gray-400 mb-2">Metadata (editable)</h3>
        <div className="flex flex-col gap-2 mb-4">
          {field('Title', 'title')}
          {field('Author', 'author')}
          {field('Subject', 'subject')}
          {field('Keywords', 'keywords')}
        </div>
        <p className="text-[10px] text-gray-400 mb-4">Keywords: comma-separated list</p>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !activeTabId}
            className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save metadata'}
          </button>
        </div>
      </div>
    </div>
  )
}
