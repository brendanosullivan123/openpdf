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
  viewRotation: 0 | 90 | 180 | 270  // view-only rotation, does not modify PDF

  setTheme: (theme: Theme) => void
  toggleSidebar: () => void
  setActiveSidebarTab: (tab: SidebarTab) => void
  setSearchQuery: (q: string) => void
  setSearchVisible: (v: boolean) => void
  setSelectedAnnotId: (id: string | null) => void
  setSearchMatches: (matches: SearchMatch[]) => void
  setCurrentMatchIndex: (i: number) => void
  rotateView: () => void
  resetViewRotation: () => void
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
  viewRotation: 0,

  setTheme: (theme) => set({ theme }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setActiveSidebarTab: (tab) => set({ activeSidebarTab: tab }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSearchVisible: (searchVisible) => set({ searchVisible }),
  setSelectedAnnotId: (selectedAnnotId) => set({ selectedAnnotId }),
  setSearchMatches: (searchMatches) => set({ searchMatches }),
  setCurrentMatchIndex: (currentMatchIndex) => set({ currentMatchIndex }),
  rotateView: () => set((s) => ({ viewRotation: ((s.viewRotation + 90) % 360) as 0 | 90 | 180 | 270 })),
  resetViewRotation: () => set({ viewRotation: 0 }),
}))
