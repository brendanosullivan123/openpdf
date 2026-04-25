import { useEffect, useRef, useCallback, useState } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'
import { useDocumentStore } from '../../stores/documentStore'

const THUMB_WIDTH = 160
const THUMB_SCALE = 0.25

export function ThumbnailSidebar() {
  const { activeDoc, activeTabId, activeMeta } = useDocumentStore()
  const pdfDoc = activeDoc()
  const meta = activeMeta()
  const [numPages, setNumPages] = useState(0)
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const renderedRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    if (!pdfDoc) return
    setNumPages(pdfDoc.numPages)
    thumbRefs.current = new Array(pdfDoc.numPages).fill(null)
    renderedRef.current.clear()
  }, [pdfDoc])

  const renderThumb = useCallback(
    async (pageNum: number) => {
      if (!pdfDoc || renderedRef.current.has(pageNum)) return
      const canvas = thumbRefs.current[pageNum - 1]
      if (!canvas) return
      renderedRef.current.add(pageNum)

      const page: PDFPageProxy = await pdfDoc.getPage(pageNum)
      const viewport = page.getViewport({ scale: THUMB_SCALE })
      canvas.width = viewport.width
      canvas.height = viewport.height
      canvas.style.width = `${Math.round(viewport.width)}px`
      canvas.style.height = `${Math.round(viewport.height)}px`
      const ctx = canvas.getContext('2d')!
      await page.render({ canvasContext: ctx, viewport }).promise
      page.cleanup()
    },
    [pdfDoc]
  )

  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pdfDoc || numPages === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const num = parseInt((entry.target as HTMLElement).dataset.page ?? '0')
            if (num > 0) renderThumb(num)
          }
        })
      },
      { root: containerRef.current, rootMargin: '100px 0px', threshold: 0 }
    )
    const wrappers = containerRef.current?.querySelectorAll('[data-page]')
    wrappers?.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [pdfDoc, numPages, renderThumb])

  const scrollToPage = (pageNum: number) => {
    // Tell the main viewer to jump to this page by scrolling its page element into view
    const viewerPage = document.querySelector(`[data-page="${pageNum}"]`) as HTMLElement | null
    viewerPage?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (!pdfDoc || numPages === 0) {
    return <p className="text-xs text-gray-400 p-3">No document open</p>
  }

  const currentPage = meta?.currentPage ?? 1

  return (
    <div ref={containerRef} className="flex flex-col items-center gap-2 py-2 px-1">
      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
        <div
          key={pageNum}
          data-page={pageNum}
          onClick={() => scrollToPage(pageNum)}
          className={`cursor-pointer rounded p-1 ${
            pageNum === currentPage
              ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-900'
              : 'hover:bg-gray-200 dark:hover:bg-gray-700'
          }`}
          title={`Page ${pageNum}`}
        >
          <canvas
            ref={(el) => {
              thumbRefs.current[pageNum - 1] = el
            }}
            style={{ display: 'block', maxWidth: THUMB_WIDTH }}
            className="bg-white shadow-sm"
          />
          <p className="text-center text-xs text-gray-500 mt-0.5">{pageNum}</p>
        </div>
      ))}
    </div>
  )
}
