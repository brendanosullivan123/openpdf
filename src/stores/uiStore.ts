import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Theme, SidebarTab, SearchMatch, ViewMode } from '@shared/types'

interface UIState {
  theme: Theme
  sidebarOpen: boolean
  activeSidebarTab: SidebarTab
  searchQuery: string
  searchVisible: boolean
  searchCaseSensitive: boolean
  selectedAnnotId: string | null
  searchMatches: SearchMatch[]
  currentMatchIndex: number
  viewRotation: 0 | 90 | 180 | 270  // view-only rotation, does not modify PDF
  presentationMode: boolean
  viewMode: ViewMode

  sidebarWidth: number
  layerRevision: number

  setTheme: (theme: Theme) => void
  toggleSidebar: () => void
  setSidebarWidth: (w: number) => void
  setActiveSidebarTab: (tab: SidebarTab) => void
  setSearchQuery: (q: string) => void
  setSearchVisible: (v: boolean) => void
  toggleSearchCaseSensitive: () => void
  setSelectedAnnotId: (id: string | null) => void
  setSearchMatches: (matches: SearchMatch[]) => void
  setCurrentMatchIndex: (i: number) => void
  rotateView: () => void
  resetViewRotation: () => void
  togglePresentationMode: () => void
  setViewMode: (mode: ViewMode) => void
  bumpLayerRevision: () => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'light',
      sidebarOpen: true,
      sidebarWidth: 208,
      activeSidebarTab: 'thumbnails',
      searchQuery: '',
      searchVisible: false,
      searchCaseSensitive: false,
      selectedAnnotId: null,
      searchMatches: [],
      currentMatchIndex: 0,
      viewRotation: 0,
      presentationMode: false,
      viewMode: 'continuous',
      layerRevision: 0,

      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setSidebarWidth: (sidebarWidth) => set({ sidebarWidth }),
      setActiveSidebarTab: (tab) => set({ activeSidebarTab: tab }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSearchVisible: (searchVisible) => set({ searchVisible }),
      toggleSearchCaseSensitive: () => set((s) => ({ searchCaseSensitive: !s.searchCaseSensitive })),
      setSelectedAnnotId: (selectedAnnotId) => set({ selectedAnnotId }),
      setSearchMatches: (searchMatches) => set({ searchMatches }),
      setCurrentMatchIndex: (currentMatchIndex) => set({ currentMatchIndex }),
      rotateView: () => set((s) => ({ viewRotation: ((s.viewRotation + 90) % 360) as 0 | 90 | 180 | 270 })),
      resetViewRotation: () => set({ viewRotation: 0 }),
      togglePresentationMode: () => set((s) => ({ presentationMode: !s.presentationMode })),
      setViewMode: (viewMode) => set({ viewMode }),
      bumpLayerRevision: () => set((s) => ({ layerRevision: s.layerRevision + 1 })),
    }),
    {
      name: 'openpdf-ui-prefs',
      // Only persist user preferences, not transient session state
      partialize: (s) => ({
        theme: s.theme,
        sidebarOpen: s.sidebarOpen,
        sidebarWidth: s.sidebarWidth,
        activeSidebarTab: s.activeSidebarTab,
        searchCaseSensitive: s.searchCaseSensitive,
        viewMode: s.viewMode,
      }),
    }
  )
)
