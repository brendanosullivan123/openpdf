# CLAUDE.md

This project follows `SPEC.md` in this folder. Read SPEC.md before making decisions.

## Stack
Tauri 2 + Rust backend + React 18 + TypeScript + Vite (Stack B from SPEC.md section 6.1).
Switched from Electron (Stack A) because Electron's browser process does not initialize on ARM64 Windows — confirmed across Electron 25, 28, 30, 32.

## Working agreements
- Use only libraries listed in SPEC.md section 11.1 or 11.2. Never add AGPL or GPL dependencies.
- Build phase by phase per SPEC.md section 10. Do not jump ahead.
- All PDF write paths must round-trip: open → modify → save → reopen → verify no data loss.
- No network calls, no telemetry, no analytics in any code path.
- When something is ambiguous, ask one specific question rather than guessing.

## Shell environment
- Shell: Git Bash (Unix syntax). Use forward slashes and `~/` for paths.
- Do NOT use PowerShell syntax in Bash commands.
- All terminal commands given to the user should be run in Git Bash.

## Project structure
- `src/` — React + TypeScript frontend
  - `src/App.tsx` — root component; file open, drag-drop, keyboard shortcuts, save/export handlers
  - `src/stores/` — Zustand stores:
    - `documentStore.ts` — tabs, PDFDocumentProxy, rawBytes (Uint8Array), zoom, currentPage
    - `uiStore.ts` — sidebar, search (query, matches, currentMatchIndex), selectedAnnotId, theme
    - `annotationStore.ts` — per-tab annotations, undo/redo stacks, active tool/color/opacity
    - `formStore.ts` — per-tab AcroForm field values (fieldName → string|boolean)
  - `src/components/` — UI components (Viewer, Sidebar, Tabs, StatusBar)
  - `src/shared/types.ts` — shared TypeScript interfaces
  - `src/utils/pdfWriter.ts` — save annotations + form values to PDF via pdf-lib
  - `src/utils/pdfPageOps.ts` — page manipulation via pdf-lib (delete, rotate, reorder, insert, merge, extract)
- `src-tauri/` — Rust/Tauri backend
  - `src-tauri/src/lib.rs` — Tauri commands: read_file, write_file, get_recent_files, add_recent_file, print_window
  - `src-tauri/tauri.conf.json` — Tauri app config (window size, bundle, dev URL)
  - `src-tauri/capabilities/default.json` — Tauri v2 permissions (dialog:allow-open, dialog:allow-save)
- `index.html` — app entry point (Vite convention)
- `vite.config.ts` — Vite config with path aliases (@/ → src/, @shared/ → src/shared/)

## Tauri IPC pattern
- Frontend calls backend: `invoke('command_name', { argName: value })` from `@tauri-apps/api/core`
- File dialogs: `open({ multiple: true, filters: [...] })` from `@tauri-apps/plugin-dialog`
- Drag-drop: `getCurrentWebviewWindow().onDragDropEvent(...)` from `@tauri-apps/api/webviewWindow`
- Vec<u8> from Rust arrives as number[] in TypeScript — wrap with `new Uint8Array(raw)`

## Dev commands
- `npm run dev` — starts full Tauri dev mode (Vite + Rust backend, first run compiles Rust ~2 min)
- `npm run dev:vite` — Vite only (no Tauri, use for quick UI iteration without backend)
- `npm run build` — production build

## Current phase
Phase 4 complete. Phases 1–4 fully implemented.

## rawBytes architecture (critical for save correctness)
`documentStore` stores `rawBytes: Uint8Array` per tab alongside the pdfjs `PDFDocumentProxy`.
- `openFile()` stores the initial bytes; returns the new tabId
- `reloadFromBytes()` destroys old pdfDoc, loads new one, updates rawBytes — used after page ops
- `handleSave` in App.tsx uses `activeBytes()` (not re-reading from disk), so page ops + annotations all make it into the saved PDF
- Merge result is opened as a new tab via `openFile(null, 'merged.pdf', mergedBytes)`

## Annotation system architecture
- `src/stores/annotationStore.ts` — per-tab annotation storage; `removePageAnnotations` (for delete), `remapPageIndices` (for reorder)
- `src/components/Viewer/AnnotationLayer.tsx` — SVG overlay per page; drag-to-move for note/freetext/image; resize handles for freetext and image
- `src/components/Viewer/PdfViewer.tsx` — DrawingPreview for live ink/shape/redact preview; all tool click handlers; FormLayer + SearchHighlightLayer + SignaturePad integrated
- `src/components/Viewer/FormLayer.tsx` — renders HTML form controls (input, checkbox, select) at PDF widget positions
- `src/components/Viewer/SearchHighlightLayer.tsx` — SVG search result highlights (yellow/orange)
- `src/components/Viewer/SignaturePad.tsx` — canvas modal for drawing signature
- `src/components/Sidebar/ThumbnailSidebar.tsx` — lazy thumbnails; right-click context menu (rotate, extract, insert blank, delete); drag-to-reorder with blue drop indicator

## All annotation types
- **highlight, underline, strikethrough** — text markup via mouse selection
- **note** — click to place, solid polygon icon, listed in Notes sidebar, drag to move
- **freetext** — click to place, peach background, drag/resize/double-click to edit
- **ink** — freehand draw with Catmull-Rom spline smoothing, stored as InkStroke[]
- **rect** — draw rectangle outline
- **line** — draw straight line
- **arrow** — line with OpenArrow PDF line-ending
- **redact** — solid black rectangle (visual only; underlying PDF content not removed)
- **image** — place PNG/JPEG on page; drag to move, resize handle at bottom-right; embedded as page content (not PDF annotation) on save
- **signature** — drawn via SignaturePad modal → stored as ink annotation with navy color

## Form filling
AcroForm widgets detected via `page.getAnnotations()` → FormLayer renders inputs at exact PDF positions.
Values stored in formStore per tab. On save, pdf-lib iterates form fields and applies values via `field.setText()`, `field.check()`, `field.select()`.

## Page manipulation (pdfPageOps.ts)
All ops apply to rawBytes immediately and call `reloadFromBytes()`:
- `deletePage(bytes, pageIndex)` + `removePageAnnotations(tabId, pageIndex)`
- `rotatePage(bytes, pageIndex, delta)` — cumulative rotation
- `reorderPages(bytes, newOrder)` + `remapPageIndices(tabId, newOrder)` — newOrder[newIdx] = oldIdx
- `insertBlankPage(bytes, afterIndex, w, h)` — uses current page dimensions
- `mergePdfs(bytesList)` — concatenate PDFs, opens as new tab

## Search architecture
- `uiStore`: searchQuery, searchVisible, searchMatches (SearchMatch[]), currentMatchIndex
- PdfViewer: 250ms debounce, parallel `page.getTextContent()` across all pages, char-level overlap mapping
- SearchHighlightLayer: SVG rects at z-index 15, yellow for others, orange for current
- Toolbar: shows "N / M" count + ▲▼ prev/next buttons; Enter in input = next match

## Export features
- PNG: render current page to canvas at 2x scale → toDataURL → write_file
- Text: concatenate getTextContent() items across all pages → write as UTF-8 .txt
- Extract page: reorderPages([pageIndex]) → save dialog → write_file

## Keyboard shortcuts
- Esc: select | H: highlight | U: underline | S: strikethrough | N: note | T: text box
- D: draw | R: rect | L: line | A: arrow | G: signature | X: redact | I: insert image | B: stamp
- Ctrl+Z: undo | Ctrl+Shift+Z: redo | Delete/Backspace: delete selected annotation
- Ctrl+O: open | Ctrl+W: close tab | Ctrl+\: toggle sidebar | Ctrl+P: print
- Ctrl+F: toggle search | Ctrl+S: save | Ctrl+Shift+S: save as
- F3: next match | Shift+F3: prev match
- PgDn/PgUp: next/prev page | Ctrl+Home/End: first/last page
- Ctrl+1: 100% | Ctrl+2: fit width | Ctrl+0: fit page | Ctrl+±: zoom step

## Password-protected PDFs
`openFromPath` catches PasswordException → shows `PasswordDialog` modal → retries `openFile(filePath, fileName, data, password)` using stored bytes (no disk re-read).
