import type { PDFDocumentProxy } from 'pdfjs-dist'

// --- Minimal ZIP builder (STORED / uncompressed entries only) ---

function crc32(data: Uint8Array): number {
  let crc = 0xFFFFFFFF
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1)
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder()
  const locals: Uint8Array[] = []
  const centralDir: Uint8Array[] = []
  const offsets: number[] = []
  let offset = 0

  for (const file of files) {
    const name = enc.encode(file.name)
    const crc = crc32(file.data)
    const size = file.data.length

    const local = new ArrayBuffer(30 + name.length)
    const lv = new DataView(local)
    lv.setUint32(0, 0x04034B50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0, true)
    lv.setUint16(8, 0, true)   // STORED
    lv.setUint16(10, 0, true)
    lv.setUint16(12, 0, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    new Uint8Array(local, 30).set(name)

    const cd = new ArrayBuffer(46 + name.length)
    const cv = new DataView(cd)
    cv.setUint32(0, 0x02014B50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, name.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    new Uint8Array(cd, 46).set(name)

    offsets.push(offset)
    locals.push(new Uint8Array(local))
    locals.push(file.data)
    centralDir.push(new Uint8Array(cd))
    offset += local.byteLength + size
  }

  const cdStart = offset
  for (const cd of centralDir) offset += cd.length

  const eocd = new ArrayBuffer(22)
  const ev = new DataView(eocd)
  ev.setUint32(0, 0x06054B50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, offset - cdStart, true)
  ev.setUint32(16, cdStart, true)
  ev.setUint16(20, 0, true)

  const all = [...locals, ...centralDir, new Uint8Array(eocd)]
  const total = all.reduce((s, p) => s + p.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of all) { out.set(p, pos); pos += p.length }
  return out
}

// --- OOXML helpers ---

function xmlEsc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function makeRun(text: string, bold = false, fontSize?: number): string {
  const rpr = [
    bold ? '<w:b/>' : '',
    fontSize ? `<w:sz w:val="${Math.round(fontSize * 2)}"/><w:szCs w:val="${Math.round(fontSize * 2)}"/>` : ''
  ].filter(Boolean).join('')
  return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`
}

function makePara(runs: string, jc?: 'left' | 'center' | 'right', spacingBefore?: number): string {
  const ppr = [
    jc && jc !== 'left' ? `<w:jc w:val="${jc}"/>` : '',
    spacingBefore ? `<w:spacing w:before="${spacingBefore}"/>` : ''
  ].filter(Boolean).join('')
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`
}

// --- Main export function ---

interface TextItem {
  str: string
  transform: number[]
  width: number
  height?: number
  fontName?: string
}

export async function exportToDocx(pdfDoc: PDFDocumentProxy): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

  const bodyParts: string[] = []

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    if (pageNum > 1) {
      // Page break between pages
      bodyParts.push(
        `<w:p><w:r><w:rPr><w:lastRenderedPageBreak/></w:rPr><w:br w:type="page"/></w:r></w:p>`
      )
    }

    const page = await pdfDoc.getPage(pageNum)
    const vp = page.getViewport({ scale: 1 })
    const H = vp.height
    const content = await page.getTextContent()
    page.cleanup()

    const items = (content.items as TextItem[]).filter(item => typeof item.str === 'string' && item.str.trim())

    if (items.length === 0) {
      bodyParts.push(makePara(makeRun(`[Page ${pageNum} — no text content]`)))
      continue
    }

    // Group items into lines by y-coordinate (within 3pt tolerance)
    const lines: TextItem[][] = []
    let currentLine: TextItem[] = []
    let lastY = -Infinity

    const sorted = [...items].sort((a, b) => {
      const ay = H - a.transform[5]
      const by = H - b.transform[5]
      if (Math.abs(ay - by) > 3) return ay - by
      return a.transform[4] - b.transform[4]
    })

    for (const item of sorted) {
      const y = H - item.transform[5]
      if (Math.abs(y - lastY) > 3 && currentLine.length > 0) {
        lines.push(currentLine)
        currentLine = []
      }
      currentLine.push(item)
      lastY = y
    }
    if (currentLine.length > 0) lines.push(currentLine)

    for (const line of lines) {
      const text = line.map(i => i.str).join(' ').trim()
      if (!text) continue

      const fontSize = Math.abs(line[0].transform[3]) || 11
      const x = line[0].transform[4]
      const pageWidth = vp.width
      const centerRatio = (x + (line[0].width ?? 0) / 2) / pageWidth
      const jc = centerRatio > 0.35 && centerRatio < 0.65 ? 'center' as const
        : x > pageWidth * 0.6 ? 'right' as const
        : 'left' as const

      const isBig = fontSize > 14
      bodyParts.push(makePara(makeRun(text, isBig, fontSize), jc))
    }
  }

  const body = `<w:body>${bodyParts.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>`

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W_NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14 wp14">
${body}
</w:document>`

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

  const wordRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`

  const files = [
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(document) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(wordRels) },
  ]

  return buildZip(files)
}
