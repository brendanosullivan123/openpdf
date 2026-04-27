// Mutable per-tab OptionalContentConfig — not serialisable, so stored outside Zustand

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const configs = new Map<string, any>()

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function setLayerConfig(tabId: string, config: any): void {
  configs.set(tabId, config)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getLayerConfig(tabId: string): any | undefined {
  return configs.get(tabId)
}

export function clearLayerConfig(tabId: string): void {
  configs.delete(tabId)
}
