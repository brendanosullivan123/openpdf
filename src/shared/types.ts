export interface RecentFile {
  path: string
  name: string
  lastOpened: number
}

export interface DocumentTab {
  id: string
  filePath: string | null
  fileName: string
  isDirty: boolean
}

export type Theme = 'light' | 'dark' | 'sepia'
export type SidebarTab = 'thumbnails' | 'bookmarks'
