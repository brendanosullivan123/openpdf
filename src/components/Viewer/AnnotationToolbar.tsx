import { useAnnotationStore } from '../../stores/annotationStore'
import type { ToolType } from '@shared/types'

const COLORS = ['#ffff00', '#90ee90', '#ff9900', '#ff6b6b', '#74b9ff', '#a29bfe', '#000000']

const TOOLS: { id: ToolType; emoji: string; title: string }[] = [
  { id: 'select',        emoji: '↖',  title: 'Select / Move (Esc)' },
  { id: 'highlight',     emoji: '🖌',  title: 'Highlight text (H)' },
  { id: 'underline',     emoji: 'U͟',  title: 'Underline text (U)' },
  { id: 'strikethrough', emoji: 'S̶',  title: 'Strikethrough (S)' },
  { id: 'note',          emoji: '📌',  title: 'Sticky note (N)' },
  { id: 'freetext',      emoji: 'T',  title: 'Text box (T)' },
  { id: 'ink',           emoji: '✏️', title: 'Freehand draw (D)' },
  { id: 'rect',          emoji: '▭',  title: 'Rectangle (R)' },
  { id: 'line',          emoji: '╱',  title: 'Line (L)' },
  { id: 'arrow',         emoji: '→',  title: 'Arrow (A)' },
  { id: 'signature',     emoji: '✍️', title: 'Signature (G)' },
  { id: 'redact',        emoji: '▬',  title: 'Redact (X)' },
  { id: 'image',         emoji: '🖼',  title: 'Insert Image (I)' },
]

const STROKE_WIDTHS = [1, 2, 3, 5]

export function AnnotationToolbar() {
  const { activeTool, activeColor, activeOpacity, setActiveTool, setActiveColor, setActiveOpacity } = useAnnotationStore()
  const inkActive = activeTool === 'ink' || activeTool === 'rect' || activeTool === 'line' || activeTool === 'arrow'

  return (
    <div className="flex flex-wrap items-center gap-1 px-2 py-1 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 shrink-0">
      <span className="text-xs text-amber-700 dark:text-amber-400 font-medium mr-1 shrink-0">Annotate:</span>

      {/* Tool buttons */}
      <div className="flex items-center gap-0.5 shrink-0">
        {TOOLS.map((t) => (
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
        ))}
      </div>

      <div className="w-px h-5 bg-amber-200 dark:bg-amber-700 mx-1 shrink-0" />

      {/* Color swatches */}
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
      </div>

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
    </div>
  )
}
