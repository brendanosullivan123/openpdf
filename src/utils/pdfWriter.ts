import { PDFDocument, PDFArray, PDFName, PDFNumber, PDFString, PDFObject, PDFTextField, PDFCheckBox, PDFDropdown, StandardFonts, rgb } from 'pdf-lib'
import type { Annotation, AnnotRect } from '@shared/types'

// Structurally redact: wrap existing page content in an even-odd clip path that
// excludes the redaction rectangles, then fill those rects with black.
// This makes the underlying text invisible during rendering and to PDF readers
// that honour clip paths. The original byte stream is not physically removed,
// but the clip path prevents the text from being surfaced.
async function applyRedactions(bytes: Uint8Array, annotations: Annotation[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const pages = pdfDoc.getPages()

  // Group redact rects by page
  const byPage = new Map<number, AnnotRect[]>()
  for (const annot of annotations) {
    if (annot.type !== 'redact' || !annot.rects[0]) continue
    const arr = byPage.get(annot.pageIndex) ?? []
    arr.push(annot.rects[0])
    byPage.set(annot.pageIndex, arr)
  }

  for (const [pageIndex, rects] of byPage) {
    const page = pages[pageIndex]
    if (!page) continue
    const { width, height } = page.getSize()
    const enc = new TextEncoder()

    // Prefix stream: q + page rect + redact rects + W* (even-odd clip) + n
    const clipLines = ['q', `0 0 ${width.toFixed(2)} ${height.toFixed(2)} re`,
      ...rects.map(r => `${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.w.toFixed(2)} ${r.h.toFixed(2)} re`),
      'W*', 'n']
    const clipBytes = enc.encode(clipLines.join('\n') + '\n')

    // Suffix stream: Q (restore graphics state) + black fill over each redact rect
    const blackLines = ['Q', '0 0 0 rg',
      ...rects.map(r => `${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.w.toFixed(2)} ${r.h.toFixed(2)} re f`)]
    const blackBytes = enc.encode(blackLines.join('\n') + '\n')

    const clipRef = pdfDoc.context.register(
      pdfDoc.context.stream(clipBytes, { Length: clipBytes.byteLength })
    )
    const blackRef = pdfDoc.context.register(
      pdfDoc.context.stream(blackBytes, { Length: blackBytes.byteLength })
    )

    // Get existing content refs (may be a single ref or an array of refs)
    const contentsVal = page.node.get(PDFName.of('Contents'))
    const existingRefs: PDFObject[] = []
    if (contentsVal instanceof PDFArray) {
      for (let i = 0; i < contentsVal.size(); i++) {
        const item = contentsVal.get(i)
        if (item) existingRefs.push(item)
      }
    } else if (contentsVal) {
      existingRefs.push(contentsVal)
    }

    page.node.set(PDFName.of('Contents'), pdfDoc.context.obj([clipRef, ...existingRefs, blackRef]))
  }

  return pdfDoc.save()
}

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
    case 'ellipse': return 'Circle'
    case 'line': return 'Line'
    case 'arrow': return 'Line'  // PDF 'Line' with LE arrow end
    case 'redact': return 'Square'
    case 'image': return ''  // handled separately via page.drawImage
    case 'link': return 'Link'
    case 'polygon': return 'Polygon'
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
  const pdfDoc = await PDFDocument.load(originalData, { ignoreEncryption: true })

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
      // ── Link (URI action) ─────────────────────────────────────────────────
      case 'link': {
        if (!annot.uri) break
        for (const rect of annot.rects) {
          pushAnnot(pdfDoc, page, [
            ['Type', PDFName.of('Annot')],
            ['Subtype', PDFName.of('Link')],
            ['Rect', rectEntry(pdfDoc, rect)],
            ['F', PDFNumber.of(4)],
            ['A', pdfDoc.context.obj({ Type: PDFName.of('Action'), S: PDFName.of('URI'), URI: PDFString.of(annot.uri) })]
          ])
        }
        break
      }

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
        const fs = annot.fontSize ?? 11
        const da = `/Helv ${fs} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`
        pushAnnot(pdfDoc, page, [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('FreeText')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['DA', PDFString.of(da)],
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

      // ── Rectangle / Ellipse ──────────────────────────────────────────────
      case 'ellipse': {
        const rect = annot.rects[0]
        if (!rect) break
        pushAnnot(pdfDoc, page, [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Circle')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(sw) })]
        ])
        break
      }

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

      // ── Polygon ──────────────────────────────────────────────────────────
      case 'polygon': {
        const pts = annot.polygonPoints
        const rect = annot.rects[0]
        if (!pts || pts.length < 6 || !rect) break
        pushAnnot(pdfDoc, page, [
          ['Type', PDFName.of('Annot')],
          ['Subtype', PDFName.of('Polygon')],
          ['Rect', rectEntry(pdfDoc, rect)],
          ['Vertices', pdfDoc.context.obj(pts)],
          ['C', colorArray],
          ['CA', PDFNumber.of(annot.opacity)],
          ['F', PDFNumber.of(4)],
          ['BS', pdfDoc.context.obj({ Type: PDFName.of('Border'), S: PDFName.of('S'), W: PDFNumber.of(sw) })]
        ])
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

// Flatten: bake annotations and form fields into page content so they become non-editable.
// Redact annotations are applied structurally (even-odd clip + black fill) before flattening.
export async function flattenAndSave(
  originalData: Uint8Array,
  annotations: Annotation[],
  formValues: Record<string, string | boolean> = {}
): Promise<Uint8Array> {
  // Apply structural redactions first (modifies content streams, not just draws on top)
  const hasRedactions = annotations.some(a => a.type === 'redact')
  const baseData = hasRedactions ? await applyRedactions(originalData, annotations) : originalData
  const pdfDoc = await PDFDocument.load(baseData, { ignoreEncryption: true })

  // Apply and flatten AcroForm fields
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
        } catch { /* skip */ }
      }
      form.flatten()
    } catch { /* no form */ }
  }

  const pages = pdfDoc.getPages()
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica)

  // Embed image annotations first (same as saveAnnotations)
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
    } catch { /* skip */ }
  }

  // Draw all other annotations as page content
  for (const annot of annotations) {
    if (annot.type === 'image') continue
    if (annot.type === 'redact') continue  // handled structurally by applyRedactions above
    const page = pages[annot.pageIndex]
    if (!page) continue
    const { r, g, b } = hexToRgb(annot.color)
    const color = rgb(r, g, b)
    const sw = annot.strokeWidth ?? 2

    switch (annot.type) {
      case 'highlight': {
        for (const rect of annot.rects) {
          page.drawRectangle({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, color, opacity: annot.opacity })
        }
        break
      }
      case 'underline': {
        for (const rect of annot.rects) {
          page.drawLine({ start: { x: rect.x, y: rect.y }, end: { x: rect.x + rect.w, y: rect.y }, thickness: 1.5, color, opacity: annot.opacity })
        }
        break
      }
      case 'strikethrough': {
        for (const rect of annot.rects) {
          const midY = rect.y + rect.h / 2
          page.drawLine({ start: { x: rect.x, y: midY }, end: { x: rect.x + rect.w, y: midY }, thickness: 1.5, color, opacity: annot.opacity })
        }
        break
      }
      case 'freetext': {
        const rect = annot.rects[0]
        if (!rect) break
        page.drawRectangle({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, color: rgb(0.949, 0.835, 0.753), opacity: annot.opacity, borderColor: rgb(0.784, 0.584, 0.416), borderWidth: 1.5 })
        if (annot.contents) {
          const fs = annot.fontSize ?? 11
          page.drawText(annot.contents, { x: rect.x + 4, y: rect.y + rect.h - fs - 4, size: fs, font: helvetica, color: rgb(0.2, 0.2, 0.2), maxWidth: rect.w - 8, lineHeight: fs * 1.3 })
        }
        break
      }
      case 'note': {
        const rect = annot.rects[0]
        if (!rect) break
        page.drawRectangle({ x: rect.x, y: rect.y, width: 22, height: 22, color, borderColor: rgb(0, 0, 0), borderWidth: 1, opacity: 0.9 })
        if (annot.contents) {
          page.drawText(annot.contents.slice(0, 20), { x: rect.x + 2, y: rect.y + 6, size: 7, font: helvetica, color: rgb(0.1, 0.1, 0.1), maxWidth: 18 })
        }
        break
      }
      case 'rect': {
        const rect = annot.rects[0]
        if (!rect) break
        page.drawRectangle({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, borderColor: color, borderWidth: sw, opacity: annot.opacity })
        break
      }
      case 'ellipse': {
        const rect = annot.rects[0]
        if (!rect) break
        page.drawEllipse({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, xScale: rect.w / 2, yScale: rect.h / 2, borderColor: color, borderWidth: sw, opacity: annot.opacity })
        break
      }
      case 'line': {
        const ls = annot.lineStart, le = annot.lineEnd
        if (!ls || !le) break
        page.drawLine({ start: { x: ls.x, y: ls.y }, end: { x: le.x, y: le.y }, thickness: sw, color, opacity: annot.opacity })
        break
      }
      case 'arrow': {
        const ls = annot.lineStart, le = annot.lineEnd
        if (!ls || !le) break
        page.drawLine({ start: { x: ls.x, y: ls.y }, end: { x: le.x, y: le.y }, thickness: sw, color, opacity: annot.opacity })
        const angle = Math.atan2(le.y - ls.y, le.x - ls.x)
        const len = 10, spread = 0.4
        page.drawLine({ start: le, end: { x: le.x - len * Math.cos(angle - spread), y: le.y - len * Math.sin(angle - spread) }, thickness: sw, color, opacity: annot.opacity })
        page.drawLine({ start: le, end: { x: le.x - len * Math.cos(angle + spread), y: le.y - len * Math.sin(angle + spread) }, thickness: sw, color, opacity: annot.opacity })
        break
      }
      case 'ink': {
        const strokes = annot.inkStrokes ?? []
        for (const stroke of strokes) {
          const pts = stroke.points
          for (let i = 0; i < pts.length - 2; i += 2) {
            page.drawLine({ start: { x: pts[i], y: pts[i + 1] }, end: { x: pts[i + 2], y: pts[i + 3] }, thickness: sw, color, opacity: annot.opacity })
          }
        }
        break
      }
      case 'polygon': {
        const pts = annot.polygonPoints
        if (!pts || pts.length < 6) break
        const n = pts.length / 2
        for (let i = 0; i < n; i++) {
          const x1 = pts[i * 2], y1 = pts[i * 2 + 1]
          const j = (i + 1) % n
          const x2 = pts[j * 2], y2 = pts[j * 2 + 1]
          page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: sw, color, opacity: annot.opacity })
        }
        break
      }
    }
  }

  return pdfDoc.save()
}
