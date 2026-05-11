import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useFormStore } from '../../stores/formStore'

interface WidgetAnnotation {
  annotationType: number
  fieldType: string
  fieldName: string
  fieldValue: string | string[]
  rect: number[]     // [x1, y1, x2, y2] in PDF pts (y=0 at bottom)
  readOnly: boolean
  hidden: boolean
  options?: { displayValue: string; exportValue: string }[]
  multiSelect?: boolean
  buttonValue?: string  // 'Off' or export value when checked
  checkBox?: boolean
  radioButton?: boolean
  combo?: boolean
}

const WIDGET_TYPE = 20

interface Props {
  tabId: string
  pageIndex: number
  pdfDoc: PDFDocumentProxy
  pageHeightPt: number
  scale: number
}

export function FormLayer({ tabId, pageIndex, pdfDoc, pageHeightPt, scale }: Props) {
  const [widgets, setWidgets] = useState<WidgetAnnotation[]>([])
  const { setValue, getValues } = useFormStore()
  const values = getValues(tabId)

  useEffect(() => {
    let cancelled = false
    pdfDoc.getPage(pageIndex + 1).then((page) => {
      page.getAnnotations().then((annots) => {
        if (cancelled) return
        const ws = (annots as WidgetAnnotation[]).filter(
          (a) => a.annotationType === WIDGET_TYPE && !a.hidden && !a.readOnly && a.fieldName
        )
        setWidgets(ws)
        page.cleanup()
      })
    })
    return () => { cancelled = true }
  }, [pdfDoc, pageIndex, tabId])

  if (widgets.length === 0) return null

  return (
    <>
      {widgets.map((w, i) => {
        const [x1, y1, x2, y2] = w.rect
        const cssX = x1 * scale
        const cssY = (pageHeightPt - y2) * scale
        const cssW = (x2 - x1) * scale
        const cssH = (y2 - y1) * scale
        const fontSize = Math.min(cssH * 0.65, 14)
        const storedValue = values[w.fieldName]

        const style: React.CSSProperties = {
          position: 'absolute',
          left: cssX,
          top: cssY,
          width: cssW,
          height: cssH,
          fontSize,
          background: 'rgba(219, 234, 254, 0.45)',
          border: '1px solid rgba(59, 130, 246, 0.4)',
          borderRadius: 2,
          padding: '0 2px',
          boxSizing: 'border-box',
          zIndex: 10,
          outline: 'none',
        }

        if (w.fieldType === 'Tx') {
          const current = storedValue !== undefined ? String(storedValue) : (typeof w.fieldValue === 'string' ? w.fieldValue : '')
          return (
            <input
              key={i}
              type="text"
              style={style}
              value={current}
              onChange={(e) => setValue(tabId, w.fieldName, e.target.value)}
              onFocus={(e) => (e.target.style.background = 'rgba(219,234,254,0.8)')}
              onBlur={(e) => (e.target.style.background = 'rgba(219,234,254,0.45)')}
            />
          )
        }

        if (w.fieldType === 'Btn' && !w.radioButton) {
          const isChecked = storedValue !== undefined
            ? storedValue === true || storedValue === 'On'
            : (typeof w.fieldValue === 'string' && w.fieldValue !== 'Off' && w.fieldValue !== '')
          return (
            <div
              key={i}
              style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', userSelect: 'none' }}
              onClick={() => setValue(tabId, w.fieldName, !isChecked)}
            >
              {isChecked && <span style={{ fontSize: cssH * 0.7, lineHeight: 1, color: '#1d4ed8' }}>✓</span>}
            </div>
          )
        }

        if (w.fieldType === 'Ch') {
          const current = storedValue !== undefined
            ? String(storedValue)
            : (Array.isArray(w.fieldValue) ? w.fieldValue[0] : w.fieldValue) ?? ''
          return (
            <select
              key={i}
              style={{ ...style, cursor: 'pointer' }}
              value={current}
              onChange={(e) => setValue(tabId, w.fieldName, e.target.value)}
            >
              <option value="" />
              {(w.options ?? []).map((opt, oi) => (
                <option key={oi} value={opt.exportValue}>{opt.displayValue}</option>
              ))}
            </select>
          )
        }

        return null
      })}
    </>
  )
}
