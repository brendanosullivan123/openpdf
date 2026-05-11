import { useState, useRef, useEffect } from 'react'
import { useAnnotationStore } from '../../stores/annotationStore'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import type { ToolType } from '@shared/types'

const COLORS = ['#ffff00', '#90ee90', '#ff9900', '#ff6b6b', '#74b9ff', '#a29bfe', '#000000']

const STAMP_PRESETS = [
  { label: 'APPROVED',     color: '#22a300' },
  { label: 'DRAFT',        color: '#888888' },
  { label: 'CONFIDENTIAL', color: '#cc0000' },
  { label: 'REVIEWED',     color: '#0055cc' },
  { label: 'VOID',         color: '#cc0000' },
  { label: 'REJECTED',     color: '#cc0000' },
]

function generateStampPng(text: string, color: string, small = false): string {
  const W = small ? 160 : 280
  const H = small ? 48 : 80
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, W, H)
  ctx.strokeStyle = color
  ctx.lineWidth = small ? 2 : 4
  ctx.strokeRect(4, 4, W - 8, H - 8)
  ctx.fillStyle = color
  ctx.globalAlpha = 0.85
  const fs = small ? Math.min(20, Math.max(11, 120 / Math.max(text.length, 1))) : (text.length > 9 ? 26 : 32)
  ctx.font = `bold ${fs}px Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, W / 2, H / 2)
  return canvas.toDataURL('image/png').split(',')[1]
}

const TOOLS: { id: ToolType; emoji: string; title: string }[] = [
  { id: 'select',        emoji: '↖',  title: 'Select / Move (Esc)' },
  { id: 'highlight',     emoji: '🖌',  title: 'Highlight text (H)' },
  { id: 'underline',     emoji: 'U͟',  title: 'Underline text (U)' },
  { id: 'strikethrough', emoji: 'S̶',  title: 'Strikethrough (S)' },
  { id: 'note',          emoji: '📌',  title: 'Sticky note (N)' },
  { id: 'freetext',      emoji: 'T',  title: 'Text box (T)' },
  { id: 'ink',           emoji: '✏️', title: 'Freehand draw (D)' },
  { id: 'rect',          emoji: '▭',  title: 'Rectangle (R)' },
  { id: 'ellipse',       emoji: '◯',  title: 'Ellipse (E)' },
  { id: 'polygon',       emoji: '⬠',  title: 'Polygon (O)' },
  { id: 'line',          emoji: '╱',  title: 'Line (L)' },
  { id: 'arrow',         emoji: '→',  title: 'Arrow (A)' },
  { id: 'signature',     emoji: '✍️', title: 'Signature (G)' },
  { id: 'redact',        emoji: '▬',  title: 'Redact (X)' },
  { id: 'image',         emoji: '🖼',  title: 'Insert Image (I)' },
  { id: 'stamp',         emoji: '🏷',  title: 'Stamp (B)' },
  { id: 'link',          emoji: '🔗',  title: 'Link area (K)' },
]

const STROKE_WIDTHS = [1, 2, 3, 5]

export function AnnotationToolbar() {
  const { activeTool, activeColor, activeOpacity, activeStrokeWidth, activeFontSize, setActiveTool, setActiveColor, setActiveOpacity, setActiveStrokeWidth, setActiveFontSize, setStamp, getAnnotations, updateAnnotation } = useAnnotationStore()
  const { activeTabId } = useDocumentStore()
  const { selectedAnnotId } = useUIStore()
  const inkActive = activeTool === 'ink' || activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'polygon' || activeTool === 'line' || activeTool === 'arrow'
  const [initialsValue, setInitialsValue] = useState('')
  const [customStampValue, setCustomStampValue] = useState('')

  // The currently selected annotation (if any) for live editing
  const selectedAnnot = selectedAnnotId && activeTabId
    ? getAnnotations(activeTabId).find(a => a.id === selectedAnnotId) ?? null
    : null
  const [stampOpen, setStampOpen] = useState(false)
  const stampRef = useRef<HTMLDivElement>(null)
  const prevTool = useRef<string>('')

  useEffect(() => {
    if (!stampOpen) return
    const close = (e: MouseEvent) => { if (stampRef.current && !stampRef.current.contains(e.target as Node)) setStampOpen(false) }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [stampOpen])

  // Auto-open stamp picker when stamp tool is activated without a stamp loaded
  useEffect(() => {
    const { stampImageData } = useAnnotationStore.getState()
    if (activeTool === 'stamp' && prevTool.current !== 'stamp' && !stampImageData) {
      setStampOpen(true)
    }
    prevTool.current = activeTool
  }, [activeTool])

  const pickStamp = (label: string, color: string, small = false) => {
    const data = generateStampPng(label, color, small)
    setStamp(label, data)
    setActiveTool('stamp')
    setStampOpen(false)
  }

  return (
    <div className="flex flex-wrap items-center gap-1 px-2 py-1 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 shrink-0">
      <span className="text-xs text-amber-700 dark:text-amber-400 font-medium mr-1 shrink-0">Annotate:</span>

      {/* Tool buttons */}
      <div className="flex items-center gap-0.5 shrink-0 relative">
        {TOOLS.map((t) => (
          t.id === 'stamp' ? (
            <div key="stamp" ref={stampRef} className="relative">
              <button
                onClick={() => setStampOpen((v) => !v)}
                title={t.title}
                className={`toolbar-btn text-sm font-medium min-w-[26px] h-[26px] px-1 ${
                  activeTool === 'stamp' ? 'bg-blue-200 dark:bg-blue-700 ring-1 ring-blue-400 rounded' : ''
                }`}
              >
                {t.emoji}
              </button>
              {stampOpen && (
                <div className="absolute top-full left-0 mt-1 z-50 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded shadow-lg py-1 min-w-[200px]" onClick={(e) => e.stopPropagation()}>
                  <div className="px-3 py-0.5 text-[10px] text-gray-400 uppercase tracking-wide">Standard</div>
                  {STAMP_PRESETS.map((s) => (
                    <button
                      key={s.label}
                      onClick={() => pickStamp(s.label, s.color)}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-700 font-bold"
                      style={{ color: s.color }}
                    >
                      {s.label}
                    </button>
                  ))}
                  <div className="border-t border-gray-200 dark:border-gray-700 mt-1 pt-1 px-3 pb-0.5 text-[10px] text-gray-400 uppercase tracking-wide">Date</div>
                  <button
                    onClick={() => pickStamp(new Date().toLocaleDateString(), '#0055cc', true)}
                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-700 text-blue-700 dark:text-blue-300"
                  >
                    {new Date().toLocaleDateString()} (today)
                  </button>
                  <div className="border-t border-gray-200 dark:border-gray-700 mt-1 pt-1 px-3 pb-0.5 text-[10px] text-gray-400 uppercase tracking-wide">Initials</div>
                  <div className="px-2 py-1 flex gap-1">
                    <input
                      type="text"
                      placeholder="e.g. AB"
                      maxLength={4}
                      value={initialsValue}
                      onChange={(e) => setInitialsValue(e.target.value.toUpperCase())}
                      className="flex-1 text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
                    />
                    <button
                      onClick={() => { if (initialsValue) { pickStamp(initialsValue, '#555555', true); setInitialsValue('') } }}
                      disabled={!initialsValue}
                      className="px-2 py-1 text-xs rounded bg-blue-600 text-white disabled:opacity-40"
                    >Use</button>
                  </div>
                  <div className="border-t border-gray-200 dark:border-gray-700 mt-1 pt-1 px-3 pb-0.5 text-[10px] text-gray-400 uppercase tracking-wide">Custom</div>
                  <div className="px-2 py-1 flex gap-1">
                    <input
                      type="text"
                      placeholder="Custom text…"
                      maxLength={20}
                      value={customStampValue}
                      onChange={(e) => setCustomStampValue(e.target.value)}
                      className="flex-1 text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
                    />
                    <button
                      onClick={() => { if (customStampValue) { pickStamp(customStampValue, '#333333'); setCustomStampValue('') } }}
                      disabled={!customStampValue}
                      className="px-2 py-1 text-xs rounded bg-blue-600 text-white disabled:opacity-40"
                    >Use</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              key={t.id}
              onClick={() => setActiveTool(t.id)}
              title={t.title}
              className={`toolbar-btn text-sm font-medium min-w-[26px] h-[26px] px-1 ${
                activeTool === t.id
                  ? 'bg-blue-200 dark:bg-blue-700 ring-1 ring-blue-400 rounded'
                  : ''
              }`}
            >
              {t.emoji}
            </button>
          )
        ))}
      </div>

      <div className="w-px h-5 bg-amber-200 dark:bg-amber-700 mx-1 shrink-0" />

      {/* Color swatches + custom color picker */}
      <div className="flex items-center gap-0.5 shrink-0">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setActiveColor(c)}
            title={c}
            style={{ backgroundColor: c }}
            className={`w-5 h-5 rounded-full border-2 shrink-0 ${
              activeColor === c ? 'border-gray-600 dark:border-gray-300 scale-110' : 'border-transparent'
            }`}
          />
        ))}
        <input
          type="color"
          value={activeColor}
          onChange={(e) => setActiveColor(e.target.value)}
          className="w-5 h-5 rounded-full cursor-pointer border border-gray-300 shrink-0"
          title="Custom color"
        />
      </div>

      {/* Stroke width — shown when a stroke-based tool is active */}
      {inkActive && (
        <>
          <div className="w-px h-5 bg-amber-200 dark:bg-amber-700 mx-1 shrink-0" />
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-xs text-amber-600 dark:text-amber-400 mr-0.5">Width:</span>
            {STROKE_WIDTHS.map((w) => (
              <button
                key={w}
                onClick={() => setActiveStrokeWidth(w)}
                title={`${w}px`}
                className={`w-6 h-6 flex items-center justify-center rounded text-xs font-bold ${activeStrokeWidth === w ? 'bg-blue-200 dark:bg-blue-700 ring-1 ring-blue-400' : 'hover:bg-gray-200 dark:hover:bg-gray-700'}`}
              >
                <span style={{ display: 'block', width: Math.min(20, w * 3 + 6), height: w, backgroundColor: 'currentColor', borderRadius: 1 }} />
              </button>
            ))}
          </div>
        </>
      )}

      {/* Opacity slider */}
      <div className="flex items-center gap-1 ml-1 shrink-0">
        <span className="text-xs text-amber-600 dark:text-amber-400">Opacity:</span>
        <input
          type="range" min={10} max={100} step={10}
          value={Math.round(activeOpacity * 100)}
          onChange={(e) => setActiveOpacity(parseInt(e.target.value) / 100)}
          className="w-16 h-1 accent-blue-500"
          title={`${Math.round(activeOpacity * 100)}%`}
        />
        <span className="text-xs text-gray-500 w-7">{Math.round(activeOpacity * 100)}%</span>
      </div>

      {/* Font size — shown when freetext tool is active */}
      {activeTool === 'freetext' && (
        <>
          <div className="w-px h-5 bg-amber-200 dark:bg-amber-700 mx-1 shrink-0" />
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs text-amber-600 dark:text-amber-400">Size:</span>
            <select
              value={activeFontSize}
              onChange={(e) => setActiveFontSize(parseInt(e.target.value))}
              className="text-xs px-1 py-0.5 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
            >
              {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36].map(s => (
                <option key={s} value={s}>{s}pt</option>
              ))}
            </select>
          </div>
        </>
      )}

      {/* Selected annotation editor */}
      {selectedAnnot && activeTabId && (
        <>
          <div className="w-px h-5 bg-amber-200 dark:bg-amber-700 mx-1 shrink-0" />
          <span className="text-xs text-blue-600 dark:text-blue-400 font-medium shrink-0">Selected:</span>
          <div className="flex items-center gap-0.5 shrink-0">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => updateAnnotation(activeTabId, selectedAnnot.id, { color: c })}
                title={c}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border-2 shrink-0 ${
                  selectedAnnot.color === c ? 'border-gray-600 dark:border-gray-300 scale-110' : 'border-transparent'
                }`}
              />
            ))}
            {/* Custom color picker */}
            <input
              type="color"
              value={selectedAnnot.color}
              onChange={(e) => updateAnnotation(activeTabId, selectedAnnot.id, { color: e.target.value })}
              className="w-5 h-5 rounded cursor-pointer border border-gray-300"
              title="Custom color"
            />
          </div>
          <div className="flex items-center gap-1 ml-1 shrink-0">
            <input
              type="range" min={10} max={100} step={10}
              value={Math.round(selectedAnnot.opacity * 100)}
              onChange={(e) => updateAnnotation(activeTabId, selectedAnnot.id, { opacity: parseInt(e.target.value) / 100 })}
              className="w-16 h-1 accent-blue-500"
              title={`Opacity: ${Math.round(selectedAnnot.opacity * 100)}%`}
            />
            <span className="text-xs text-gray-500 w-7">{Math.round(selectedAnnot.opacity * 100)}%</span>
          </div>
          {selectedAnnot.type === 'freetext' && (
            <select
              value={selectedAnnot.fontSize ?? 11}
              onChange={(e) => updateAnnotation(activeTabId, selectedAnnot.id, { fontSize: parseInt(e.target.value) })}
              className="text-xs px-1 py-0.5 border border-blue-300 dark:border-blue-600 rounded bg-white dark:bg-gray-700 ml-1 shrink-0"
              title="Font size"
            >
              {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36].map(s => (
                <option key={s} value={s}>{s}pt</option>
              ))}
            </select>
          )}
        </>
      )}
    </div>
  )
}
