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
- The user is non-technical. Explain every change in plain English before writing code.
- When something is ambiguous, ask one specific question rather than guessing.

## Shell environment
- Shell: Git Bash (Unix syntax). Use forward slashes and `~/` for paths.
- Do NOT use PowerShell syntax in Bash commands.
- All terminal commands given to the user should be run in Git Bash.

## Project structure
- `src/` — React + TypeScript frontend
  - `src/App.tsx` — root component; file open, drag-drop, keyboard shortcuts
  - `src/stores/` — Zustand stores (documentStore, uiStore)
  - `src/components/` — UI components (Viewer, Sidebar, Tabs, StatusBar)
  - `src/shared/types.ts` — shared TypeScript interfaces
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
Phase 2 — Annotations. Phase 1 (Viewer MVP) is complete and confirmed by user.

## Annotation system architecture
- `src/stores/annotationStore.ts` — per-tab annotation storage, undo/redo stacks, selected tool/color/opacity
- `src/stores/uiStore.ts` — selectedAnnotId for cross-component highlight sync
- `src/components/Viewer/AnnotationLayer.tsx` — SVG overlay per page; renders all annotation types; drag-to-move for note/freetext; resize handle for freetext
- `src/components/Viewer/PdfViewer.tsx` — DrawingPreview SVG for live ink/shape preview; text-selection → markup; click-to-place note/freetext; mousedown/move/up for ink/rect/line/arrow
- `src/components/Viewer/AnnotationToolbar.tsx` — tool picker, color swatches, opacity slider
- `src/components/Sidebar/NotesSidebar.tsx` — notes panel: lists note+freetext by page, click to scroll & select
- `src/utils/pdfWriter.ts` — bakes all annotation types into PDF via pdf-lib; supports highlight, underline, strikethrough, note, freetext, ink, rect, line, arrow

## Annotation types implemented
- highlight, underline, strikethrough (text markup via selection)
- note: click to place, floating textarea for text, solid sticky-note icon, listed in Notes sidebar
- freetext: click to place, peach (#f2d5c0) background, drag to move, resize handle at bottom-right, double-click to edit
- ink: freehand draw with live SVG preview, stored as InkStroke[]
- rect: draw rectangle outline
- line: draw straight line
- arrow: draw line with open arrowhead

## Keyboard shortcuts
- Esc: select mode | H: highlight | U: underline | S: strikethrough | N: note | T: text box | D: draw | R: rect | L: line | A: arrow
- Ctrl+Z: undo | Ctrl+Shift+Z: redo | Delete/Backspace: delete selected annotation
- Ctrl+S: save annotations to PDF | Ctrl+Shift+S: save as new file
