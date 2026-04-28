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
export type SidebarTab = 'thumbnails' | 'bookmarks' | 'notes' | 'attachments' | 'layers'
export type ViewMode = 'continuous' | 'single' | 'two-up'

export interface AnnotRect {
  x: number  // PDF points from left edge
  y: number  // PDF points from bottom edge (PDF coordinate system)
  w: number
  h: number
}

// Ink stroke: array of PDF-coordinate points [x,y, x,y, ...]
export interface InkStroke {
  points: number[]  // flat array: [x0,y0, x1,y1, ...]
}

export type AnnotationType = 'highlight' | 'underline' | 'strikethrough' | 'note' | 'freetext' | 'ink' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'redact' | 'image' | 'link' | 'polygon'
export type ToolType = 'select' | AnnotationType | 'signature' | 'stamp'

export interface SearchMatch {
  pageIndex: number
  rects: AnnotRect[]
}

export interface Annotation {
  id: string
  type: AnnotationType
  pageIndex: number      // 0-based
  rects: AnnotRect[]     // bounding rect(s); for ink this is the bounding box
  color: string          // hex e.g. '#ffff00'
  opacity: number        // 0..1
  strokeWidth?: number   // for ink/shape strokes
  contents?: string
  fontSize?: number           // for freetext annotations
  inkStrokes?: InkStroke[]  // for ink annotations
  // For line/arrow: start/end points in PDF coords
  lineStart?: { x: number; y: number }
  lineEnd?: { x: number; y: number }
  // For image annotations
  imageData?: string  // base64-encoded PNG or JPEG
  imageMimeType?: 'image/png' | 'image/jpeg'
  // For link annotations
  uri?: string
  // For polygon annotations
  polygonPoints?: number[]  // flat [x0,y0,x1,y1,...] in PDF coords (closed polygon)
  createdAt: number
}
