import { useEffect, useRef, useCallback, useState } from 'react'
import { TextLayer } from 'pdfjs-dist'
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist'
import { useDocumentStore } from '../../stores/documentStore'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useUIStore } from '../../stores/uiStore'
import { getLayerConfig } from '../../utils/layerConfig'
import { AnnotationLayer } from './AnnotationLayer'
import { SearchHighlightLayer } from './SearchHighlightLayer'
import { FormLayer } from './FormLayer'
import { NativeLinkLayer } from './NativeLinkLayer'
import { SignaturePad } from './SignaturePad'
import { AnnotationContextMenu } from './AnnotationContextMenu'
import { LinkUrlModal } from '../LinkUrlModal'
import type { Annotation, InkStroke, SearchMatch, AnnotRect } from '@shared/types'

interface PdfTextItem {
  str: string
  transform: number[]
  width: number
  height: number
}

interface PageSize { width: number; height: number }

interface PendingText {
  pageIndex: number; pdfX: number; pdfY: number; screenX: number; screenY: number
}

interface DrawState {
  pageIndex: number
  pageRect: DOMRect
  // ink
  currentStroke: number[]   // flat [x0,y0,x1,y1,...] in PDF coords
  completedStrokes: InkStroke[]
  // shapes: start point in PDF coords
  startPdfX: number
  startPdfY: number
  // live endpoint in PDF coords
  endPdfX: number
  endPdfY: number
}

// Convert a CSS point on page to PDF coordinates
function cssToPdf(cssX: number, cssY: number, pageH: number, scale: number) {
  return { x: cssX / scale, y: pageH - cssY / scale }
}

// ── Live preview SVG during drawing ──────────────────────────────────────────
function DrawingPreview({
  draw, tool, color, opacity, strokeWidth, pageWidthPt, pageHeightPt, scale
}: {
  draw: DrawState; tool: string; color: string; opacity: number; strokeWidth: number
  pageWidthPt: number; pageHeightPt: number; scale: number
}) {
  const svgW = pageWidthPt * scale
  const svgH = pageHeightPt * scale
  // Convert PDF point to SVG/screen coords
  const toS = (pdfX: number, pdfY: number) => ({
    x: pdfX * scale,
    y: (pageHeightPt - pdfY) * scale
  })

  const renderShape = () => {
    if (tool === 'ink') {
      const allStrokes = [...draw.completedStrokes.map((s) => s.points), draw.currentStroke]
      return allStrokes.map((pts, si) => {
        if (pts.length < 4) return null
        // Build screen-space points then Catmull-Rom spline
        const sp: { x: number; y: number }[] = []
        for (let i = 0; i < pts.length; i += 2) sp.push(toS(pts[i], pts[i + 1]))
        let d = `M ${sp[0].x} ${sp[0].y}`
        if (sp.length > 2) {
          for (let i = 0; i < sp.length - 1; i++) {
            const p0 = sp[Math.max(0, i - 1)]
            const p1 = sp[i], p2 = sp[i + 1]
            const p3 = sp[Math.min(sp.length - 1, i + 2)]
            const cp1x = p1.x + (p2.x - p0.x) / 6
            const cp1y = p1.y + (p2.y - p0.y) / 6
            const cp2x = p2.x - (p3.x - p1.x) / 6
            const cp2y = p2.y - (p3.y - p1.y) / 6
            d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p2.x} ${p2.y}`
          }
        } else {
          d += ` L ${sp[1].x} ${sp[1].y}`
        }
        return (
          <path key={si} d={d} fill="none"
            stroke={color} strokeOpacity={opacity}
            strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
        )
      })
    }

    const s = toS(draw.startPdfX, draw.startPdfY)
    const e = toS(draw.endPdfX, draw.endPdfY)

    if (tool === 'rect' || tool === 'redact' || tool === 'link') {
      const x = Math.min(s.x, e.x)
      const y = Math.min(s.y, e.y)
      const w = Math.abs(e.x - s.x)
      const h = Math.abs(e.y - s.y)
      if (tool === 'redact') {
        return <rect x={x} y={y} width={w} height={h} fill="#000000" fillOpacity={0.7} />
      }
      if (tool === 'link') {
        return <rect x={x} y={y} width={w} height={h} fill="#2563eb" fillOpacity={0.12} stroke="#2563eb" strokeOpacity={0.8} strokeWidth={1.5} strokeDasharray="4 2" />
      }
      return (
        <rect x={x} y={y} width={w} height={h}
          fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={strokeWidth} />
      )
    }
    if (tool === 'ellipse') {
      const x = Math.min(s.x, e.x)
      const y = Math.min(s.y, e.y)
      const w = Math.abs(e.x - s.x)
      const h = Math.abs(e.y - s.y)
      return (
        <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2}
          fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={strokeWidth} />
      )
    }
    if (tool === 'line') {
      return (
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y}
          stroke={color} strokeOpacity={opacity} strokeWidth={strokeWidth}
          strokeLinecap="round" />
      )
    }
    if (tool === 'arrow') {
      const dx = e.x - s.x
      const dy = e.y - s.y
      const angle = Math.atan2(dy, dx)
      const len = 12
      const spread = 0.4
      const ax1 = e.x - len * Math.cos(angle - spread)
      const ay1 = e.y - len * Math.sin(angle - spread)
      const ax2 = e.x - len * Math.cos(angle + spread)
      const ay2 = e.y - len * Math.sin(angle + spread)
      return (
        <>
          <line x1={s.x} y1={s.y} x2={e.x} y2={e.y}
            stroke={color} strokeOpacity={opacity} strokeWidth={strokeWidth} strokeLinecap="round" />
          <polyline points={`${ax1},${ay1} ${e.x},${e.y} ${ax2},${ay2}`}
            fill="none" stroke={color} strokeOpacity={opacity}
            strokeWidth={strokeWidth} strokeLinejoin="round" />
        </>
      )
    }
    return null
  }

  return (
    <svg style={{
      position: 'absolute', top: 0, left: 0,
      width: svgW, height: svgH, pointerEvents: 'none', zIndex: 20, overflow: 'visible'
    }} viewBox={`0 0 ${svgW} ${svgH}`}>
      {renderShape()}
    </svg>
  )
}

function PolygonPreview({ pts, liveX, liveY, color, opacity, strokeWidth, pageWidthPt, pageHeightPt, scale }: {
  pts: number[]; liveX: number; liveY: number
  color: string; opacity: number; strokeWidth: number
  pageWidthPt: number; pageHeightPt: number; scale: number
}) {
  const svgW = pageWidthPt * scale
  const svgH = pageHeightPt * scale
  const toS = (px: number, py: number) => ({ x: px * scale, y: (pageHeightPt - py) * scale })
  const screenPts: string[] = []
  for (let i = 0; i < pts.length; i += 2) {
    const { x, y } = toS(pts[i], pts[i + 1])
    screenPts.push(`${x},${y}`)
  }
  const live = toS(liveX, liveY)
  screenPts.push(`${live.x},${live.y}`)
  return (
    <svg style={{ position: 'absolute', top: 0, left: 0, width: svgW, height: svgH, pointerEvents: 'none', zIndex: 20, overflow: 'visible' }}
      viewBox={`0 0 ${svgW} ${svgH}`}>
      <polyline points={screenPts.join(' ')} fill="none" stroke={color} strokeOpacity={opacity}
        strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {Array.from({ length: pts.length / 2 }, (_, i) => {
        const { x, y } = toS(pts[i * 2], pts[i * 2 + 1])
        return <circle key={i} cx={x} cy={y} r={i === 0 ? 5 : 3}
          fill={i === 0 ? color : 'white'} fillOpacity={i === 0 ? 0.6 : 1}
          stroke={color} strokeWidth={1.5} />
      })}
    </svg>
  )
}

export function PdfViewer() {
  const { activeDoc, activeTabId, activeMeta, setZoom, setCurrentPage } = useDocumentStore()
  const { activeTool, activeColor, activeOpacity, activeFontSize, addAnnotation, updateAnnotation, stampImageData } = useAnnotationStore()
  const { searchQuery, searchVisible, searchCaseSensitive, searchMatches, currentMatchIndex, setSearchMatches, setCurrentMatchIndex, viewRotation, viewMode, layerRevision } = useUIStore()
  const pdfDoc = activeDoc()
  const meta = activeMeta()
  const tabId = activeTabId!
  const zoom = meta?.zoom ?? 1.0

  const containerRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const renderingRef = useRef<Set<number>>(new Set())
  const [numPages, setNumPages] = useState(0)
  const [baseSize, setBaseSize] = useState<PageSize>({ width: 612, height: 792 })
  const [loadingPages, setLoadingPages] = useState<Set<number>>(new Set())
  const [pendingText, setPendingText] = useState<PendingText | null>(null)
  const [pendingValue, setPendingValue] = useState('')
  const [editingAnnotId, setEditingAnnotId] = useState<string | null>(null)
  const [drawState, setDrawState] = useState<DrawState | null>(null)
  const [signatePending, setSignaturePending] = useState<{ pageIndex: number; pdfX: number; pdfY: number } | null>(null)
  const pendingImageRef = useRef<{ data: string; mimeType: 'image/png' | 'image/jpeg'; aspectRatio: number } | null>(null)
  const [textCtxMenu, setTextCtxMenu] = useState<{
    x: number; y: number; pageIndex: number; rects: AnnotRect[]; text: string
  } | null>(null)
  const [pendingPolygon, setPendingPolygon] = useState<{
    pageIndex: number; pts: number[]; liveX: number; liveY: number
  } | null>(null)
  const [pendingLink, setPendingLink] = useState<{ pageIndex: number; rects: AnnotRect[] } | null>(null)
  const pendingPolyRef = useRef(pendingPolygon)
  useEffect(() => { pendingPolyRef.current = pendingPolygon }, [pendingPolygon])

  const activeStrokeWidth = 2

  const isDrawingTool = (t: string) => ['ink', 'rect', 'ellipse', 'line', 'arrow', 'redact', 'polygon', 'link'].includes(t)

  const computeScale = useCallback(
    (size: PageSize): number => {
      const container = containerRef.current
      if (!container) return 1.0
      const availW = container.clientWidth - 48
      const availH = container.clientHeight - 48
      if (zoom === -1) return availW / size.width
      if (zoom === -2) return Math.min(availW / size.width, availH / size.height)
      return zoom
    },
    [zoom]
  )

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
      const pageEl = pageRefs.current[pageNum - 1]
      if (!pageEl) return
      const wrap = pageEl.querySelector('.page-canvas-wrap') as HTMLDivElement | null
      if (!wrap) return

      renderingRef.current.add(pageNum)
      setLoadingPages((prev) => { const next = new Set(prev); next.add(pageNum); return next })
      try {
        const page: PDFPageProxy = await pdfDoc.getPage(pageNum)
        const renderDpr = Math.max(window.devicePixelRatio, 2)
        const scale = computeScale(baseSize) * renderDpr
        const viewport: PageViewport = page.getViewport({ scale })

        let canvas = wrap.querySelector('canvas') as HTMLCanvasElement | null
        if (!canvas) {
          canvas = document.createElement('canvas')
          canvas.style.display = 'block'
          wrap.appendChild(canvas)
        }
        canvas.width = viewport.width
        canvas.height = viewport.height
        canvas.style.width = `${viewport.width / renderDpr}px`
        canvas.style.height = `${viewport.height / renderDpr}px`

        const ctx = canvas.getContext('2d')!
        const layerCfg = getLayerConfig(tabId)
        await page.render({
          canvasContext: ctx,
          viewport,
          ...(layerCfg ? { optionalContentConfigPromise: Promise.resolve(layerCfg) } : {})
        }).promise

        let textDiv = wrap.querySelector('.pdf-text-layer') as HTMLDivElement | null
        if (!textDiv) {
          textDiv = document.createElement('div')
          textDiv.className = 'pdf-text-layer'
          wrap.appendChild(textDiv)
        } else {
          textDiv.innerHTML = ''
        }
        textDiv.style.width = canvas.style.width
        textDiv.style.height = canvas.style.height

        const textVp = page.getViewport({ scale: computeScale(baseSize) })
        const textLayer = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: textDiv,
          viewport: textVp
        })
        await textLayer.render()
        page.cleanup()
      } catch (err) {
        console.warn('Page render failed, will retry on next scroll', pageNum, err)
      } finally {
        renderingRef.current.delete(pageNum)
        setLoadingPages((prev) => { const next = new Set(prev); next.delete(pageNum); return next })
      }
    },
    [pdfDoc, computeScale, baseSize]
  )

  useEffect(() => {
    if (!pdfDoc || numPages === 0 || viewMode === 'single') return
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
    pageRefs.current.filter(Boolean).forEach((el) => observer.observe(el!))
    return () => observer.disconnect()
  }, [pdfDoc, numPages, renderPage, viewMode])

  // Single-page mode: render the current page whenever it changes
  const currentPage = meta?.currentPage ?? 1
  useEffect(() => {
    if (viewMode !== 'single' || !pdfDoc || numPages === 0) return
    renderingRef.current.clear()
    renderPage(currentPage)
  }, [viewMode, currentPage, pdfDoc, numPages, renderPage])

  useEffect(() => {
    if (numPages === 0 || viewMode === 'single') return
    renderingRef.current.clear()
    pageRefs.current.forEach((el) => {
      if (!el) return
      const wrap = el.querySelector('.page-canvas-wrap')
      if (!wrap) return
      wrap.querySelector('canvas')?.remove()
      const tl = wrap.querySelector('.pdf-text-layer')
      if (tl) tl.innerHTML = ''
    })
    // Re-render pages currently in or near the viewport; the IntersectionObserver
    // only fires on state *changes* so dispatching a scroll event won't re-trigger
    // it for pages that were already intersecting before the canvas clear.
    const container = containerRef.current
    if (container) {
      const cr = container.getBoundingClientRect()
      pageRefs.current.forEach((el) => {
        if (!el) return
        const r = el.getBoundingClientRect()
        const pageNum = parseInt((el as HTMLElement).dataset.page ?? '0')
        if (pageNum > 0 && r.top < cr.bottom + 300 && r.bottom > cr.top - 300) {
          renderPage(pageNum)
        }
      })
    }
  }, [zoom, numPages, viewMode, renderPage])

  // Re-render all pages when OCG layer visibility changes
  useEffect(() => {
    if (!pdfDoc || numPages === 0 || layerRevision === 0) return
    renderingRef.current.clear()
    if (viewMode === 'single') {
      renderPage(currentPage)
    } else {
      containerRef.current?.dispatchEvent(new Event('scroll'))
    }
  }, [layerRevision, pdfDoc, numPages, viewMode, currentPage, renderPage])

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

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const rawZoom = activeMeta()?.zoom ?? 1.0
      // -1 = fit-width, -2 = fit-page. Resolve to the actual numeric scale so
      // ctrl+scroll always works, regardless of the current view mode.
      const cur = rawZoom < 0 ? computeScale(baseSize) : rawZoom
      const delta = e.deltaY > 0 ? -0.05 : 0.05
      const next = parseFloat(Math.min(5, Math.max(0.1, cur + delta)).toFixed(2))
      // Zoom around cursor: keep the content point under the cursor fixed
      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      const ratio = next / cur
      const newScrollLeft = (container.scrollLeft + mouseX) * ratio - mouseX
      const newScrollTop = (container.scrollTop + mouseY) * ratio - mouseY
      setZoom(tabId, next)
      // Apply scroll after React re-renders
      requestAnimationFrame(() => {
        container.scrollLeft = newScrollLeft
        container.scrollTop = newScrollTop
      })
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [tabId, activeMeta, setZoom, computeScale, baseSize])

  // Pinch-to-zoom (touch devices)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let lastDist = 0
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX
        const dy = e.touches[0].clientY - e.touches[1].clientY
        lastDist = Math.hypot(dx, dy)
      }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || lastDist === 0) return
      e.preventDefault()
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      const cur = activeMeta()?.zoom ?? 1.0
      if (cur < 0) { lastDist = dist; return }
      const factor = dist / lastDist
      lastDist = dist
      const next = parseFloat(Math.min(5, Math.max(0.1, cur * factor)).toFixed(2))
      setZoom(tabId, next)
    }
    const onTouchEnd = () => { lastDist = 0 }
    container.addEventListener('touchstart', onTouchStart, { passive: true })
    container.addEventListener('touchmove', onTouchMove, { passive: false })
    container.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      container.removeEventListener('touchstart', onTouchStart)
      container.removeEventListener('touchmove', onTouchMove)
      container.removeEventListener('touchend', onTouchEnd)
    }
  }, [tabId, activeMeta, setZoom])

  // Space+drag and middle-click pan
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let spaceDown = false
    let panning = false
    let lastX = 0
    let lastY = 0

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault()
        spaceDown = true
        container.style.cursor = 'grab'
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDown = false
        if (!panning) container.style.cursor = ''
      }
    }
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1 || (e.button === 0 && spaceDown)) {
        e.preventDefault()
        panning = true
        lastX = e.clientX
        lastY = e.clientY
        container.style.cursor = 'grabbing'
      }
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!panning) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      container.scrollLeft -= dx
      container.scrollTop -= dy
      lastX = e.clientX
      lastY = e.clientY
    }
    const onMouseUp = (e: MouseEvent) => {
      if (panning) {
        panning = false
        container.style.cursor = spaceDown ? 'grab' : ''
      }
      if (e.button === 1) e.preventDefault()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    container.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      container.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
      container.style.cursor = ''
    }
  }, [])

  // Text search: rebuild match list when query or doc changes
  useEffect(() => {
    if (!pdfDoc || !searchVisible || !searchQuery.trim()) {
      setSearchMatches([])
      setCurrentMatchIndex(0)
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      const query = searchCaseSensitive ? searchQuery : searchQuery.toLowerCase()
      const tasks = Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1).map(async (pageNum) => {
        const page = await pdfDoc.getPage(pageNum)
        const textContent = await page.getTextContent()
        page.cleanup()
        const items = (textContent.items as PdfTextItem[]).filter((item) => typeof item.str === 'string')

        // Build concatenated string with item position map
        let fullText = ''
        const itemStarts: number[] = []
        for (const item of items) {
          itemStarts.push(fullText.length)
          fullText += searchCaseSensitive ? item.str : item.str.toLowerCase()
        }

        const pageMatches: SearchMatch[] = []
        let pos = 0
        while (pos <= fullText.length - query.length) {
          const idx = fullText.indexOf(query, pos)
          if (idx === -1) break

          const rects: SearchMatch['rects'] = []
          for (let ii = 0; ii < items.length; ii++) {
            const itemStart = itemStarts[ii]
            const itemEnd = itemStart + items[ii].str.length
            const overlapStart = Math.max(idx, itemStart)
            const overlapEnd = Math.min(idx + query.length, itemEnd)
            if (overlapStart >= overlapEnd) continue
            const item = items[ii]
            const itemLen = item.str.length || 1
            const startRatio = (overlapStart - itemStart) / itemLen
            const lenRatio = (overlapEnd - overlapStart) / itemLen
            const tx = item.transform
            rects.push({
              x: tx[4] + startRatio * item.width,
              y: tx[5],
              w: lenRatio * item.width || 4,
              h: Math.abs(tx[3]) || 12,
            })
          }
          if (rects.length > 0) pageMatches.push({ pageIndex: pageNum - 1, rects })
          pos = idx + 1
        }
        return pageMatches
      })

      const results = (await Promise.all(tasks)).flat()
      if (!cancelled) {
        setSearchMatches(results)
        setCurrentMatchIndex(0)
      }
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [searchQuery, searchVisible, searchCaseSensitive, pdfDoc, setSearchMatches, setCurrentMatchIndex])

  // Scroll to current match when it changes
  useEffect(() => {
    if (searchMatches.length === 0) return
    const match = searchMatches[currentMatchIndex]
    if (!match) return
    const pageEl = document.querySelector(`[data-page="${match.pageIndex + 1}"]`)
    pageEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [currentMatchIndex, searchMatches])

  // Text selection → highlight / underline / strikethrough
  useEffect(() => {
    const markupTools = ['highlight', 'underline', 'strikethrough']
    if (!markupTools.includes(activeTool)) return

    const onMouseUp = () => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      const ancestor = range.commonAncestorContainer as Node
      const pageEl = (ancestor.nodeType === Node.ELEMENT_NODE
        ? (ancestor as HTMLElement)
        : ancestor.parentElement
      )?.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const domRects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1)
      if (domRects.length === 0) return
      const rects = domRects.map((domR) => ({
        x: (domR.left - pageRect.left) / scale,
        y: baseSize.height - (domR.top - pageRect.top + domR.height) / scale,
        w: domR.width / scale,
        h: domR.height / scale
      }))
      addAnnotation(tabId, activeTool as any, pageNum - 1, rects)
      sel.removeAllRanges()
    }
    window.addEventListener('mouseup', onMouseUp)
    return () => window.removeEventListener('mouseup', onMouseUp)
  }, [activeTool, tabId, addAnnotation, computeScale, baseSize])

  // Right-click context menu for text selections (select mode only)
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      const ancestor = range.commonAncestorContainer as Node
      const pageEl = (ancestor.nodeType === Node.ELEMENT_NODE
        ? (ancestor as HTMLElement)
        : ancestor.parentElement
      )?.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      e.preventDefault()
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const domRects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1)
      if (domRects.length === 0) return
      const rects = domRects.map((domR) => ({
        x: (domR.left - pageRect.left) / scale,
        y: baseSize.height - (domR.top - pageRect.top + domR.height) / scale,
        w: domR.width / scale,
        h: domR.height / scale
      }))
      setTextCtxMenu({ x: e.clientX, y: e.clientY, pageIndex: pageNum - 1, rects, text: sel.toString() })
    }
    window.addEventListener('contextmenu', onContextMenu)
    return () => window.removeEventListener('contextmenu', onContextMenu)
  }, [computeScale, baseSize])

  // Drawing tools: mousedown starts, mousemove updates, mouseup commits
  useEffect(() => {
    if (!isDrawingTool(activeTool)) return

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      e.preventDefault()
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const cssX = e.clientX - pageRect.left
      const cssY = e.clientY - pageRect.top
      const { x: pdfX, y: pdfY } = cssToPdf(cssX, cssY, baseSize.height, scale)
      setDrawState({
        pageIndex: pageNum - 1,
        pageRect,
        currentStroke: [pdfX, pdfY],
        completedStrokes: [],
        startPdfX: pdfX, startPdfY: pdfY,
        endPdfX: pdfX, endPdfY: pdfY
      })
    }
    window.addEventListener('mousedown', onMouseDown)
    return () => window.removeEventListener('mousedown', onMouseDown)
  }, [activeTool, computeScale, baseSize])

  useEffect(() => {
    if (!drawState || !isDrawingTool(activeTool)) return

    const onMouseMove = (e: MouseEvent) => {
      const scale = computeScale(baseSize)
      const cssX = e.clientX - drawState.pageRect.left
      const cssY = e.clientY - drawState.pageRect.top
      const { x: pdfX, y: pdfY } = cssToPdf(cssX, cssY, baseSize.height, scale)
      setDrawState((prev) => {
        if (!prev) return prev
        if (activeTool === 'ink') {
          // Subsample: skip point if < 2 screen-pixels from the last one
          const pts = prev.currentStroke
          if (pts.length >= 2) {
            const lpx = pts[pts.length - 2], lpy = pts[pts.length - 1]
            const dxs = (pdfX - lpx) * scale, dys = (pdfY - lpy) * scale
            if (dxs * dxs + dys * dys < 4) return prev
          }
          return { ...prev, currentStroke: [...prev.currentStroke, pdfX, pdfY], endPdfX: pdfX, endPdfY: pdfY }
        }
        return { ...prev, endPdfX: pdfX, endPdfY: pdfY }
      })
    }

    const onMouseUp = () => {
      if (!drawState) return
      const scale = computeScale(baseSize)

      if (activeTool === 'ink') {
        const allStrokes = [...drawState.completedStrokes, { points: drawState.currentStroke }]
        if (allStrokes[0]?.points.length >= 4) {
          // Compute bounding rect in PDF coords
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
          for (const stroke of allStrokes) {
            for (let i = 0; i < stroke.points.length; i += 2) {
              const px = stroke.points[i], py = stroke.points[i + 1]
              minX = Math.min(minX, px); maxX = Math.max(maxX, px)
              minY = Math.min(minY, py); maxY = Math.max(maxY, py)
            }
          }
          const annot = addAnnotation(tabId, 'ink', drawState.pageIndex, [{
            x: minX, y: minY, w: maxX - minX || 1, h: maxY - minY || 1
          }])
          updateAnnotation(tabId, annot.id, { inkStrokes: allStrokes, strokeWidth: activeStrokeWidth })
        }
      } else if (activeTool === 'link') {
        const x = Math.min(drawState.startPdfX, drawState.endPdfX)
        const y = Math.min(drawState.startPdfY, drawState.endPdfY)
        const w = Math.abs(drawState.endPdfX - drawState.startPdfX)
        const h = Math.abs(drawState.endPdfY - drawState.startPdfY)
        if (w > 2 && h > 2) {
          setPendingLink({ pageIndex: drawState.pageIndex, rects: [{ x, y, w, h }] })
        }
      } else if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'redact') {
        const x = Math.min(drawState.startPdfX, drawState.endPdfX)
        const y = Math.min(drawState.startPdfY, drawState.endPdfY)
        const w = Math.abs(drawState.endPdfX - drawState.startPdfX)
        const h = Math.abs(drawState.endPdfY - drawState.startPdfY)
        if (w > 2 && h > 2) {
          addAnnotation(tabId, activeTool as any, drawState.pageIndex, [{ x, y, w, h }])
        }
      } else if (activeTool === 'line' || activeTool === 'arrow') {
        const dx = drawState.endPdfX - drawState.startPdfX
        const dy = drawState.endPdfY - drawState.startPdfY
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          const x = Math.min(drawState.startPdfX, drawState.endPdfX)
          const y = Math.min(drawState.startPdfY, drawState.endPdfY)
          const w = Math.abs(dx) || 1
          const h = Math.abs(dy) || 1
          const annot = addAnnotation(tabId, activeTool as any, drawState.pageIndex, [{ x, y, w, h }])
          updateAnnotation(tabId, annot.id, {
            lineStart: { x: drawState.startPdfX, y: drawState.startPdfY },
            lineEnd: { x: drawState.endPdfX, y: drawState.endPdfY },
            strokeWidth: activeStrokeWidth
          })
        }
      }
      setDrawState(null)
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [drawState, activeTool, tabId, computeScale, baseSize, addAnnotation, updateAnnotation])

  // Click to place image
  useEffect(() => {
    if (activeTool !== 'image') return
    const onClick = async (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-annot-id]')) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return

      // If no pending image, open file picker first
      if (!pendingImageRef.current) {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/png,image/jpeg'
        input.onchange = () => {
          const file = input.files?.[0]
          if (!file) return
          const reader = new FileReader()
          reader.onload = () => {
            const dataUrl = reader.result as string
            const mimeType = file.type as 'image/png' | 'image/jpeg'
            const base64 = dataUrl.split(',')[1]
            const img = new Image()
            img.onload = () => {
              pendingImageRef.current = { data: base64, mimeType, aspectRatio: img.width / img.height }
            }
            img.src = dataUrl
          }
          reader.readAsDataURL(file)
        }
        input.click()
        return
      }

      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      const { data, mimeType, aspectRatio } = pendingImageRef.current
      const W = 150  // default width in PDF pts (~2 inches)
      const H = W / aspectRatio
      const annot = addAnnotation(tabId, 'image', pageNum - 1, [{ x: pdfX, y: pdfY - H, w: W, h: H }])
      updateAnnotation(tabId, annot.id, { imageData: data, imageMimeType: mimeType, opacity: 1 })
      pendingImageRef.current = null
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [activeTool, computeScale, baseSize, tabId, addAnnotation, updateAnnotation])

  // Click to place signature
  useEffect(() => {
    if (activeTool !== 'signature') return
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-annot-id]')) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      setSignaturePending({ pageIndex: pageNum - 1, pdfX, pdfY })
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [activeTool, computeScale, baseSize])

  // Click to place a stamp image
  useEffect(() => {
    if (activeTool !== 'stamp') return
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-annot-id]')) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0 || !stampImageData) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      const W = 140, H = 40  // stamp size in PDF pts
      const annot = addAnnotation(tabId, 'image', pageNum - 1, [{ x: pdfX - W / 2, y: pdfY - H / 2, w: W, h: H }])
      updateAnnotation(tabId, annot.id, { imageData: stampImageData, imageMimeType: 'image/png', opacity: 0.85 })
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [activeTool, stampImageData, computeScale, baseSize, tabId, addAnnotation, updateAnnotation])

  // Clear pending polygon when tool changes away
  useEffect(() => {
    if (activeTool !== 'polygon') setPendingPolygon(null)
  }, [activeTool])

  // Polygon tool: click to add vertices, click near first to close, Enter to commit
  useEffect(() => {
    if (activeTool !== 'polygon') return

    const commitPolygon = () => {
      const poly = pendingPolyRef.current
      if (!poly || poly.pts.length < 6) { setPendingPolygon(null); return }
      const xs: number[] = [], ys: number[] = []
      for (let i = 0; i < poly.pts.length; i += 2) { xs.push(poly.pts[i]); ys.push(poly.pts[i + 1]) }
      const minX = Math.min(...xs), maxX = Math.max(...xs)
      const minY = Math.min(...ys), maxY = Math.max(...ys)
      const annot = addAnnotation(tabId, 'polygon', poly.pageIndex, [{ x: minX, y: minY, w: maxX - minX || 1, h: maxY - minY || 1 }])
      updateAnnotation(tabId, annot.id, { polygonPoints: [...poly.pts], strokeWidth: activeStrokeWidth })
      setPendingPolygon(null)
    }

    const onMouseMove = (e: MouseEvent) => {
      const poly = pendingPolyRef.current
      if (!poly) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl || parseInt(pageEl.dataset.page ?? '0') !== poly.pageIndex + 1) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      setPendingPolygon(prev => prev ? { ...prev, liveX: pdfX, liveY: pdfY } : null)
    }

    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-annot-id]')) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      const poly = pendingPolyRef.current
      if (!poly) {
        setPendingPolygon({ pageIndex: pageNum - 1, pts: [pdfX, pdfY], liveX: pdfX, liveY: pdfY })
      } else if (poly.pageIndex !== pageNum - 1) {
        setPendingPolygon({ pageIndex: pageNum - 1, pts: [pdfX, pdfY], liveX: pdfX, liveY: pdfY })
      } else {
        // Check if clicking near first vertex to close
        const firstScreenX = poly.pts[0] * scale + pageRect.left
        const firstScreenY = (baseSize.height - poly.pts[1]) * scale + pageRect.top
        const dist = Math.hypot(e.clientX - firstScreenX, e.clientY - firstScreenY)
        if (poly.pts.length >= 6 && dist < 15) {
          commitPolygon()
        } else {
          setPendingPolygon(prev => prev ? { ...prev, pts: [...prev.pts, pdfX, pdfY] } : null)
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); commitPolygon() }
    }

    window.addEventListener('click', onClick)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('click', onClick)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeTool, computeScale, baseSize, tabId, addAnnotation, updateAnnotation])

  // Click to place note or freetext
  useEffect(() => {
    if (activeTool !== 'note' && activeTool !== 'freetext') return
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.freetext-input')) return
      // Don't place a new annotation if user clicked on an existing one
      if ((e.target as Element).closest('[data-annot-id]')) return
      const target = e.target as Element
      const pageEl = target.closest('[data-page]') as HTMLElement | null
      if (!pageEl) return
      const pageNum = parseInt(pageEl.dataset.page ?? '0')
      if (pageNum === 0) return
      const pageRect = pageEl.getBoundingClientRect()
      const scale = computeScale(baseSize)
      const pdfX = (e.clientX - pageRect.left) / scale
      const pdfY = baseSize.height - (e.clientY - pageRect.top) / scale
      setPendingText({ pageIndex: pageNum - 1, pdfX, pdfY, screenX: e.clientX, screenY: e.clientY })
      setPendingValue('')
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [activeTool, computeScale, baseSize])

  const commitTypedSignature = (base64: string) => {
    if (!signatePending) return
    const { pageIndex, pdfX, pdfY } = signatePending
    const SIG_W_PDF = 180, SIG_H_PDF = 65
    const annot = addAnnotation(tabId, 'image', pageIndex, [{ x: pdfX, y: pdfY - SIG_H_PDF, w: SIG_W_PDF, h: SIG_H_PDF }])
    updateAnnotation(tabId, annot.id, { imageData: base64, imageMimeType: 'image/png', opacity: 1 })
    setSignaturePending(null)
  }

  const commitSignature = (strokes: number[][]) => {
    if (!signatePending) return
    const { pageIndex, pdfX, pdfY } = signatePending
    // Canvas is 360x130 px; signature placed at 180x65 PDF pts to the right and below click
    const SIG_W_PDF = 180
    const SIG_H_PDF = 65
    const PAD_W = 360
    const PAD_H = 130
    const inkStrokes = strokes.map((pts) => {
      const pdfPts: number[] = []
      for (let i = 0; i < pts.length; i += 2) {
        pdfPts.push(pdfX + (pts[i] / PAD_W) * SIG_W_PDF)
        pdfPts.push(pdfY - (pts[i + 1] / PAD_H) * SIG_H_PDF)  // flip Y
      }
      return { points: pdfPts }
    })
    const allX: number[] = [], allY: number[] = []
    for (const s of inkStrokes) {
      for (let i = 0; i < s.points.length; i += 2) { allX.push(s.points[i]); allY.push(s.points[i + 1]) }
    }
    const minX = Math.min(...allX), maxX = Math.max(...allX)
    const minY = Math.min(...allY), maxY = Math.max(...allY)
    const annot = addAnnotation(tabId, 'ink', pageIndex, [{ x: minX, y: minY, w: maxX - minX || 1, h: maxY - minY || 1 }])
    updateAnnotation(tabId, annot.id, { inkStrokes, strokeWidth: 1.5, color: '#1d2d50', opacity: 1 })
    setSignaturePending(null)
  }

  const handleAnnotEdit = (annot: Annotation, screenX: number, screenY: number) => {
    setEditingAnnotId(annot.id)
    setPendingText({ pageIndex: 0, pdfX: 0, pdfY: 0, screenX, screenY })
    setPendingValue(annot.contents ?? '')
  }

  const commitText = () => {
    if (editingAnnotId) {
      if (pendingValue.trim()) updateAnnotation(tabId, editingAnnotId, { contents: pendingValue.trim() })
      setEditingAnnotId(null)
      setPendingText(null)
      setPendingValue('')
      return
    }
    if (!pendingText || !pendingValue.trim()) { setPendingText(null); return }
    if (activeTool === 'note') {
      addAnnotation(tabId, 'note', pendingText.pageIndex,
        [{ x: pendingText.pdfX, y: pendingText.pdfY - 24, w: 24, h: 24 }], pendingValue.trim())
    } else {
      const ft = addAnnotation(tabId, 'freetext', pendingText.pageIndex,
        [{ x: pendingText.pdfX, y: pendingText.pdfY - 60, w: 150, h: 60 }], pendingValue.trim())
      updateAnnotation(tabId, ft.id, { fontSize: activeFontSize, color: activeColor, opacity: activeOpacity })
    }
    setPendingText(null)
    setPendingValue('')
  }

  if (!pdfDoc || numPages === 0) return null

  const scale = computeScale(baseSize)
  const placeholderW = Math.round(baseSize.width * scale)
  const placeholderH = Math.round(baseSize.height * scale)

  const renderPageDiv = (pageNum: number) => (
    <div
      key={pageNum}
      ref={(el) => { pageRefs.current[pageNum - 1] = el }}
      data-page={pageNum}
      className="bg-white shadow-lg relative"
      style={{ width: placeholderW, minHeight: placeholderH, userSelect: drawState ? 'none' : undefined }}
    >
      <div className="page-canvas-wrap" style={{ position: 'relative' }} />
      {loadingPages.has(pageNum) && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-gray-900/60 z-30 pointer-events-none">
          <svg className="animate-spin w-8 h-8 text-gray-400" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}
      <AnnotationLayer tabId={tabId} pageIndex={pageNum - 1} pageWidthPt={baseSize.width} pageHeightPt={baseSize.height} scale={scale} onAnnotEdit={handleAnnotEdit} />
      <FormLayer tabId={tabId} pageIndex={pageNum - 1} pdfDoc={pdfDoc} pageHeightPt={baseSize.height} scale={scale} />
      <NativeLinkLayer pageIndex={pageNum - 1} pdfDoc={pdfDoc} pageHeightPt={baseSize.height} scale={scale} />
      {searchVisible && searchMatches.length > 0 && (
        <SearchHighlightLayer pageIndex={pageNum - 1} matches={searchMatches} currentMatchIndex={currentMatchIndex} pageWidthPt={baseSize.width} pageHeightPt={baseSize.height} scale={scale} />
      )}
      {drawState && drawState.pageIndex === pageNum - 1 && (
        <DrawingPreview draw={drawState} tool={activeTool} color={activeColor} opacity={activeOpacity} strokeWidth={activeStrokeWidth} pageWidthPt={baseSize.width} pageHeightPt={baseSize.height} scale={scale} />
      )}
      {pendingPolygon && pendingPolygon.pageIndex === pageNum - 1 && (
        <PolygonPreview pts={pendingPolygon.pts} liveX={pendingPolygon.liveX} liveY={pendingPolygon.liveY} color={activeColor} opacity={activeOpacity} strokeWidth={activeStrokeWidth} pageWidthPt={baseSize.width} pageHeightPt={baseSize.height} scale={scale} />
      )}
    </div>
  )

  const twoUpPairs: number[][] = []
  if (viewMode === 'two-up') {
    for (let i = 1; i <= numPages; i += 2) {
      twoUpPairs.push(i + 1 <= numPages ? [i, i + 1] : [i])
    }
  }

  return (
    <>
      <div
        ref={containerRef}
        className={`h-full overflow-auto bg-gray-400 dark:bg-gray-700 flex flex-col items-center py-4 gap-3${isDrawingTool(activeTool) ? ' drawing-mode' : ''}`}
        style={{ cursor: isDrawingTool(activeTool) ? 'crosshair' : undefined, transform: viewRotation ? `rotate(${viewRotation}deg)` : undefined, transformOrigin: 'center center' }}
      >
        {viewMode === 'single' && (
          <>
            {renderPageDiv(currentPage)}
            <div className="flex items-center gap-3 mt-1">
              <button
                onClick={() => setCurrentPage(tabId, Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1}
                className="toolbar-btn text-gray-200 disabled:opacity-30"
              >← Prev</button>
              <span className="text-xs text-gray-300">{currentPage} / {numPages}</span>
              <button
                onClick={() => setCurrentPage(tabId, Math.min(numPages, currentPage + 1))}
                disabled={currentPage >= numPages}
                className="toolbar-btn text-gray-200 disabled:opacity-30"
              >Next →</button>
            </div>
          </>
        )}
        {viewMode === 'two-up' && twoUpPairs.map((pair, pi) => (
          <div key={pi} className="flex flex-row gap-3">
            {pair.map(renderPageDiv)}
          </div>
        ))}
        {viewMode === 'continuous' && Array.from({ length: numPages }, (_, i) => i + 1).map(renderPageDiv)}
      </div>

      {signatePending && (
        <SignaturePad
          onApply={commitSignature}
          onApplyImage={commitTypedSignature}
          onCancel={() => setSignaturePending(null)}
        />
      )}

      {textCtxMenu && (
        <AnnotationContextMenu
          x={textCtxMenu.x}
          y={textCtxMenu.y}
          onClose={() => setTextCtxMenu(null)}
          items={[
            {
              label: 'Copy text',
              action: () => navigator.clipboard.writeText(textCtxMenu.text).catch(() => {})
            },
            {
              label: 'Highlight',
              action: () => { addAnnotation(tabId, 'highlight', textCtxMenu.pageIndex, textCtxMenu.rects); window.getSelection()?.removeAllRanges() }
            },
            {
              label: 'Underline',
              action: () => { addAnnotation(tabId, 'underline', textCtxMenu.pageIndex, textCtxMenu.rects); window.getSelection()?.removeAllRanges() }
            },
            {
              label: 'Strikethrough',
              action: () => { addAnnotation(tabId, 'strikethrough', textCtxMenu.pageIndex, textCtxMenu.rects); window.getSelection()?.removeAllRanges() }
            },
            {
              label: 'Add note…',
              action: () => {
                const r = textCtxMenu.rects[0]
                if (!r) return
                setPendingText({ pageIndex: textCtxMenu.pageIndex, pdfX: r.x, pdfY: r.y + r.h, screenX: textCtxMenu.x, screenY: textCtxMenu.y })
                window.getSelection()?.removeAllRanges()
              }
            },
            {
              label: 'Add link…',
              action: () => {
                const rects = textCtxMenu.rects
                const pageIndex = textCtxMenu.pageIndex
                setTextCtxMenu(null)
                window.getSelection()?.removeAllRanges()
                setPendingLink({ pageIndex, rects })
              }
            },
            {
              label: 'Correct text…',
              action: () => {
                // Place a freetext box at the selection; its opaque background covers the original text
                const rects = textCtxMenu.rects
                if (rects.length === 0) return
                const minX = Math.min(...rects.map(r => r.x))
                const maxX = Math.max(...rects.map(r => r.x + r.w))
                const maxY = Math.max(...rects.map(r => r.y + r.h))
                setPendingText({
                  pageIndex: textCtxMenu.pageIndex,
                  pdfX: minX,
                  pdfY: maxY,
                  screenX: textCtxMenu.x,
                  screenY: textCtxMenu.y,
                })
                setPendingValue(textCtxMenu.text)
                window.getSelection()?.removeAllRanges()
              }
            },
          ]}
        />
      )}

      {pendingText && (
        <textarea
          autoFocus
          className="freetext-input fixed z-50 border-2 border-blue-500 rounded p-1.5 text-sm shadow-lg resize"
          style={{
            left: pendingText.screenX, top: pendingText.screenY,
            width: 200, height: 90,
            background: '#f2d5c0', color: '#333', borderColor: '#c8956a'
          }}
          value={pendingValue}
          onChange={(e) => setPendingValue(e.target.value)}
          placeholder={editingAnnotId ? 'Edit text…' : activeTool === 'note' ? 'Note text, Enter to save…' : 'Type text, Enter to place…'}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText() }
            if (e.key === 'Escape') { setPendingText(null); setPendingValue(''); setEditingAnnotId(null) }
          }}
        />
      )}
      {pendingLink && (
        <LinkUrlModal
          onApply={(url) => {
            const annot = addAnnotation(tabId, 'link', pendingLink.pageIndex, pendingLink.rects)
            updateAnnotation(tabId, annot.id, { uri: url, color: '#2563eb', opacity: 1 })
            setPendingLink(null)
          }}
          onClose={() => setPendingLink(null)}
        />
      )}
    </>
  )
}
