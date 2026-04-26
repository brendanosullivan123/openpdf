import { useRef, useEffect, useState, useCallback } from 'react'

const PAD_W = 360
const PAD_H = 130

interface Props {
  onApply: (strokes: number[][]) => void  // each stroke is flat [x,y,x,y,...] in canvas px
  onCancel: () => void
}

export function SignaturePad({ onApply, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [hasStrokes, setHasStrokes] = useState(false)
  const strokesRef = useRef<number[][]>([])
  const currentStrokeRef = useRef<number[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, PAD_W, PAD_H)
    ctx.strokeStyle = '#1d2d50'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // Draw baseline
    ctx.beginPath()
    ctx.strokeStyle = '#d1d5db'
    ctx.lineWidth = 1
    ctx.moveTo(16, PAD_H - 20)
    ctx.lineTo(PAD_W - 16, PAD_H - 20)
    ctx.stroke()
    ctx.strokeStyle = '#1d2d50'
    ctx.lineWidth = 2
  }, [])

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, PAD_W, PAD_H)
    // Baseline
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

  const handleApply = () => {
    if (strokesRef.current.length === 0) return
    onApply(strokesRef.current)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onCancel}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 flex flex-col gap-3"
        style={{ width: PAD_W + 32 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200">Draw your signature</h3>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>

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

        <div className="flex gap-2 justify-end">
          <button
            onClick={handleClear}
            className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
            disabled={!hasStrokes}
          >
            Clear
          </button>
          <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button
            onClick={handleApply}
            disabled={!hasStrokes}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}
