import { useEffect, useState } from 'react'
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

const LINK_TYPE = 2

interface Props {
  pageIndex: number
  pdfDoc: PDFDocumentProxy
  pageHeightPt: number
  scale: number
}

export function NativeLinkLayer({ pageIndex, pdfDoc, pageHeightPt, scale }: Props) {
  const [links, setLinks] = useState<LinkAnnotation[]>([])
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

  if (links.length === 0) return null

  const handleClick = (link: LinkAnnotation) => {
    const url = link.url ?? link.unsafeUrl
    if (url) {
      if (window.confirm(`Open link: ${url}`)) {
        invoke('open_url', { url }).catch(() => {})
      }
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
            onClick={() => handleClick(link)}
          />
        )
      })}
    </>
  )
}
