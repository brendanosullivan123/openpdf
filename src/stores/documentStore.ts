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

  openFile: (filePath: string | null, fileName: string, data: Uint8Array, password?: string) => Promise<string>
  reloadFromBytes: (tabId: string, bytes: Uint8Array) => Promise<void>
  closeTab: (tabId: string) => void
  setActiveTab: (tabId: string) => void
  setZoom: (tabId: string, zoom: number) => void
  setCurrentPage: (tabId: string, page: number) => void
  markDirty: (tabId: string, dirty: boolean) => void

  closeAllTabs: () => void

  activeDoc: () => PDFDocumentProxy | null
  activeMeta: () => DocMeta | null
  activeTabData: () => DocumentTab | null
  activeBytes: () => Uint8Array | null
}

export const useDocumentStore = create<DocumentState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  docs: {},

  openFile: async (filePath, fileName, data, password) => {
    const id = uuid()
    const pdfDoc = await pdfjsLib.getDocument({ data: data.slice(), ...(password ? { password } : {}) }).promise
    set((s) => ({
      tabs: [...s.tabs, { id, filePath, fileName, isDirty: false }],
      activeTabId: id,
      docs: { ...s.docs, [id]: { pdfDoc, rawBytes: data, zoom: -1, currentPage: 1 } }  // -1 = fit width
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
    const { tabs, docs, activeTabId } = get()
    docs[tabId]?.pdfDoc.destroy()
    const remaining = tabs.filter((t) => t.id !== tabId)
    const newDocs = { ...docs }
    delete newDocs[tabId]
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
    set({ tabs: remaining, activeTabId: newActive, docs: newDocs })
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
    set({ tabs: [], activeTabId: null, docs: {} })
  },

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
