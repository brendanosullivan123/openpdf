import { PDFDocument, PDFName, PDFArray, PDFNumber, PDFString, PDFObject, PDFTextField, PDFCheckBox, PDFDropdown } from 'pdf-lib'
import type { Annotation, AnnotRect } from '@shared/types'

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '')
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255
  }
}

function subtype(type: Annotation['type']): string {
  switch (type) {
    case 'highlight': return 'Highlight'
    case 'underline': return 'Underline'
    case 'strikethrough': return 'StrikeOut'
    case 'note': return 'Text'
    case 'freetext': return 'FreeText'
    case 'ink': return 'Ink'
    case 'rect': return 'Square'
    case 'line': return 'Line'
    case 'arrow': return 'Line'  // PDF 'Line' with LE arrow end
    case 'redact': return 'Square'
    case 'image': return ''  // handled separately via page.drawImage
  }
}

function pushAnnot(
  pdfDoc: PDFDocument,
  page: ReturnType<PDFDocument['getPages']>[0],
  entries: [string, PDFObject][]
) {
  const annotDict = pdfDoc.context.obj(Object.fromEntries(entries.map(([k, v]) => [k, v])))
  const annotRef = pdfDoc.context.register(annotDict)
  const annotsVal = page.node.get(PDFName.of('Annots'))
  if (annotsVal instanceof PDFArray) {
    annotsVal.push(annotRef)
  } else {
    page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annotRef]))
  }
}

function rectEntry(pdfDoc: PDFDocument, rect: AnnotRect): PDFObject {
  return pdfDoc.context.obj([rect.x, rect.y, rect.x + rect.w, rect.y + rect.h])
}

export async function saveAnnotations(
  originalData: Uint8Array,
  annotations: Annotation[],
  formValues: Record<string, string | boolean> = {}
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalData)

  // Apply form field values
  if (Object.keys(formValues).length > 0) {
    try {
      const form = pdfDoc.getForm()
      for (const field of form.getFields()) {
        const name = field.getName()
        if (!(name in formValues)) continue
        const value = formValues[name]
        try {
          if (field instanceof PDFTextField) field.setText(String(value))
          else if (field instanceof PDFCheckBox) value ? field.check() : field.uncheck()
          else if (field instanceof PDFDropdown) field.select(String(value))
        } catch { /* skip unrecognized field */ }
      }
    } catch { /* no form in this PDF */ }
  }

  const pages = pdfDoc.getPages()

  // Embed image annotations directly as page content
  for (const annot of annotations) {
    if (annot.type !== 'image' || !annot.imageData || !annot.rects[0]) continue
    const page = pages[annot.pageIndex]
    if (!page) continue
    const r = annot.rects[0]
    const imgBytes = Uint8Array.from(atob(annot.imageData), (c) => c.charCodeAt(0))
    try {
      const img = annot.imageMimeType === 'image/jpeg'
        ? await pdfDoc.embedJpg(imgBytes)
        : await pdfDoc.embedPng(imgBytes)
      page.drawImage(img, { x: r.x, y: r.y, width: r.w, height: r.h })
    } catch { /* skip images that fail to embed */ }
  }

  for (const annot of annotations) {
    if (annot.type === 'image') continue  // already handled above
    const page = pages[annot.pageIndex]
    if (!page) continue
    const { r, g, b } = hexToRgb(annot.color)
    const colorArray = pdfDoc.context.obj([r, g, b])
    const sw = annot.strokeWidth ?? 2

    switch (annot.type) {
      // ── Markup: highlight, underline, strikethrough ──────────────────────
      case 'highlight':
      case 'underline':
      case 'strikethrough': {
        for (const rect of annot.rects) {
          const x1 = rect.x, y1 = rect.y, x2 = rect.x + rect.w, y2 = rect.y + rect.h
          pushAnnot(pdfDoc, page, [
            ['Type', PDFName.of('Annot')],
            ['Subtype', PDFName.of(subtype(annot.type))],
            ['Rect', pdfDoc.context.obj([x1, y1, x2, y2])],
            ['C', colorArray],
            ['CA', PDFNumber.of(annot.opacity)],
            ['F', PDFNumber.of(4)],
            ['QuadPoints', pdfDoc.context.obj([x1, y2, x2, y2, x1, y1, x2, y1])]
          ])
        }
        break
      }

      // ── Note (sticky note icon) ──────────────────────────────────────────
      case 'note': {
        const rect = annot.rects[0]
        if (!rect) break
        const entries: [string, PDFObject][] = [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Text')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['C', colorArray],
          ['CA', PDFNumber.of(1)],
          ['F', PDFNumber.of(4)],
          ['Open', pdfDoc.context.obj(false)],
        ]
        if (annot.contents) entries.push(['Contents', PDFString.of(annot.contents)])
        pushAnnot(pdfDoc, page, entries)
        break
      }

      // ── FreeText ─────────────────────────────────────────────────────────
      case 'freetext': {
        const rect = annot.rects[0]
        if (!rect) break
        pushAnnot(pdfDoc, page, [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('FreeText')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['DA', PDFString.of('/Helv 11 Tf 0.2 0.2 0.2 rg')],
          ['Contents', PDFString.of(annot.contents ?? '')],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(1) })]
        ])
        break
      }

      // ── Ink ──────────────────────────────────────────────────────────────
      case 'ink': {
        const strokes = annot.inkStrokes ?? []
        if (strokes.length === 0) break
        // Bounding rect
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        const inkListItems: PDFObject[] = strokes.map((stroke) => {
          const pairs: number[] = []
          for (let i = 0; i < stroke.points.length; i += 2) {
            const px = stroke.points[i], py = stroke.points[i + 1]
            minX = Math.min(minX, px); maxX = Math.max(maxX, px)
            minY = Math.min(minY, py); maxY = Math.max(maxY, py)
            pairs.push(px, py)
          }
          return pdfDoc.context.obj(pairs)
        })
        const inkList = pdfDoc.context.obj(inkListItems)
        pushAnnot(pdfDoc, page, [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Ink')],
          ['Rect', pdfDoc.context.obj([minX - sw, minY - sw, maxX + sw, maxY + sw])],
          ['InkList', inkList],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(sw) })]
        ])
        break
      }

      // ── Rectangle ────────────────────────────────────────────────────────
      case 'rect':
      case 'redact': {
        const rect = annot.rects[0]
        if (!rect) break
        const isRedact = annot.type === 'redact'
        const fillColor = isRedact ? pdfDoc.context.obj([0, 0, 0]) : undefined
        const entries: [string, PDFObject][] = [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Square')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['C', colorArray],
          ['CA', PDFNumber.of(isRedact ? 1 : annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(isRedact ? 0 : sw) })]
        ]
        if (fillColor) entries.push(['IC', fillColor])
        pushAnnot(pdfDoc, page, entries)
        break
      }

      // ── Line / Arrow ─────────────────────────────────────────────────────
      case 'line':
      case 'arrow': {
        const ls = annot.lineStart
        const le = annot.lineEnd
        if (!ls || !le) break
        const bbox = annot.rects[0]
        const entries: [string, PDFObject][] = [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Line')],
          ['Rect', bbox ? rectEntry(pdfDoc, bbox) : pdfDoc.context.obj([ls.x, ls.y, le.x, le.y])],
          ['L', pdfDoc.context.obj([ls.x, ls.y, le.x, le.y])],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(sw) })]
        ]
        if (annot.type === 'arrow') {
          // LE = [start-end-style, end-end-style]; OpenArrow at the endpoint
          entries.push(['LE', pdfDoc.context.obj([PDFName.of('None'), PDFName.of('OpenArrow')])])
        }
        pushAnnot(pdfDoc, page, entries)
        break
      }
    }
  }

  return pdfDoc.save()
}
