import { create } from 'zustand'
import type { Theme, SidebarTab, SearchMatch } from '@shared/types'

interface UIState {
  theme: Theme
  sidebarOpen: boolean
  activeSidebarTab: SidebarTab
  searchQuery: string
  searchVisible: boolean
  selectedAnnotId: string | null
  searchMatches: SearchMatch[]
  currentMatchIndex: number

  setTheme: (theme: Theme) => void
  toggleSidebar: () => void
  setActiveSidebarTab: (tab: SidebarTab) => void
  setSearchQuery: (q: string) => void
  setSearchVisible: (v: boolean) => void
  setSelectedAnnotId: (id: string | null) => void
  setSearchMatches: (matches: SearchMatch[]) => void
  setCurrentMatchIndex: (i: number) => void
}

export const useUIStore = create<UIState>((set) => ({
  theme: 'light',
  sidebarOpen: true,
  activeSidebarTab: 'thumbnails',
  searchQuery: '',
  searchVisible: false,
  selectedAnnotId: null,
  searchMatches: [],
  currentMatchIndex: 0,

  setTheme: (theme) => set({ theme }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setActiveSidebarTab: (tab) => set({ activeSidebarTab: tab }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSearchVisible: (searchVisible) => set({ searchVisible }),
  setSelectedAnnotId: (selectedAnnotId) => set({ selectedAnnotId }),
  setSearchMatches: (searchMatches) => set({ searchMatches }),
  setCurrentMatchIndex: (currentMatchIndex) => set({ currentMatchIndex }),
}))
