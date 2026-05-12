import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useUIStore } from '../../stores/uiStore'
import { useDocumentStore } from '../../stores/documentStore'
import { AnnotationContextMenu } from './AnnotationContextMenu'
import { LinkUrlModal } from '../LinkUrlModal'
import type { Annotation, AnnotRect } from '@shared/types'

interface Props {
  tabId: string
  pageIndex: number
  pageWidthPt: number
  pageHeightPt: number
  scale: number
  onAnnotEdit?: (annot: Annotation, screenX: number, screenY: number) => void
}

interface DragState {
  annotId: string
  kind: 'move' | 'resize'
  startX: number
  startY: number
  origRects: AnnotRect[]
}

function pdfToSvg(pdfX: number, pdfY: number, pageHeightPt: number, scale: number) {
  return { x: pdfX * scale, y: (pageHeightPt - pdfY) * scale }
}

function pdfRectToSvg(rect: AnnotRect, pageHeightPt: number, scale: number) {
  return {
    x: rect.x * scale,
    y: (pageHeightPt - rect.y - rect.h) * scale,
    w: rect.w * scale,
    h: rect.h * scale
  }
}

// ── Markup annotations ────────────────────────────────────────────────────────

function HighlightRects({ rects, color, opacity, pageHeightPt, scale }: {
  rects: AnnotRect[]; color: string; opacity: number; pageHeightPt: number; scale: number
}) {
  return <>
    {rects.map((r, i) => {
      const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
      return <rect key={i} x={x} y={y} width={w} height={h} fill={color} fillOpacity={opacity} />
    })}
  </>
}

function UnderlineRects({ rects, color, opacity, pageHeightPt, scale }: {
  rects: AnnotRect[]; color: string; opacity: number; pageHeightPt: number; scale: number
}) {
  return <>
    {rects.map((r, i) => {
      const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
      return <line key={i} x1={x} y1={y + h} x2={x + w} y2={y + h}
        stroke={color} strokeOpacity={opacity} strokeWidth={1.5} />
    })}
  </>
}

function StrikeoutRects({ rects, color, opacity, pageHeightPt, scale }: {
  rects: AnnotRect[]; color: string; opacity: number; pageHeightPt: number; scale: number
}) {
  return <>
    {rects.map((r, i) => {
      const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
      return <line key={i} x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2}
        stroke={color} strokeOpacity={opacity} strokeWidth={1.5} />
    })}
  </>
}

// ── Ink ───────────────────────────────────────────────────────────────────────

// Catmull-Rom spline → cubic Bezier path for smooth ink rendering
function inkPointsToPath(pts: number[], pageHeightPt: number, scale: number): string {
  if (pts.length < 4) return ''
  const screenPts: { x: number; y: number }[] = []
  for (let i = 0; i < pts.length; i += 2) {
    screenPts.push(pdfToSvg(pts[i], pts[i + 1], pageHeightPt, scale))
  }
  if (screenPts.length === 2) {
    return `M ${screenPts[0].x} ${screenPts[0].y} L ${screenPts[1].x} ${screenPts[1].y}`
  }
  let d = `M ${screenPts[0].x} ${screenPts[0].y}`
  for (let i = 0; i < screenPts.length - 1; i++) {
    const p0 = screenPts[Math.max(0, i - 1)]
    const p1 = screenPts[i]
    const p2 = screenPts[i + 1]
    const p3 = screenPts[Math.min(screenPts.length - 1, i + 2)]
    // Catmull-Rom to Bezier control points (tension = 0.5)
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p2.x} ${p2.y}`
  }
  return d
}

function InkAnnotation({ annot, pageHeightPt, scale }: {
  annot: Annotation; pageHeightPt: number; scale: number
}) {
  const strokes = annot.inkStrokes ?? []
  const sw = annot.strokeWidth ?? 2
  return <>
    {strokes.map((stroke, si) => {
      const d = inkPointsToPath(stroke.points, pageHeightPt, scale)
      if (!d) return null
      return <path key={si} d={d} fill="none"
        stroke={annot.color} strokeOpacity={annot.opacity}
        strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    })}
  </>
}

// ── Shapes ────────────────────────────────────────────────────────────────────

function RectAnnotation({ annot, pageHeightPt, scale }: {
  annot: Annotation; pageHeightPt: number; scale: number
}) {
  const r = annot.rects[0]
  if (!r) return null
  const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
  return <rect x={x} y={y} width={w} height={h}
    fill="none" stroke={annot.color} strokeOpacity={annot.opacity}
    strokeWidth={annot.strokeWidth ?? 2} />
}

function LineAnnotation({ annot, pageHeightPt, scale }: {
  annot: Annotation; pageHeightPt: number; scale: number
}) {
  const ls = annot.lineStart
  const le = annot.lineEnd
  if (!ls || !le) return null
  const s = pdfToSvg(ls.x, ls.y, pageHeightPt, scale)
  const e = pdfToSvg(le.x, le.y, pageHeightPt, scale)
  return <line x1={s.x} y1={s.y} x2={e.x} y2={e.y}
    stroke={annot.color} strokeOpacity={annot.opacity}
    strokeWidth={annot.strokeWidth ?? 2} strokeLinecap="round" />
}

function ArrowAnnotation({ annot, pageHeightPt, scale }: {
  annot: Annotation; pageHeightPt: number; scale: number
}) {
  const ls = annot.lineStart
  const le = annot.lineEnd
  if (!ls || !le) return null
  const s = pdfToSvg(ls.x, ls.y, pageHeightPt, scale)
  const e = pdfToSvg(le.x, le.y, pageHeightPt, scale)
  const dx = e.x - s.x
  const dy = e.y - s.y
  const angle = Math.atan2(dy, dx)
  const len = 12
  const spread = 0.4
  const ax1 = e.x - len * Math.cos(angle - spread)
  const ay1 = e.y - len * Math.sin(angle - spread)
  const ax2 = e.x - len * Math.cos(angle + spread)
  const ay2 = e.y - len * Math.sin(angle + spread)
  return <>
    <line x1={s.x} y1={s.y} x2={e.x} y2={e.y}
      stroke={annot.color} strokeOpacity={annot.opacity}
      strokeWidth={annot.strokeWidth ?? 2} strokeLinecap="round" />
    <polyline points={`${ax1},${ay1} ${e.x},${e.y} ${ax2},${ay2}`}
      fill="none" stroke={annot.color} strokeOpacity={annot.opacity}
      strokeWidth={annot.strokeWidth ?? 2} strokeLinejoin="round" />
  </>
}

// ── Note / FreeText ───────────────────────────────────────────────────────────

const RESIZE_HANDLE = 8

function NoteMarker({ annot, pageHeightPt, scale, selected }: {
  annot: Annotation; pageHeightPt: number; scale: number; selected: boolean
}) {
  const r = annot.rects[0]
  if (!r) return null
  const { x, y } = pdfRectToSvg(r, pageHeightPt, scale)
  const S = 22
  const fold = 6
  return (
    <g style={{ cursor: 'move' }}>
      {selected && (
        <rect x={x - 3} y={y - 3} width={S + 6} height={S + 6}
          fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="4 2" rx={3} />
      )}
      <polygon
        points={`${x},${y} ${x + S - fold},${y} ${x + S},${y + fold} ${x + S},${y + S} ${x},${y + S}`}
        fill={annot.color} stroke="rgba(0,0,0,0.3)" strokeWidth={1}
      />
      <polygon
        points={`${x + S - fold},${y} ${x + S},${y + fold} ${x + S - fold},${y + fold}`}
        fill="rgba(0,0,0,0.18)"
      />
      <line x1={x + 4} y1={y + 9} x2={x + S - 4} y2={y + 9} stroke="rgba(0,0,0,0.28)" strokeWidth={1} />
      <line x1={x + 4} y1={y + 14} x2={x + S - 4} y2={y + 14} stroke="rgba(0,0,0,0.28)" strokeWidth={1} />
      {annot.contents && <title>{annot.contents}</title>}
    </g>
  )
}

function FreeTextBox({ annot, pageHeightPt, scale, selected, onResizeStart }: {
  annot: Annotation; pageHeightPt: number; scale: number; selected: boolean
  onResizeStart?: (e: React.MouseEvent) => void
}) {
  const r = annot.rects[0]
  if (!r) return null
  const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
  return (
    <g>
      {selected && (
        <rect x={x - 2} y={y - 2} width={w + 4} height={h + 4}
          fill="none" stroke="#2563eb" strokeWidth={1.5} strokeDasharray="4 2" rx={3} />
      )}
      <rect x={x} y={y} width={w} height={h}
        fill="#f2d5c0" stroke="#c8956a" strokeWidth={1.5} rx={2} />
      <foreignObject x={x + 4} y={y + 4} width={Math.max(0, w - 8)} height={Math.max(0, h - 8)}>
        <div style={{
          fontSize: (annot.fontSize ?? 11) * scale, color: '#333', wordBreak: 'break-word',
          whiteSpace: 'pre-wrap', overflow: 'hidden', height: '100%',
          lineHeight: 1.4, userSelect: 'text', pointerEvents: 'none'
        }}>
          {annot.contents}
        </div>
      </foreignObject>
      {selected && onResizeStart && (
        <rect
          x={x + w - RESIZE_HANDLE} y={y + h - RESIZE_HANDLE}
          width={RESIZE_HANDLE} height={RESIZE_HANDLE}
          fill="#2563eb" rx={1}
          style={{ cursor: 'se-resize', pointerEvents: 'all' }}
          onMouseDown={(e) => { e.stopPropagation(); onResizeStart(e) }}
        />
      )}
    </g>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

interface ContextMenuState { x: number; y: number; annotId: string }

export function AnnotationLayer({ tabId, pageIndex, pageWidthPt, pageHeightPt, scale, onAnnotEdit }: Props) {
  const { getPageAnnotations, activeTool, updateAnnotation, deleteAnnotation } = useAnnotationStore()
  const { selectedAnnotId, setSelectedAnnotId } = useUIStore()
  const annotations = getPageAnnotations(tabId, pageIndex)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [urlEditAnnotId, setUrlEditAnnotId] = useState<string | null>(null)

  useEffect(() => {
    if (!drag) return
    const onMove = (e: MouseEvent) => {
      const dx = (e.clientX - drag.startX) / scale
      const dy = (e.clientY - drag.startY) / scale
      let newRects: AnnotRect[]
      if (drag.kind === 'move') {
        newRects = drag.origRects.map((r) => ({ ...r, x: r.x + dx, y: r.y - dy }))
      } else {
        newRects = drag.origRects.map((r) => ({
          ...r,
          y: r.y - dy,
          w: Math.max(40 / scale, r.w + dx),
          h: Math.max(20 / scale, r.h + dy)
        }))
      }
      updateAnnotation(tabId, drag.annotId, { rects: newRects })
    }
    const onUp = () => setDrag(null)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [drag, scale, tabId, updateAnnotation])

  const svgW = pageWidthPt * scale
  const svgH = pageHeightPt * scale

  const renderAnnotation = (annot: Annotation) => {
    const isSelected = selectedAnnotId === annot.id
    const isMovable = annot.type === 'note' || annot.type === 'freetext' || annot.type === 'image'

    const handleMouseDown = (e: React.MouseEvent) => {
      if (!isMovable || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      setSelectedAnnotId(annot.id)
      setDrag({
        annotId: annot.id, kind: 'move',
        startX: e.clientX, startY: e.clientY,
        origRects: annot.rects.map((r) => ({ ...r }))
      })
    }

    const handleDoubleClick = (e: React.MouseEvent) => {
      if (isMovable && onAnnotEdit) { e.stopPropagation(); onAnnotEdit(annot, e.clientX, e.clientY) }
    }

    const handleClick = (e: React.MouseEvent) => {
      e.stopPropagation()
      setSelectedAnnotId(isSelected ? null : annot.id)
    }

    const handleContextMenu = (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setSelectedAnnotId(annot.id)
      setContextMenu({ x: e.clientX, y: e.clientY, annotId: annot.id })
    }

    let el: JSX.Element
    switch (annot.type) {
      case 'highlight':
        el = <HighlightRects rects={annot.rects} color={annot.color} opacity={annot.opacity} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'underline':
        el = <UnderlineRects rects={annot.rects} color={annot.color} opacity={annot.opacity} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'strikethrough':
        el = <StrikeoutRects rects={annot.rects} color={annot.color} opacity={annot.opacity} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'note':
        el = <NoteMarker annot={annot} pageHeightPt={pageHeightPt} scale={scale} selected={isSelected} />
        break
      case 'freetext':
        el = <FreeTextBox annot={annot} pageHeightPt={pageHeightPt} scale={scale} selected={isSelected}
          onResizeStart={(e) => {
            e.preventDefault()
            setDrag({ annotId: annot.id, kind: 'resize', startX: e.clientX, startY: e.clientY, origRects: annot.rects.map((r) => ({ ...r })) })
          }} />
        break
      case 'ink':
        el = <InkAnnotation annot={annot} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'rect':
        el = <RectAnnotation annot={annot} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'ellipse': {
        const r = annot.rects[0]
        if (!r) return null
        const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
        const sw = annot.strokeWidth ?? 2
        el = (
          <ellipse
            cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2}
            fill="none" stroke={annot.color} strokeOpacity={annot.opacity} strokeWidth={sw}
          />
        )
        break
      }
      case 'redact': {
        const r = annot.rects[0]
        if (!r) return null
        const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
        el = <rect x={x} y={y} width={w} height={h} fill="#000000" fillOpacity={1} />
        break
      }
      case 'image': {
        const r = annot.rects[0]
        if (!r || !annot.imageData) return null
        const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
        const href = `data:${annot.imageMimeType ?? 'image/png'};base64,${annot.imageData}`
        el = (
          <>
            <image href={href} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
            {isSelected && (
              <rect
                x={x + w - 8} y={y + h - 8} width={8} height={8}
                fill="#3b82f6" rx={2}
                style={{ cursor: 'se-resize', pointerEvents: 'all' }}
                onMouseDown={(e) => {
                  e.preventDefault(); e.stopPropagation()
                  setDrag({ annotId: annot.id, kind: 'resize', startX: e.clientX, startY: e.clientY, origRects: annot.rects.map((r2) => ({ ...r2 })) })
                }}
              />
            )}
          </>
        )
        break
      }
      case 'link': {
        const handleLinkClick = (e: React.MouseEvent) => {
          if (activeTool !== 'select') return
          e.stopPropagation()
          if (annot.uri) invoke('open_url', { url: annot.uri }).catch(() => {})
        }
        el = <>
          {annot.rects.map((r, i) => {
            const { x, y, w, h } = pdfRectToSvg(r, pageHeightPt, scale)
            return (
              <g key={i} style={{ cursor: activeTool === 'select' ? 'pointer' : undefined }} onClick={handleLinkClick}>
                <rect x={x} y={y} width={w} height={h} fill="#2563eb" fillOpacity={isSelected ? 0.15 : 0.08} stroke="#2563eb" strokeWidth={0.5} />
                <line x1={x} y1={y + h} x2={x + w} y2={y + h} stroke="#2563eb" strokeWidth={1} />
                {annot.uri && <title>{annot.uri}</title>}
              </g>
            )
          })}
        </>
        break
      }
      case 'line':
        el = <LineAnnotation annot={annot} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'arrow':
        el = <ArrowAnnotation annot={annot} pageHeightPt={pageHeightPt} scale={scale} />
        break
      case 'polygon': {
        const pts = annot.polygonPoints
        if (!pts || pts.length < 6) return null
        const pointsStr = []
        for (let i = 0; i < pts.length; i += 2) {
          const { x, y } = pdfToSvg(pts[i], pts[i + 1], pageHeightPt, scale)
          pointsStr.push(`${x},${y}`)
        }
        el = (
          <polygon
            points={pointsStr.join(' ')}
            fill="none"
            stroke={annot.color}
            strokeOpacity={annot.opacity}
            strokeWidth={annot.strokeWidth ?? 2}
            strokeLinejoin="round"
          />
        )
        break
      }
      default:
        return null
    }

    return (
      <g
        key={annot.id}
        data-annot-id={annot.id}
        style={{
          pointerEvents: 'all',
          cursor: isMovable ? (drag?.annotId === annot.id ? 'grabbing' : 'grab') : 'default'
        }}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
      >
        {el}
      </g>
    )
  }

  const ctxAnnot = contextMenu ? annotations.find((a) => a.id === contextMenu.annotId) : null

  return (
    <>
      <svg
        style={{
          position: 'absolute', top: 0, left: 0,
          width: svgW, height: svgH,
          // Never capture clicks on the SVG itself — drawing-tool mousedowns must
          // reach the underlying page, and selection-clearing on empty-area clicks
          // is handled by PdfViewer / the Esc key. Per-annotation <g> elements set
          // pointerEvents: 'all' on themselves so their own clicks still work.
          pointerEvents: 'none',
          overflow: 'visible', zIndex: 10
        }}
        viewBox={`0 0 ${svgW} ${svgH}`}
      >
        {annotations.map(renderAnnotation)}
      </svg>

      {urlEditAnnotId && (() => {
        const annot = annotations.find(a => a.id === urlEditAnnotId)
        return (
          <LinkUrlModal
            initialUrl={annot?.uri ?? ''}
            onApply={(url) => { updateAnnotation(tabId, urlEditAnnotId, { uri: url }); setUrlEditAnnotId(null) }}
            onClose={() => setUrlEditAnnotId(null)}
          />
        )
      })()}

      {contextMenu && ctxAnnot && (
        <AnnotationContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={[
            ...(ctxAnnot.type === 'note' || ctxAnnot.type === 'freetext'
              ? [{ label: 'Edit text…', action: () => onAnnotEdit?.(ctxAnnot, contextMenu.x, contextMenu.y) }]
              : []),
            ...(ctxAnnot.type === 'link'
              ? [{ label: 'Edit URL…', action: () => {
                  setContextMenu(null)
                  setUrlEditAnnotId(ctxAnnot.id)
                }}]
              : []),
            ...(ctxAnnot.type === 'image'
              ? [{ label: 'Replace image…', action: async () => {
                  const result = await open({ multiple: false, filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] })
                  if (!result) return
                  if (useDocumentStore.getState().activeTabId !== tabId) return
                  const path = Array.isArray(result) ? result[0] : result
                  const raw = await invoke<number[]>('read_file', { path })
                  if (useDocumentStore.getState().activeTabId !== tabId) return
                  const bytes = new Uint8Array(raw)
                  const lower = path.toLowerCase()
                  const mimeType = lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg' : 'image/png'
                  const b64 = btoa(String.fromCharCode(...bytes))
                  updateAnnotation(tabId, ctxAnnot.id, { imageData: b64, imageMimeType: mimeType })
                }}]
              : []),
            { label: 'Delete', danger: true, action: () => {
              deleteAnnotation(tabId, contextMenu.annotId)
              setSelectedAnnotId(null)
            }}
          ]}
        />
      )}
    </>
  )
}
