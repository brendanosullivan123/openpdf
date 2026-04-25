import { useEffect, useRef, useCallback, useState } from 'react'
import { TextLayer } from 'pdfjs-dist'
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist'
import { useDocumentStore } from '../../stores/documentStore'

interface PageSize {
  width: number
  height: number
}

export function PdfViewer() {
  const { activeDoc, activeTabId, activeMeta, setZoom, setCurrentPage } = useDocumentStore()
  const pdfDoc = activeDoc()
  const meta = activeMeta()
  const tabId = activeTabId!
  const zoom = meta?.zoom ?? 1.0

  const containerRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const renderingRef = useRef<Set<number>>(new Set())
  const [numPages, setNumPages] = useState(0)
  const [baseSize, setBaseSize] = useState<PageSize>({ width: 612, height: 792 })

  // Compute actual pixel scale: handle fit-width (-1) and fit-page (-2) special values
  const computeScale = useCallback(
    (size: PageSize): number => {
      const container = containerRef.current
      if (!container) return 1.0
      const availW = container.clientWidth - 48 // padding
      const availH = container.clientHeight - 48
      if (zoom === -1) return availW / size.width
      if (zoom === -2) return Math.min(availW / size.width, availH / size.height)
      return zoom
    },
    [zoom]
  )

  // Initialise when a new doc loads
  useEffect(() => {
    if (!pdfDoc) return
    setNumPages(pdfDoc.numPages)
    renderingRef.current.clear()
    pageRefs.current = new Array(pdfDoc.numPages).fill(null)

    pdfDoc.getPage(1).then((page) => {
      const vp = page.getViewport({ scale: 1 })
      setBaseSize({ width: vp.width, height: vp.height })
      page.cleanup()
    })
  }, [pdfDoc])

  const renderPage = useCallback(
    async (pageNum: number) => {
      if (!pdfDoc || renderingRef.current.has(pageNum)) return
      const container = pageRefs.current[pageNum - 1]
      if (!container) return

      renderingRef.current.add(pageNum)

      const page: PDFPageProxy = await pdfDoc.getPage(pageNum)
      // Use at least 2× render resolution to stay sharp under Windows DPI scaling/emulation
      const renderDpr = Math.max(window.devicePixelRatio, 2)
      const scale = computeScale(baseSize) * renderDpr
      const viewport: PageViewport = page.getViewport({ scale })

      // Canvas
      let canvas = container.querySelector('canvas') as HTMLCanvasElement | null
      if (!canvas) {
        canvas = document.createElement('canvas')
        canvas.style.display = 'block'
        container.innerHTML = ''
        container.appendChild(canvas)
      }
      canvas.width = viewport.width
      canvas.height = viewport.height
      canvas.style.width = `${viewport.width / renderDpr}px`
      canvas.style.height = `${viewport.height / renderDpr}px`

      const ctx = canvas.getContext('2d')!
      const renderTask = page.render({ canvasContext: ctx, viewport })
      await renderTask.promise

      // Text layer for selection
      let textDiv = container.querySelector('.pdf-text-layer') as HTMLDivElement | null
      if (!textDiv) {
        textDiv = document.createElement('div')
        textDiv.className = 'pdf-text-layer'
        textDiv.style.width = canvas.style.width
        textDiv.style.height = canvas.style.height
        container.style.position = 'relative'
        container.appendChild(textDiv)
      } else {
        textDiv.innerHTML = ''
        textDiv.style.width = canvas.style.width
        textDiv.style.height = canvas.style.height
      }

      const textVp = page.getViewport({ scale: computeScale(baseSize) })
      const textLayer = new TextLayer({
        textContentSource: page.streamTextContent(),
        container: textDiv,
        viewport: textVp
      })
      await textLayer.render()

      page.cleanup()
      renderingRef.current.delete(pageNum)
    },
    [pdfDoc, computeScale, baseSize]
  )

  // Intersection observer: render pages as they scroll into view
  useEffect(() => {
    if (!pdfDoc || numPages === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const num = parseInt((entry.target as HTMLElement).dataset.page ?? '0')
            if (num > 0) renderPage(num)
          }
        })
      },
      { root: containerRef.current, rootMargin: '300px 0px', threshold: 0 }
    )

    const els = pageRefs.current.filter(Boolean) as HTMLDivElement[]
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [pdfDoc, numPages, renderPage])

  // Re-render on zoom change: clear existing renders so they get redrawn
  useEffect(() => {
    if (numPages === 0) return
    renderingRef.current.clear()
    pageRefs.current.forEach((el) => {
      if (!el) return
      el.querySelector('canvas')?.remove()
      const tl = el.querySelector('.pdf-text-layer')
      if (tl) tl.innerHTML = ''
    })
    // Trigger re-render for pages currently in view via a scroll event
    containerRef.current?.dispatchEvent(new Event('scroll'))
  }, [zoom, numPages])

  // Track current page from scroll position
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onScroll = () => {
      const containerTop = container.getBoundingClientRect().top
      const containerMid = containerTop + container.clientHeight / 2
      for (let i = 0; i < pageRefs.current.length; i++) {
        const el = pageRefs.current[i]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (r.top <= containerMid && r.bottom >= containerTop) {
          setCurrentPage(tabId, i + 1)
          break
        }
      }
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => container.removeEventListener('scroll', onScroll)
  }, [tabId, setCurrentPage])

  // Ctrl+scroll to zoom
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const cur = activeMeta()?.zoom ?? 1.0
      if (cur < 0) return // skip when fit mode is active
      const delta = e.deltaY > 0 ? -0.1 : 0.1
      setZoom(tabId, parseFloat(Math.min(5, Math.max(0.1, cur + delta)).toFixed(2)))
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [tabId, activeMeta, setZoom])

  if (!pdfDoc || numPages === 0) return null

  const scale = computeScale(baseSize)
  const placeholderW = Math.round(baseSize.width * scale)
  const placeholderH = Math.round(baseSize.height * scale)

  return (
    <div
      ref={containerRef}
      className="h-full overflow-auto bg-gray-400 dark:bg-gray-700 flex flex-col items-center py-4 gap-3"
    >
      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
        <div
          key={pageNum}
          ref={(el) => {
            pageRefs.current[pageNum - 1] = el
          }}
          data-page={pageNum}
          className="bg-white shadow-lg"
          style={{ width: placeholderW, minHeight: placeholderH }}
        />
      ))}
    </div>
  )
}
