import { create } from 'zustand'

interface FormState {
  values: Record<string, Record<string, string | boolean>>
  setValue: (tabId: string, fieldName: string, value: string | boolean) => void
  getValues: (tabId: string) => Record<string, string | boolean>
  clearTab: (tabId: string) => void
  hasValues: (tabId: string) => boolean
}

export const useFormStore = create<FormState>((set, get) => ({
  values: {},

  setValue: (tabId, fieldName, value) =>
    set((s) => ({
      values: {
        ...s.values,
        [tabId]: { ...(s.values[tabId] ?? {}), [fieldName]: value }
      }
    })),

  getValues: (tabId) => get().values[tabId] ?? {},

  clearTab: (tabId) =>
    set((s) => {
      const next = { ...s.values }
      delete next[tabId]
      return { values: next }
    }),

  hasValues: (tabId) => Object.keys(get().values[tabId] ?? {}).length > 0
}))
