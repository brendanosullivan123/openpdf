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
Phase 1 — Viewer MVP. Do not implement Phase 2+ features until the user confirms Phase 1 is done.
