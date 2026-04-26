import { PDFDocument, degrees } from 'pdf-lib'

export async function deletePage(bytes: Uint8Array, pageIndex: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes)
  doc.removePage(pageIndex)
  return doc.save()
}

export async function rotatePage(bytes: Uint8Array, pageIndex: number, delta: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes)
  const page = doc.getPage(pageIndex)
  const current = page.getRotation().angle
  page.setRotation(degrees((current + delta + 360) % 360))
  return doc.save()
}

export async function reorderPages(bytes: Uint8Array, newOrder: number[]): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes)
  const destDoc = await PDFDocument.create()
  const pages = await destDoc.copyPages(srcDoc, newOrder)
  pages.forEach((p: ReturnType<typeof srcDoc.getPage>) => destDoc.addPage(p))
  return destDoc.save()
}

export async function insertBlankPage(bytes: Uint8Array, afterPageIndex: number, widthPt: number, heightPt: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes)
  doc.insertPage(afterPageIndex + 1, [widthPt, heightPt])
  return doc.save()
}

export async function mergePdfs(bytesList: Uint8Array[]): Promise<Uint8Array> {
  const destDoc = await PDFDocument.create()
  for (const bytes of bytesList) {
    const srcDoc = await PDFDocument.load(bytes)
    const pageIndices = Array.from({ length: srcDoc.getPageCount() }, (_, i) => i)
    const pages = await destDoc.copyPages(srcDoc, pageIndices)
    pages.forEach((p: ReturnType<typeof srcDoc.getPage>) => destDoc.addPage(p))
  }
  return destDoc.save()
}
