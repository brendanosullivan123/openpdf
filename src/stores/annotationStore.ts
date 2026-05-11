import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { v4 as uuid } from 'uuid'
import type { Annotation, AnnotRect, AnnotationType, ToolType } from '@shared/types'

interface AnnotationState {
  // annotations keyed by tabId, then by annotationId
  annotations: Record<string, Record<string, Annotation>>

  activeTool: ToolType
  activeColor: string
  activeOpacity: number
  activeStrokeWidth: number       // for ink/rect/line/arrow
  activeFontSize: number          // for freetext
  stampImageData: string | null   // base64 PNG for the pending stamp
  stampLabel: string | null       // text shown on the stamp

  // undo stacks keyed by tabId
  undoStack: Record<string, Annotation[][]>
  redoStack: Record<string, Annotation[][]>

  setActiveTool: (tool: ToolType) => void
  setActiveColor: (color: string) => void
  setActiveOpacity: (opacity: number) => void
  setActiveStrokeWidth: (w: number) => void
  setActiveFontSize: (size: number) => void
  setStamp: (label: string | null, imageData: string | null) => void

  addAnnotation: (tabId: string, type: AnnotationType, pageIndex: number, rects: AnnotRect[], contents?: string) => Annotation
  updateAnnotation: (tabId: string, id: string, patch: Partial<Annotation>) => void
  deleteAnnotation: (tabId: string, id: string) => void

  undo: (tabId: string) => void
  redo: (tabId: string) => void

  getAnnotations: (tabId: string) => Annotation[]
  getPageAnnotations: (tabId: string, pageIndex: number) => Annotation[]
  setAnnotations: (tabId: string, annotations: Annotation[]) => void
  clearTab: (tabId: string) => void
  removePageAnnotations: (tabId: string, pageIndex: number) => void
  remapPageIndices: (tabId: string, newOrder: number[]) => void
}

const snapshot = (annotations: Record<string, Annotation>): Annotation[] =>
  Object.values(annotations)

export const useAnnotationStore = create<AnnotationState>()(
  persist(
  (set, get) => ({
  annotations: {},
  activeTool: 'select',
  activeColor: '#ffff00',
  activeOpacity: 0.5,
  activeStrokeWidth: 2,
  activeFontSize: 11,
  stampImageData: null,
  stampLabel: null,
  undoStack: {},
  redoStack: {},

  setActiveTool: (activeTool) => set({ activeTool }),
  setActiveColor: (activeColor) => set({ activeColor }),
  setActiveOpacity: (activeOpacity) => set({ activeOpacity }),
  setActiveStrokeWidth: (activeStrokeWidth) => set({ activeStrokeWidth }),
  setActiveFontSize: (activeFontSize) => set({ activeFontSize }),
  setStamp: (label, imageData) => set({ stampLabel: label, stampImageData: imageData }),

  addAnnotation: (tabId, type, pageIndex, rects, contents) => {
    const { annotations, undoStack } = get()
    const id = uuid()
    const annot: Annotation = {
      id,
      type,
      pageIndex,
      rects,
      color: get().activeColor,
      opacity: get().activeOpacity,
      strokeWidth: get().activeStrokeWidth,
      fontSize: get().activeFontSize,
      contents,
      createdAt: Date.now()
    }
    const prev = annotations[tabId] ?? {}
    const prevSnap = snapshot(prev)
    set({
      annotations: { ...annotations, [tabId]: { ...prev, [id]: annot } },
      undoStack: {
        ...undoStack,
        [tabId]: [...(undoStack[tabId] ?? []), prevSnap]
      },
      redoStack: { ...get().redoStack, [tabId]: [] }
    })
    return annot
  },

  updateAnnotation: (tabId, id, patch) => {
    const { annotations } = get()
    const prev = annotations[tabId] ?? {}
    if (!prev[id]) return
    set({
      annotations: {
        ...annotations,
        [tabId]: { ...prev, [id]: { ...prev[id], ...patch } }
      }
    })
  },

  deleteAnnotation: (tabId, id) => {
    const { annotations, undoStack } = get()
    const prev = annotations[tabId] ?? {}
    const prevSnap = snapshot(prev)
    const next = { ...prev }
    delete next[id]
    set({
      annotations: { ...annotations, [tabId]: next },
      undoStack: {
        ...undoStack,
        [tabId]: [...(undoStack[tabId] ?? []), prevSnap]
      },
      redoStack: { ...get().redoStack, [tabId]: [] }
    })
  },

  undo: (tabId) => {
    const { annotations, undoStack, redoStack } = get()
    const stack = undoStack[tabId] ?? []
    if (stack.length === 0) return
    const prev = stack[stack.length - 1]
    const current = snapshot(annotations[tabId] ?? {})
    const restored = Object.fromEntries(prev.map((a) => [a.id, a]))
    set({
      annotations: { ...annotations, [tabId]: restored },
      undoStack: { ...undoStack, [tabId]: stack.slice(0, -1) },
      redoStack: { ...redoStack, [tabId]: [...(redoStack[tabId] ?? []), current] }
    })
  },

  redo: (tabId) => {
    const { annotations, undoStack, redoStack } = get()
    const stack = redoStack[tabId] ?? []
    if (stack.length === 0) return
    const next = stack[stack.length - 1]
    const current = snapshot(annotations[tabId] ?? {})
    const restored = Object.fromEntries(next.map((a) => [a.id, a]))
    set({
      annotations: { ...annotations, [tabId]: restored },
      redoStack: { ...redoStack, [tabId]: stack.slice(0, -1) },
      undoStack: { ...undoStack, [tabId]: [...(undoStack[tabId] ?? []), current] }
    })
  },

  getAnnotations: (tabId) => Object.values(get().annotations[tabId] ?? {}),

  getPageAnnotations: (tabId, pageIndex) =>
    Object.values(get().annotations[tabId] ?? {}).filter((a) => a.pageIndex === pageIndex),

  setAnnotations: (tabId, annotationList) => {
    const byId: Record<string, Annotation> = {}
    for (const a of annotationList) byId[a.id] = a
    set((s) => ({ annotations: { ...s.annotations, [tabId]: byId } }))
  },

  clearTab: (tabId) => {
    const { annotations, undoStack, redoStack } = get()
    const next = { ...annotations }
    delete next[tabId]
    const us = { ...undoStack }
    delete us[tabId]
    const rs = { ...redoStack }
    delete rs[tabId]
    set({ annotations: next, undoStack: us, redoStack: rs })
  },

  removePageAnnotations: (tabId, pageIndex) => {
    const { annotations } = get()
    const prev = annotations[tabId] ?? {}
    const next: Record<string, Annotation> = {}
    for (const [id, a] of Object.entries(prev)) {
      if (a.pageIndex === pageIndex) continue
      next[id] = a.pageIndex > pageIndex ? { ...a, pageIndex: a.pageIndex - 1 } : a
    }
    set({ annotations: { ...annotations, [tabId]: next }, undoStack: { ...get().undoStack, [tabId]: [] }, redoStack: { ...get().redoStack, [tabId]: [] } })
  },

  remapPageIndices: (tabId, newOrder) => {
    // newOrder[newIndex] = oldIndex — so we need oldIndex → newIndex
    const oldToNew = new Map(newOrder.map((oldIdx, newIdx) => [oldIdx, newIdx]))
    const { annotations } = get()
    const prev = annotations[tabId] ?? {}
    const next: Record<string, Annotation> = {}
    for (const [id, a] of Object.entries(prev)) {
      const newIdx = oldToNew.get(a.pageIndex)
      if (newIdx !== undefined) next[id] = { ...a, pageIndex: newIdx }
    }
    set({ annotations: { ...annotations, [tabId]: next }, undoStack: { ...get().undoStack, [tabId]: [] }, redoStack: { ...get().redoStack, [tabId]: [] } })
  }
  }),
  {
    name: 'openpdf-annot-prefs',
    // Only persist tool settings, not per-tab annotation data
    partialize: (s) => ({
      activeColor: s.activeColor,
      activeOpacity: s.activeOpacity,
      activeStrokeWidth: s.activeStrokeWidth,
      activeFontSize: s.activeFontSize,
    }),
  }
)
)
