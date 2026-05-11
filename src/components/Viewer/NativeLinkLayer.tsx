import { useEffect, useState, useRef } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { PDFDocumentProxy } from 'pdfjs-dist'

interface RefProxy { num: number; gen: number }
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'

interface LinkAnnotation {
  annotationType: number
  rect: number[]           // [x1, y1, x2, y2] in PDF pts
  url?: string             // external URL
  unsafeUrl?: string       // fallback URL field
  dest?: string | unknown[]// internal destination
  newWindow?: boolean
}

interface LinkToast {
  url: string
  x: number
  y: number
}

const LINK_TYPE = 2

interface Props {
  pageIndex: number
  pdfDoc: PDFDocumentProxy
  pageHeightPt: number
  scale: number
}

export function NativeLinkLayer({ pageIndex, pdfDoc, pageHeightPt, scale }: Props) {
  const [links, setLinks] = useState<LinkAnnotation[]>([])
  const [toast, setToast] = useState<LinkToast | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { activeTabId } = useDocumentStore()
  const { viewMode } = useUIStore()

  useEffect(() => {
    let cancelled = false
    pdfDoc.getPage(pageIndex + 1).then((page) => {
      page.getAnnotations().then((annots) => {
        if (cancelled) return
        const ls = (annots as LinkAnnotation[]).filter(a => a.annotationType === LINK_TYPE)
        setLinks(ls)
        page.cleanup()
      })
    })
    return () => { cancelled = true }
  }, [pdfDoc, pageIndex])

  const dismissToast = () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast(null)
  }

  if (links.length === 0) return null

  const handleClick = (link: LinkAnnotation, e: React.MouseEvent) => {
    const url = link.url ?? link.unsafeUrl
    if (url) {
      dismissToast()
      setToast({ url, x: e.clientX, y: e.clientY })
      toastTimer.current = setTimeout(dismissToast, 8000)
      return
    }
    if (link.dest) {
      // Internal destination — scroll to the target page
      const destArr = Array.isArray(link.dest) ? link.dest : null
      if (destArr && typeof destArr[0] === 'object' && destArr[0] !== null) {
        pdfDoc.getPageIndex(destArr[0] as RefProxy).then((idx) => {
          const targetPage = idx + 1
          if (viewMode === 'single' && activeTabId) {
            useDocumentStore.getState().setCurrentPage(activeTabId, targetPage)
          } else {
            const el = document.querySelector(`[data-page="${targetPage}"]`)
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        }).catch(() => {})
      } else if (typeof link.dest === 'string') {
        pdfDoc.getDestination(link.dest).then((dest) => {
          if (!dest || !Array.isArray(dest)) return
          pdfDoc.getPageIndex(dest[0] as RefProxy).then((idx) => {
            const targetPage = idx + 1
            if (viewMode === 'single' && activeTabId) {
              useDocumentStore.getState().setCurrentPage(activeTabId, targetPage)
            } else {
              const el = document.querySelector(`[data-page="${targetPage}"]`)
              el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          }).catch(() => {})
        }).catch(() => {})
      }
    }
  }

  return (
    <>
      {links.map((link, i) => {
        const [x1, y1, x2, y2] = link.rect
        const cssX = x1 * scale
        const cssY = (pageHeightPt - y2) * scale
        const cssW = (x2 - x1) * scale
        const cssH = (y2 - y1) * scale
        const isExternal = !!(link.url ?? link.unsafeUrl)
        const title = isExternal ? (link.url ?? link.unsafeUrl ?? 'Link') : 'Internal link'

        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: cssX,
              top: cssY,
              width: cssW,
              height: cssH,
              cursor: 'pointer',
              zIndex: 5,
            }}
            title={title}
            onClick={(e) => handleClick(link, e)}
          />
        )
      })}

      {toast && (
        <div
          className="fixed z-[200] bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded shadow-lg px-3 py-2 text-xs max-w-xs"
          style={{ left: Math.min(toast.x, window.innerWidth - 280), top: toast.y + 12 }}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-gray-500 dark:text-gray-400 mb-1 font-medium">Open external link?</p>
          <p className="text-gray-700 dark:text-gray-300 truncate mb-2">{toast.url}</p>
          <div className="flex gap-2 justify-end">
            <button
              onClick={dismissToast}
              className="px-2 py-1 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              Cancel
            </button>
            <button
              onClick={() => { invoke('open_url', { url: toast.url }).catch(() => {}); dismissToast() }}
              className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
            >
              Open
            </button>
          </div>
        </div>
      )}
    </>
  )
}
