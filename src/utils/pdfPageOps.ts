import { PDFDocument, degrees, StandardFonts, rgb, PDFName, PDFNumber, PDFString, PDFRef, PDFDict, PDFTextField, PDFCheckBox, PDFArray } from 'pdf-lib'

const PAGE_SIZES: Record<string, [number, number]> = {
  Letter: [612, 792],
  A4: [595.28, 841.89],
  Legal: [612, 1008],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
  Tabloid: [792, 1224],
}

export const PAGE_SIZE_NAMES = Object.keys(PAGE_SIZES)

export async function resizePages(bytes: Uint8Array, sizeName: string, keepAspect: boolean): Promise<Uint8Array> {
  const [targetW, targetH] = PAGE_SIZES[sizeName] ?? PAGE_SIZES['Letter']
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize()
    const isLandscape = width > height
    const tw = isLandscape ? targetH : targetW
    const th = isLandscape ? targetW : targetH
    if (keepAspect) {
      const scale = Math.min(tw / width, th / height)
      const scaledW = width * scale
      const scaledH = height * scale
      const offX = (tw - scaledW) / 2
      const offY = (th - scaledH) / 2
      page.setMediaBox(0, 0, tw, th)
      page.translateContent(offX, offY)
      page.scaleContent(scale, scale)
    } else {
      page.setMediaBox(0, 0, tw, th)
    }
  }
  return doc.save()
}

export async function cropPage(
  bytes: Uint8Array,
  pageIndex: number,
  left: number, bottom: number, right: number, top: number
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const page = doc.getPage(pageIndex)
  const { width, height } = page.getSize()
  const x = left
  const y = bottom
  const w = width - left - right
  const h = height - bottom - top
  if (w <= 0 || h <= 0) return bytes
  page.setCropBox(x, y, w, h)
  return doc.save()
}

export async function deletePage(bytes: Uint8Array, pageIndex: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  doc.removePage(pageIndex)
  return doc.save()
}

export async function rotatePage(bytes: Uint8Array, pageIndex: number, delta: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const page = doc.getPage(pageIndex)
  const current = page.getRotation().angle
  page.setRotation(degrees((current + delta + 360) % 360))
  return doc.save()
}

export async function reorderPages(bytes: Uint8Array, newOrder: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const destDoc = await PDFDocument.create()
  const pages = await destDoc.copyPages(srcDoc, newOrder)
  pages.forEach((p: ReturnType<typeof srcDoc.getPage>) => destDoc.addPage(p))
  return destDoc.save()
}

export async function insertBlankPage(bytes: Uint8Array, afterPageIndex: number, widthPt: number, heightPt: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  doc.insertPage(afterPageIndex + 1, [widthPt, heightPt])
  return doc.save()
}

// Split a PDF into a new PDF containing only the specified page indices (0-based)
export async function extractPages(bytes: Uint8Array, pageIndices: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const destDoc = await PDFDocument.create()
  const pages = await destDoc.copyPages(srcDoc, pageIndices)
  pages.forEach((p: ReturnType<typeof srcDoc.getPage>) => destDoc.addPage(p))
  return destDoc.save()
}

// Add a text watermark to every page
export async function addTextWatermark(
  bytes: Uint8Array,
  text: string,
  options: { opacity?: number; fontSize?: number; color?: string } = {}
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const font = await doc.embedFont(StandardFonts.HelveticaBold)
  const opacity = options.opacity ?? 0.25
  const fontSize = options.fontSize ?? 60
  const hex = options.color ?? '#808080'
  const h = hex.replace('#', '')
  const color = rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255)

  // cos(45°) = sin(45°), so one constant covers both axes.
  const cos45 = Math.cos(Math.PI / 4)

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize()
    const textWidth = font.widthOfTextAtSize(text, fontSize)
    // pdf-lib rotates around the anchor (x, y). Solve so the text bounding-box
    // centre lands at (width/2, height/2) after the 45° rotation:
    //   cx = x + (textWidth/2 - fontSize/2)*cos45  →  x = width/2  - (textWidth - fontSize)/2 * cos45
    //   cy = y + (textWidth/2 + fontSize/2)*cos45  →  y = height/2 - (textWidth + fontSize)/2 * cos45
    const x = width  / 2 - (textWidth - fontSize) / 2 * cos45
    const y = height / 2 - (textWidth + fontSize) / 2 * cos45
    page.drawText(text, {
      x,
      y,
      size: fontSize,
      font,
      color,
      opacity,
      rotate: degrees(45),
    })
  }
  return doc.save()
}

// Create a PDF from a list of images (PNG/JPEG bytes)
export async function imagesToPdf(imageList: { data: Uint8Array; mimeType: string }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const img of imageList) {
    const embedded = img.mimeType === 'image/jpeg'
      ? await doc.embedJpg(img.data)
      : await doc.embedPng(img.data)
    const page = doc.addPage([embedded.width, embedded.height])
    page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height })
  }
  return doc.save()
}

// Remove document metadata (author, creator, producer, subject, keywords)
export async function removeMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  doc.setAuthor('')
  doc.setCreator('')
  doc.setProducer('')
  doc.setSubject('')
  doc.setKeywords([])
  doc.setTitle('')
  // Remove XMP metadata stream if present
  const catalog = doc.catalog
  if (catalog.has(PDFName.of('Metadata'))) {
    catalog.delete(PDFName.of('Metadata'))
  }
  return doc.save()
}

export interface SanitizeOptions {
  removeAnnotations: boolean
  removeMetadata: boolean
  removeJavaScript: boolean
  removeAttachments: boolean
  clearFormData: boolean
}

export async function addFileAttachment(
  bytes: Uint8Array,
  fileName: string,
  fileBytes: Uint8Array,
  mimeType = 'application/octet-stream'
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const ctx = doc.context

  // Embedded file stream
  const efStream = ctx.stream(fileBytes, {
    Type: PDFName.of('EmbeddedFile'),
    Subtype: PDFName.of(mimeType.replace('/', '#2F')),
    Length: PDFNumber.of(fileBytes.byteLength),
  })
  const efRef = ctx.register(efStream)

  // File specification dictionary
  const fileSpec = ctx.obj({
    Type: PDFName.of('Filespec'),
    F: PDFString.of(fileName),
    UF: PDFString.of(fileName),
    EF: ctx.obj({ F: efRef }),
  })
  const fileSpecRef = ctx.register(fileSpec)

  const catalog = doc.catalog

  // Get or create /Names dict in catalog
  let namesDict = catalog.get(PDFName.of('Names'))
  if (!(namesDict instanceof PDFDict)) {
    const ref = ctx.register(ctx.obj({}))
    catalog.set(PDFName.of('Names'), ref)
    namesDict = ctx.lookup(ref, PDFDict) as PDFDict
  }
  const nd = namesDict as PDFDict

  // Get or create /EmbeddedFiles name tree
  let efTree = nd.get(PDFName.of('EmbeddedFiles'))
  if (!(efTree instanceof PDFDict)) {
    const ref = ctx.register(ctx.obj({ Names: ctx.obj([]) }))
    nd.set(PDFName.of('EmbeddedFiles'), ref)
    efTree = ctx.lookup(ref, PDFDict) as PDFDict
  }

  const et = efTree as PDFDict
  // Get or create /Names array in the EmbeddedFiles tree
  let efNamesArr = et.get(PDFName.of('Names'))
  if (!(efNamesArr instanceof PDFArray)) {
    const arr = ctx.obj([]) as PDFArray
    et.set(PDFName.of('Names'), arr)
    efNamesArr = arr
  }

  ;(efNamesArr as PDFArray).push(PDFString.of(fileName))
  ;(efNamesArr as PDFArray).push(fileSpecRef)

  return doc.save()
}

export async function sanitizePdf(bytes: Uint8Array, opts: SanitizeOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const catalog = doc.catalog

  if (opts.removeMetadata) {
    doc.setAuthor(''); doc.setCreator(''); doc.setProducer('')
    doc.setSubject(''); doc.setKeywords([]); doc.setTitle('')
    if (catalog.has(PDFName.of('Metadata'))) catalog.delete(PDFName.of('Metadata'))
  }

  if (opts.removeJavaScript) {
    // Remove Names/JavaScript from catalog
    const names = catalog.get(PDFName.of('Names'))
    if (names instanceof PDFDict) names.delete(PDFName.of('JavaScript'))
    // Remove AA (Additional Actions) and OpenAction that may trigger JS
    if (catalog.has(PDFName.of('AA'))) catalog.delete(PDFName.of('AA'))
    if (catalog.has(PDFName.of('OpenAction'))) catalog.delete(PDFName.of('OpenAction'))
    // Remove AA from each page
    for (const page of doc.getPages()) {
      if (page.node.has(PDFName.of('AA'))) page.node.delete(PDFName.of('AA'))
    }
  }

  if (opts.removeAttachments) {
    const names = catalog.get(PDFName.of('Names'))
    if (names instanceof PDFDict) {
      names.delete(PDFName.of('EmbeddedFiles'))
    }
    // Also remove /AF (associated files) from pages
    for (const page of doc.getPages()) {
      if (page.node.has(PDFName.of('AF'))) page.node.delete(PDFName.of('AF'))
    }
  }

  if (opts.removeAnnotations) {
    for (const page of doc.getPages()) {
      if (page.node.has(PDFName.of('Annots'))) page.node.delete(PDFName.of('Annots'))
    }
  }

  if (opts.clearFormData) {
    try {
      const form = doc.getForm()
      for (const field of form.getFields()) {
        try {
          if (field instanceof PDFTextField) field.setText('')
          else if (field instanceof PDFCheckBox) field.uncheck()
        } catch { /* skip unresettable fields */ }
      }
    } catch { /* no form */ }
  }

  return doc.save()
}

// Insert all pages from sourceBytes after afterPageIndex (0-based) in targetBytes
export async function insertPagesFrom(targetBytes: Uint8Array, sourceBytes: Uint8Array, afterPageIndex: number): Promise<Uint8Array> {
  const destDoc = await PDFDocument.create()
  const targetDoc = await PDFDocument.load(targetBytes, { ignoreEncryption: true })
  const sourceDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true })
  const tCount = targetDoc.getPageCount()
  const sCount = sourceDoc.getPageCount()
  const tAll = Array.from({ length: tCount }, (_, i) => i)
  const sAll = Array.from({ length: sCount }, (_, i) => i)
  const before = tAll.slice(0, afterPageIndex + 1)
  const after = tAll.slice(afterPageIndex + 1)
  if (before.length) { const pages = await destDoc.copyPages(targetDoc, before); pages.forEach((p) => destDoc.addPage(p)) }
  if (sAll.length) { const pages = await destDoc.copyPages(sourceDoc, sAll); pages.forEach((p) => destDoc.addPage(p)) }
  if (after.length) { const pages = await destDoc.copyPages(targetDoc, after); pages.forEach((p) => destDoc.addPage(p)) }
  return destDoc.save()
}

// Add a header or footer text to every page.
// position: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'
// text supports {page} and {pages} tokens.
export async function addHeaderFooter(
  bytes: Uint8Array,
  text: string,
  options: { position?: string; fontSize?: number; margin?: number; color?: string } = {}
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontSize = options.fontSize ?? 10
  const margin = options.margin ?? 20
  const hex = (options.color ?? '#000000').replace('#', '')
  const color = rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255)
  const pos = options.position ?? 'bottom-center'
  const isTop = pos.startsWith('top')
  const align = pos.includes('left') ? 'left' : pos.includes('right') ? 'right' : 'center'
  const pages = doc.getPages()

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    const { width, height } = page.getSize()
    const label = text.replace('{page}', String(i + 1)).replace('{pages}', String(pages.length))
    const textWidth = font.widthOfTextAtSize(label, fontSize)
    let x: number
    if (align === 'left') x = margin
    else if (align === 'right') x = width - textWidth - margin
    else x = (width - textWidth) / 2
    const y = isTop ? height - margin - fontSize : margin
    page.drawText(label, { x, y, size: fontSize, font, color })
  }
  return doc.save()
}

export type BatesPosition = 'bottom-left' | 'bottom-center' | 'bottom-right' | 'top-left' | 'top-center' | 'top-right'

export async function addBatesNumbers(
  bytes: Uint8Array,
  prefix: string,
  startNum: number,
  padDigits: number,
  position: BatesPosition,
  fontSize: number
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const margin = 24
  const isTop = position.startsWith('top')
  const align = position.includes('left') ? 'left' : position.includes('right') ? 'right' : 'center'

  for (let i = 0; i < doc.getPageCount(); i++) {
    const page = doc.getPage(i)
    const { width, height } = page.getSize()
    const label = prefix + String(startNum + i).padStart(padDigits, '0')
    const textWidth = font.widthOfTextAtSize(label, fontSize)
    let x: number
    if (align === 'left') x = margin
    else if (align === 'right') x = width - textWidth - margin
    else x = (width - textWidth) / 2
    const y = isTop ? height - margin - fontSize : margin
    page.drawText(label, { x, y, size: fontSize, font, color: rgb(0, 0, 0) })
  }
  return doc.save()
}

export async function mergePdfs(bytesList: Uint8Array[]): Promise<Uint8Array> {
  const destDoc = await PDFDocument.create()
  for (const bytes of bytesList) {
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const pageIndices = Array.from({ length: srcDoc.getPageCount() }, (_, i) => i)
    const pages = await destDoc.copyPages(srcDoc, pageIndices)
    pages.forEach((p: ReturnType<typeof srcDoc.getPage>) => destDoc.addPage(p))
  }
  return destDoc.save()
}

// Add a bookmark (outline entry) pointing to the given 0-indexed page.
export async function addBookmark(bytes: Uint8Array, pageIndex: number, title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  const pages = doc.getPages()
  const page = pages[pageIndex]
  if (!page) throw new Error(`Page ${pageIndex + 1} not found`)

  const catalog = doc.catalog

  // Get or create the root Outlines dict
  let outlinesRef: PDFRef
  const existingOutlinesVal = catalog.get(PDFName.of('Outlines'))
  let outlines: PDFDict

  if (existingOutlinesVal instanceof PDFRef) {
    outlinesRef = existingOutlinesVal
    outlines = doc.context.lookup(outlinesRef, PDFDict)
  } else if (existingOutlinesVal instanceof PDFDict) {
    outlines = existingOutlinesVal
    outlinesRef = doc.context.register(outlines)
    catalog.set(PDFName.of('Outlines'), outlinesRef)
  } else {
    outlines = doc.context.obj({ Type: PDFName.of('Outlines'), Count: PDFNumber.of(0) }) as unknown as PDFDict
    outlinesRef = doc.context.register(outlines)
    catalog.set(PDFName.of('Outlines'), outlinesRef)
  }

  // Destination: [pageRef, /Fit] — fits the full page in the viewer
  const dest = doc.context.obj([page.ref, PDFName.of('Fit')])

  // Create the new outline item
  const newItem = doc.context.obj({
    Title: PDFString.of(title),
    Dest: dest,
    Parent: outlinesRef,
  }) as unknown as PDFDict
  const newItemRef = doc.context.register(newItem)

  // Link as the last child of the root outlines
  const lastVal = outlines.get(PDFName.of('Last'))
  if (lastVal instanceof PDFRef) {
    const lastItem = doc.context.lookup(lastVal, PDFDict)
    lastItem.set(PDFName.of('Next'), newItemRef)
    ;(newItem as unknown as PDFDict).set(PDFName.of('Prev'), lastVal)
  } else {
    outlines.set(PDFName.of('First'), newItemRef)
  }
  outlines.set(PDFName.of('Last'), newItemRef)

  const countVal = outlines.get(PDFName.of('Count'))
  const current = countVal instanceof PDFNumber ? countVal.asNumber() : 0
  outlines.set(PDFName.of('Count'), PDFNumber.of(current + 1))

  return doc.save()
}
