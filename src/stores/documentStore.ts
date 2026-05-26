import { create } from 'zustand'
import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { v4 as uuid } from 'uuid'
import type { DocumentTab } from '@shared/types'
import { useAnnotationStore } from './annotationStore'
import { useFormStore } from './formStore'
import { useUIStore } from './uiStore'

interface DocMeta {
  pdfDoc: PDFDocumentProxy
  rawBytes: Uint8Array
  zoom: number
  currentPage: number
}

interface DocumentState {
  tabs: DocumentTab[]
  activeTabId: string | null
  docs: Record<string, DocMeta>
  // Per-tab op-undo: stack of previous rawBytes snapshots for non-annotation
  // operations (watermark, OCR, header/footer, etc). Cap depth at 10 per tab.
  opUndoStack: Record<string, Uint8Array[]>

  openFile: (filePath: string | null, fileName: string, data: Uint8Array, password?: string) => Promise<string>
  reloadFromBytes: (tabId: string, bytes: Uint8Array) => Promise<void>
  closeTab: (tabId: string) => void
  setActiveTab: (tabId: string) => void
  setZoom: (tabId: string, zoom: number) => void
  setCurrentPage: (tabId: string, page: number) => void
  markDirty: (tabId: string, dirty: boolean) => void

  closeAllTabs: () => void

  // Op-undo helpers — call pushOpUndo(tabId, currentBytes) before mutating, then
  // popOpUndo(tabId) to retrieve the previous bytes for restoration. The caller
  // is responsible for feeding the popped bytes back into reloadFromBytes.
  pushOpUndo: (tabId: string, prevBytes: Uint8Array) => void
  popOpUndo: (tabId: string) => Uint8Array | null
  hasOpUndo: (tabId: string) => boolean

  activeDoc: () => PDFDocumentProxy | null
  activeMeta: () => DocMeta | null
  activeTabData: () => DocumentTab | null
  activeBytes: () => Uint8Array | null
}

const OP_UNDO_DEPTH = 10

export const useDocumentStore = create<DocumentState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  docs: {},
  opUndoStack: {},

  openFile: async (filePath, fileName, data, password) => {
    const id = uuid()
    const pdfDoc = await pdfjsLib.getDocument({ data: data.slice(), ...(password ? { password } : {}) }).promise
    // If the file was encrypted, replace rawBytes with the decrypted version
    // produced by pdfjs's saveDocument(). All downstream tools (pdf-lib, OCR,
    // page ops, save, reloadFromBytes) then operate on an unencrypted PDF —
    // critically, reloadFromBytes works without a password on later round-trips.
    let storedBytes = data
    if (password) {
      try {
        storedBytes = await pdfDoc.saveDocument()
      } catch {
        // Fall back to the encrypted input; later ops may fail but viewing still works.
      }
    }
    set((s) => ({
      tabs: [...s.tabs, { id, filePath, fileName, isDirty: false }],
      activeTabId: id,
      docs: { ...s.docs, [id]: { pdfDoc, rawBytes: storedBytes, zoom: -1, currentPage: 1 } }  // -1 = fit width
    }))
    return id
  },

  reloadFromBytes: async (tabId, bytes) => {
    const { docs, activeTabId } = get()
    const existing = docs[tabId]
    if (!existing) return
    existing.pdfDoc.destroy()
    const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise
    set((s) => ({
      docs: { ...s.docs, [tabId]: { ...s.docs[tabId], pdfDoc, rawBytes: bytes } }
    }))
    if (tabId === activeTabId) {
      useUIStore.getState().setSearchMatches([])
      useUIStore.getState().setCurrentMatchIndex(0)
    }
  },

  closeTab: (tabId) => {
    const { tabs, docs, activeTabId, opUndoStack } = get()
    docs[tabId]?.pdfDoc.destroy()
    const remaining = tabs.filter((t) => t.id !== tabId)
    const newDocs = { ...docs }
    delete newDocs[tabId]
    const newOpUndo = { ...opUndoStack }
    delete newOpUndo[tabId]
    const newActive =
      activeTabId === tabId
        ? (remaining.length > 0 ? remaining[remaining.length - 1].id : null)
        : activeTabId
    useAnnotationStore.getState().clearTab(tabId)
    useFormStore.getState().clearTab(tabId)
    if (activeTabId === tabId) {
      useUIStore.getState().setSelectedAnnotId(null)
      useUIStore.getState().setSearchMatches([])
      useUIStore.getState().setCurrentMatchIndex(0)
    }
    set({ tabs: remaining, activeTabId: newActive, docs: newDocs, opUndoStack: newOpUndo })
  },

  closeAllTabs: () => {
    const { docs, tabs } = get()
    for (const meta of Object.values(docs)) meta.pdfDoc.destroy()
    for (const tab of tabs) {
      useAnnotationStore.getState().clearTab(tab.id)
      useFormStore.getState().clearTab(tab.id)
    }
    useUIStore.getState().setSelectedAnnotId(null)
    useUIStore.getState().setSearchMatches([])
    useUIStore.getState().setCurrentMatchIndex(0)
    set({ tabs: [], activeTabId: null, docs: {}, opUndoStack: {} })
  },

  pushOpUndo: (tabId, prevBytes) =>
    set((s) => {
      const stack = s.opUndoStack[tabId] ?? []
      const next = [...stack, prevBytes].slice(-OP_UNDO_DEPTH)
      return { opUndoStack: { ...s.opUndoStack, [tabId]: next } }
    }),

  popOpUndo: (tabId) => {
    const stack = get().opUndoStack[tabId] ?? []
    if (stack.length === 0) return null
    const prev = stack[stack.length - 1]
    set((s) => ({ opUndoStack: { ...s.opUndoStack, [tabId]: stack.slice(0, -1) } }))
    return prev
  },

  hasOpUndo: (tabId) => (get().opUndoStack[tabId]?.length ?? 0) > 0,

  setActiveTab: (tabId) => set({ activeTabId: tabId }),

  setZoom: (tabId, zoom) =>
    set((s) => ({
      docs: { ...s.docs, [tabId]: { ...s.docs[tabId], zoom } }
    })),

  setCurrentPage: (tabId, page) =>
    set((s) => ({
      docs: { ...s.docs, [tabId]: { ...s.docs[tabId], currentPage: page } }
    })),

  markDirty: (tabId, dirty) =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, isDirty: dirty } : t))
    })),

  activeDoc: () => {
    const { activeTabId, docs } = get()
    return activeTabId ? (docs[activeTabId]?.pdfDoc ?? null) : null
  },

  activeMeta: () => {
    const { activeTabId, docs } = get()
    return activeTabId ? (docs[activeTabId] ?? null) : null
  },

  activeTabData: () => {
    const { activeTabId, tabs } = get()
    return tabs.find((t) => t.id === activeTabId) ?? null
  },

  activeBytes: () => {
    const { activeTabId, docs } = get()
    return activeTabId ? (docs[activeTabId]?.rawBytes ?? null) : null
  }
}))
