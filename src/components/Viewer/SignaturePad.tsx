import { useRef, useEffect, useState, useCallback } from 'react'

const PAD_W = 360
const PAD_H = 130
const STORAGE_KEY = 'openpdf_signatures'

interface SavedSig {
  id: string
  label: string
  imageData: string
  createdAt: number
}

interface Props {
  onApply: (strokes: number[][]) => void
  onApplyImage: (base64: string) => void
  onCancel: () => void
}

type Mode = 'draw' | 'type' | 'saved'

const CURSIVE_FONTS = [
  { label: 'Brush Script', css: "'Brush Script MT', 'Brush Script Std', cursive" },
  { label: 'Palatino', css: "'Palatino Linotype', Palatino, serif" },
  { label: 'Georgia', css: "Georgia, serif" },
]

function loadSigs(): SavedSig[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') }
  catch { return [] }
}

function persistSigs(sigs: SavedSig[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sigs.slice(0, 10)))
}

function strokesToBase64(strokes: number[][]): string {
  const canvas = document.createElement('canvas')
  canvas.width = PAD_W
  canvas.height = PAD_H
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = '#1d2d50'
  ctx.lineWidth = 2.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of strokes) {
    if (stroke.length < 4) continue
    ctx.beginPath()
    ctx.moveTo(stroke[0], stroke[1])
    for (let i = 2; i < stroke.length; i += 2) ctx.lineTo(stroke[i], stroke[i + 1])
    ctx.stroke()
  }
  return canvas.toDataURL('image/png').split(',')[1]
}

function renderTypedSignature(text: string, fontCss: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = PAD_W * 2
  canvas.height = PAD_H * 2
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.scale(2, 2)
  ctx.fillStyle = '#1d2d50'
  const fontSize = Math.min(56, Math.max(24, 320 / Math.max(text.length, 1)))
  ctx.font = `italic ${fontSize}px ${fontCss}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, PAD_W / 2, PAD_H / 2)
  return canvas.toDataURL('image/png').split(',')[1]
}

export function SignaturePad({ onApply, onApplyImage, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [mode, setMode] = useState<Mode>('draw')
  const [drawing, setDrawing] = useState(false)
  const [hasStrokes, setHasStrokes] = useState(false)
  const strokesRef = useRef<number[][]>([])
  const currentStrokeRef = useRef<number[]>([])
  const [typedText, setTypedText] = useState('')
  const [fontIdx, setFontIdx] = useState(0)
  const [savedSigs, setSavedSigs] = useState<SavedSig[]>(loadSigs)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, PAD_W, PAD_H)
    ctx.beginPath()
    ctx.strokeStyle = '#d1d5db'
    ctx.lineWidth = 1
    ctx.moveTo(16, PAD_H - 20)
    ctx.lineTo(PAD_W - 16, PAD_H - 20)
    ctx.stroke()
    ctx.strokeStyle = '#1d2d50'
    ctx.lineWidth = 2
  }, [mode])

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, PAD_W, PAD_H)
    ctx.beginPath()
    ctx.strokeStyle = '#d1d5db'
    ctx.lineWidth = 1
    ctx.moveTo(16, PAD_H - 20)
    ctx.lineTo(PAD_W - 16, PAD_H - 20)
    ctx.stroke()
    ctx.strokeStyle = '#1d2d50'
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const stroke of strokesRef.current) {
      if (stroke.length < 4) continue
      ctx.beginPath()
      ctx.moveTo(stroke[0], stroke[1])
      for (let i = 2; i < stroke.length; i += 2) ctx.lineTo(stroke[i], stroke[i + 1])
      ctx.stroke()
    }
  }, [])

  const getPos = (e: MouseEvent | TouchEvent): { x: number; y: number } | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if ('touches' in e) {
      if (e.touches.length === 0) return null
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top }
    }
    return { x: (e as MouseEvent).clientX - rect.left, y: (e as MouseEvent).clientY - rect.top }
  }

  const onMouseDown = (e: React.MouseEvent) => {
    const pos = getPos(e.nativeEvent)
    if (!pos) return
    setDrawing(true)
    currentStrokeRef.current = [pos.x, pos.y]
  }

  const onMouseMove = (e: React.MouseEvent) => {
    if (!drawing) return
    const pos = getPos(e.nativeEvent)
    if (!pos) return
    currentStrokeRef.current.push(pos.x, pos.y)
    redraw()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const cs = currentStrokeRef.current
    if (cs.length < 4) return
    ctx.beginPath()
    ctx.moveTo(cs[cs.length - 4], cs[cs.length - 3])
    ctx.lineTo(cs[cs.length - 2], cs[cs.length - 1])
    ctx.stroke()
  }

  const onMouseUp = () => {
    if (!drawing) return
    setDrawing(false)
    if (currentStrokeRef.current.length >= 4) {
      strokesRef.current = [...strokesRef.current, [...currentStrokeRef.current]]
      setHasStrokes(true)
    }
    currentStrokeRef.current = []
    redraw()
  }

  const handleClear = () => {
    strokesRef.current = []
    currentStrokeRef.current = []
    setHasStrokes(false)
    redraw()
  }

  const saveToLibrary = (imageData: string, label: string) => {
    const entry: SavedSig = { id: Date.now().toString(), label, imageData, createdAt: Date.now() }
    const updated = [entry, ...savedSigs].slice(0, 10)
    setSavedSigs(updated)
    persistSigs(updated)
  }

  const deleteSig = (id: string) => {
    const updated = savedSigs.filter(s => s.id !== id)
    setSavedSigs(updated)
    persistSigs(updated)
  }

  const handleApply = () => {
    if (mode === 'draw') {
      if (strokesRef.current.length === 0) return
      const imageData = strokesToBase64(strokesRef.current)
      saveToLibrary(imageData, `Drawn ${new Date().toLocaleDateString()}`)
      onApply(strokesRef.current)
    } else {
      if (!typedText.trim()) return
      const base64 = renderTypedSignature(typedText, CURSIVE_FONTS[fontIdx].css)
      saveToLibrary(base64, `${typedText} (${CURSIVE_FONTS[fontIdx].label})`)
      onApplyImage(base64)
    }
  }

  const canApply = mode === 'draw' ? hasStrokes : typedText.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 flex flex-col gap-3"
        style={{ width: PAD_W + 32 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            {(['draw', 'type', 'saved'] as Mode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`text-sm px-3 py-1 rounded-t border-b-2 capitalize ${mode === m ? 'border-blue-500 text-blue-600 font-medium' : 'border-transparent text-gray-500'}`}
              >
                {m === 'saved' ? `Saved (${savedSigs.length})` : m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>

        {mode === 'draw' ? (
          <>
            <canvas
              ref={canvasRef}
              width={PAD_W}
              height={PAD_H}
              className="border border-gray-200 dark:border-gray-600 rounded bg-white cursor-crosshair block"
              style={{ touchAction: 'none' }}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={onMouseUp}
            />
            <p className="text-xs text-gray-400 text-center">Draw your signature above using your mouse</p>
          </>
        ) : mode === 'type' ? (
          <div className="flex flex-col gap-2">
            <input
              autoFocus
              type="text"
              placeholder="Type your name…"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              className="text-sm px-3 py-2 border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700"
            />
            <div className="flex gap-1">
              {CURSIVE_FONTS.map((f, i) => (
                <button
                  key={f.label}
                  onClick={() => setFontIdx(i)}
                  className={`text-sm px-2 py-1 rounded border ${fontIdx === i ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/40' : 'border-gray-300 dark:border-gray-600'}`}
                  style={{ fontFamily: f.css, fontStyle: 'italic' }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {typedText && (
              <div
                className="border border-gray-200 dark:border-gray-600 rounded p-2 bg-white text-center"
                style={{ fontFamily: CURSIVE_FONTS[fontIdx].css, fontStyle: 'italic', fontSize: 36, color: '#1d2d50', height: 70, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {typedText}
              </div>
            )}
          </div>
        ) : (
          // Saved signatures tab
          <div style={{ minHeight: PAD_H }}>
            {savedSigs.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-10">No saved signatures yet. Draw or type one and click Apply.</p>
            ) : (
              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                {savedSigs.map((sig) => (
                  <div key={sig.id} className="flex items-center gap-2 group border border-gray-200 dark:border-gray-600 rounded hover:border-blue-400 cursor-pointer"
                    onClick={() => { onApplyImage(sig.imageData); onCancel() }}>
                    <img
                      src={`data:image/png;base64,${sig.imageData}`}
                      alt={sig.label}
                      className="h-12 object-contain flex-1 p-1"
                      style={{ maxWidth: PAD_W - 48 }}
                    />
                    <button
                      className="px-2 text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity text-lg"
                      onClick={(e) => { e.stopPropagation(); deleteSig(sig.id) }}
                      title="Delete"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mode !== 'saved' && (
          <div className="flex gap-2 justify-end">
            {mode === 'draw' && (
              <button
                onClick={handleClear}
                className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
                disabled={!hasStrokes}
              >
                Clear
              </button>
            )}
            <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
              Cancel
            </button>
            <button
              onClick={handleApply}
              disabled={!canApply}
              className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Apply
            </button>
          </div>
        )}
        {mode === 'saved' && (
          <div className="flex justify-end">
            <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
