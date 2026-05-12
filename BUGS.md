# PDF BOS — Bug & Issue Backlog

Combined output of three parallel static-analysis agents (annotation/viewer, page-ops/sidebar/toolbar, save/print/OCR/IPC) plus your 7 reported items. Each item has a citation and a fix sketch. Where an agent's finding overlaps with one of your reports it's flagged with `[USER #N]`.

---

## P0 — Your 7 reported issues (root causes confirmed)

### #1 Ctrl+scroll silently does nothing on "some PDFs" — `[USER #1]`
- **Cause:** [src/components/Viewer/PdfViewer.tsx:399](src/components/Viewer/PdfViewer.tsx#L399) — wheel handler does `if (cur < 0) return`. `cur < 0` means the doc is in fit-width (`-1`) or fit-page (`-2`) mode, which is the *default* on file open. So Ctrl+scroll never works until the user first picks a numeric zoom from the toolbar.
- **Fix:** When `cur < 0`, resolve the actual current scale via `computeScale(baseSize)` and start zooming from that numeric value. ~5 lines.

### #2 Clicking a page in the sidebar doesn't jump — `[USER #2]`
- **Cause:** [src/components/Sidebar/ThumbnailSidebar.tsx:272](src/components/Sidebar/ThumbnailSidebar.tsx#L272) — `onClick={() => !ctxMenu && scrollToPage(pageNum)}`. `ctxMenu` is a *single* state, so opening a right-click menu on *any* thumbnail disables the click handler on *every* thumbnail until the menu is dismissed. Needs verification: this would only block clicks while a context menu is open; if you experience it without a menu open, there's a second bug. **Action:** before fixing, test by opening a PDF, NOT right-clicking anywhere, then clicking a thumbnail — does it jump?
- **Fix:** `onClick={() => (!ctxMenu || ctxMenu.pageNum === pageNum) && scrollToPage(pageNum)}` (or just drop the `!ctxMenu` guard — the menu auto-dismisses on outside click anyway).

### #3 Left sidebar tab strip is cramped — `[USER #3]`
- **Cause:** 5 tabs (Pages / Annotations / Bookmarks / Files / Layers) rendered horizontally with `flex-1` each. At the default 170 px sidebar width each tab gets ~34 px and the labels truncate.
- **Fix (recommended — vertical icon rail):** Replace the horizontal tab strip with a thin vertical icon rail at the *very* left edge of the sidebar (~36 px wide), one icon per panel with a tooltip on hover. Icons: 📄 Pages, 📝 Annotations, 🔖 Bookmarks, 📎 Files, 🗂 Layers. Preserves real estate for the panel content and matches Acrobat / VS Code conventions.
- **Alt fix (cheaper):** Just swap labels for the same icons in the existing horizontal strip.

### #4 Tools force "save-as new file" before showing the result — `[USER #4]`
- **Cause:** ~10 handlers in [src/App.tsx](src/App.tsx) (`applyWatermark` 347, `applyHeaderFooter` 365, `handleBatesApply` 445, `handleSanitize` 486, `applyResizePages` 504, `applySplitPages` 522, `handleCompressPdf` 396, `handleFlattenSave` 702, `handleRemovePassword` 687, `handleRemoveMetadata` 414, plus `handleOcrStart` 587) all follow the pattern `await save({...}) → invoke('write_file', ...)`. The user is forced to pick a destination before they ever see the result.
- **The fix is a model change**, not a one-line tweak. New pattern, applied uniformly:
  ```ts
  // Before: save dialog → write to disk
  const savePath = await save({...})
  if (savePath) await invoke('write_file', { path: savePath, data: Array.from(result) })

  // After: replace in-place, mark dirty, let Ctrl+S handle saving
  await useDocumentStore.getState().reloadFromBytes(activeTabId, result)
  markDirty(activeTabId, true)
  showToast('Watermark applied. Ctrl+S to save, Ctrl+Z to undo.', 'info')
  ```
- **Caveat:** there's no Ctrl+Z for these page-op-level changes today — undo is per-annotation. So we'd want either:
  - (a) push the pre-op rawBytes onto a per-tab op-history stack so Ctrl+Z reverts, or
  - (b) add an "Undo last operation" button to the toast itself, or
  - (c) close-without-save as the discard path.
- **Scope:** ~10 handlers in App.tsx + a new `pushOpUndo(tabId, prevBytes)` helper in documentStore. ~150 lines of changes.

### #5 OCR fails: tesseract worker network error — `[USER #5]`
- **Cause:** Two-part. tesseract.js v7 by default loads its worker + traineddata from `https://cdn.jsdelivr.net/...` at runtime. PDF BOS's CSP in [index.html:8](index.html#L8) is `worker-src blob: 'self'` — external workers are blocked. So even with internet the worker can't load. (Tauri's own CSP is null per [src-tauri/tauri.conf.json:24](src-tauri/tauri.conf.json#L24); the meta tag is the only enforcer.)
- **Fix:**
  1. After `npm install`, copy the worker + at least `eng.traineddata` into `public/tesseract/`:
     ```bash
     mkdir -p public/tesseract
     cp node_modules/tesseract.js/dist/worker.min.js public/tesseract/
     cp node_modules/tesseract.js-core/tesseract-core-simd.wasm.js public/tesseract/  # if present
     # eng.traineddata: download from https://github.com/tesseract-ocr/tessdata_fast/raw/main/eng.traineddata
     ```
  2. In [src/utils/ocrUtils.ts](src/utils/ocrUtils.ts) change every `createWorker(lang)` to:
     ```ts
     const worker = await createWorker(lang, 1, {
       workerPath: '/tesseract/worker.min.js',
       langPath: '/tesseract/',
       corePath: '/tesseract/',  // for the wasm
     })
     ```
  3. Add a download-once-cache fallback in case a user picks a non-bundled language: tesseract.js can cache to IndexedDB via its `cacheMethod: 'write'` option.
- **Bonus fix on top of OCR:** `handleOcrStart` (App.tsx:587) is the worst offender of #4 — after OCR completes it goes straight to a save dialog with no preview. Should open the result as a new dirty tab.

### #6 Tools dropdown is cut off at bottom — `[USER #6]`
- **Cause:** [src/components/Viewer/Toolbar.tsx:370](src/components/Viewer/Toolbar.tsx#L370) — the dropdown has `absolute top-full left-0` with no `max-height` or `overflow-y`. With ~29 menu items it overflows the viewport.
- **Fix (one line):** `className="... max-h-[70vh] overflow-y-auto"`. Optionally also: position-aware flip — open *up* (`bottom-full mb-1`) when within 200px of viewport bottom.

### #7 No discoverable text-edit / page-rearrange UI — `[USER #7]`
- **Reality:** Rotate / delete / duplicate / extract / insert-blank / insert-from-PDF / crop **already exist** but are buried in the right-click context menu of the thumbnail sidebar. No keyboard shortcuts, no top-level menu entry, no toolbar buttons. Drag-to-reorder works but isn't signposted.
- **Text editing of existing PDF text is genuinely not supported by pdf-lib** (PDFs encode text as glyph runs, not characters). The freetext-overlay tool *can* cover original text and re-type on top of it (the existing "Correct text…" context menu does exactly this), but this is a workaround, not true edit.
- **Fix (visibility):**
  1. Add a "Pages" submenu to the Tools dropdown surfacing rotate / delete / duplicate / extract / insert-blank / insert-from-PDF / split / merge / reorder-via-thumbnails.
  2. Add a small action toolbar above the thumbnail sidebar (rotate-left / rotate-right / delete / insert) for the currently-selected page.
  3. Add keyboard shortcuts: Del = delete page (when a thumbnail is focused), Ctrl+D = duplicate page, Ctrl+] / Ctrl+[ = rotate.
  4. Document text-editing approach explicitly in the welcome screen / shortcuts modal: "To replace text, select it and choose 'Correct text' from the right-click menu — this overlays an editable text box in the same position."

---

## P1 — Critical findings the agents surfaced (not user-reported, latent)

### Drawing tools blocked by AnnotationLayer SVG when annotations exist on a page
- [src/components/Viewer/AnnotationLayer.tsx:465](src/components/Viewer/AnnotationLayer.tsx#L465) — `pointerEvents: activeTool === 'select' ? 'none' : 'all'`. When a drawing tool is active, the SVG overlay captures the click instead of the underlying page, so you can't start a new drawing on a page that already has annotations.
- **Fix:** Set `pointerEvents: 'none'` on the SVG layer for *any* tool that draws on the page (ink/rect/ellipse/line/arrow/redact/polygon/link/note/freetext/image/stamp/signature). Annotation-selection click handling can still work via per-annotation handlers since each annotation `<g>` can opt in to `pointerEvents: 'auto'`.

### Polygon tool uses stale `baseSize` in close-detection
- [src/components/Viewer/PdfViewer.tsx:930-932 + 884-952](src/components/Viewer/PdfViewer.tsx#L930) — the polygon useEffect uses `baseSize` in closures but doesn't list it as a dep. If zoom or page-resize happens between vertex placements, the "close to first vertex" check uses the wrong scale.
- **Fix:** Add `baseSize` to the dep array; or rederive the page rect from `getBoundingClientRect()` at commit time.

### Crop parameter ordering is fragile
- [src/components/Sidebar/ThumbnailSidebar.tsx:200](src/components/Sidebar/ThumbnailSidebar.tsx#L200) — modal collects `(left, top, right, bottom)` then `applyCrop` reorders to `(left, bottom, right, top)` to match `cropPage()`'s signature. The double-reordering is correct today but a single rename in the modal would silently break it.
- **Fix:** Rename `cropPage` parameters to a labeled object `{left, top, right, bottom}` to remove all positional ambiguity.

### `handleSave` has no try/catch — failed saves are silent
- [src/App.tsx:305-330](src/App.tsx#L305) — if `invoke('write_file', ...)` rejects (disk full, permission denied), there's no toast, no error handling, and `isDirty` stays false because the `markDirty(false)` call already ran.
- **Fix:** Wrap in try/catch, on error show a red toast and keep dirty.

### `print_window` invocation has no error handling
- [src/App.tsx:332](src/App.tsx#L332) — bare `invoke('print_window')`. If the print spooler is unavailable or the user cancels at the OS print dialog, no feedback.
- **Fix:** `.catch(e => showToast('Print failed: ' + e, 'error'))`.

### Recovery store can leave stale entries on crash
- [src/utils/recoveryStore.ts](src/utils/recoveryStore.ts) — `clearRecovery()` is called *after* `invoke('write_file')` succeeds. If the Tauri backend crashes mid-write, the recovery entry never clears.
- **Fix:** Clear recovery in a `finally` block of the save flow; on app startup, drop any recovery records older than 7 days.

### CSP duplication confusion
- [src-tauri/tauri.conf.json:24](src-tauri/tauri.conf.json#L24) sets `csp: null`; [index.html:8](index.html#L8) is the actual enforcer. Future devs will assume tauri.conf.json controls CSP and waste an hour.
- **Fix:** Add a comment in tauri.conf.json: `// CSP is managed entirely by index.html meta tag — Tauri does not inject one.`

---

## P2 — Medium-priority correctness/UX

- **Modal ESC handling is inconsistent.** WatermarkModal, CropModal, several others don't bind Escape — only backdrop click closes. Add a single `useModalEscape(onClose)` hook and apply everywhere.
- **Image annotation replace doesn't reset aspect ratio.** [src/components/Viewer/AnnotationLayer.tsx:500](src/components/Viewer/AnnotationLayer.tsx#L500) — replacing an image keeps the old box dimensions, distorting the new image.
- **`get_recent_files` Tauri command is defined but never called.** The "Open Recent" UI doesn't exist yet. Either wire it into the welcome screen / file menu or remove the command.
- **`open_url` Tauri command is defined but never called.** Same situation. Likely intended for help/external links.
- **Drag-drop only accepts `.pdf`** — silently drops dragged image files. Should chain into `imagesToPdf` if all dragged files are images.
- **Auto-save path collision risk** — `{filename}.autosave.pdf` could collide with a user-named file. Move autosaves to `%APPDATA%\PDF BOS\autosave\<uuid>.pdf` keyed by tabId.
- **Form-flatten is a one-way trip with no warning.** Add a confirmation in the flatten modal: "Form fields will become non-interactive."
- **Annotation context menu height is hardcoded** at `items.length * 32 + 8` — breaks if CSS padding changes. Use measured `getBoundingClientRect`.
- **Internal-link destination parsing is fragile** — [src/components/Viewer/NativeLinkLayer.tsx:68-94](src/components/Viewer/NativeLinkLayer.tsx#L68) handles object dests but string-name dests can silently fail. Add error logging.

---

## P3 — Low-priority polish

- DrawingPreview renders 0-area shapes briefly before commit threshold rejects them. Skip render if `w < 2 || h < 2`.
- Polygon preview draws vertex circles even with <3 points placed.
- Stamp dropdown can overflow the right edge of the viewport — add right-aware positioning.
- `InkStroke` typing inconsistency in the few sites that build inline `{ points: [...] }` literals.
- Search highlight z-index is correct (15 vs annotation layer 10) but undocumented.
- Redaction overlap with even-odd fill rule is a footgun (overlapping rects re-expose the underlying pixels). Either prevent overlap in UI or document.
- Link annotation accepts arbitrary URI scheme — could embed `javascript:` URIs. Validate against an allowlist of `http: https: mailto:`.

---

## Dead-code / cleanup

- `get_recent_files` and `open_url` Rust commands have no callers (P2 above).
- 365 modules transformed in build, 1.16 MB main bundle. Consider code-splitting modal components and the OCR/Tesseract path.
- Old `OpenPDF_*` artifacts in `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/` (left over from before rename). Safe to delete via `npm run build` overriding.

---

## Tool reachability matrix (what works today)

All 17 annotation tools have working click handlers, live previews, and correct save paths. The freetext "Correct text…" path is the only built-in approach to text correction. Source: annotation/viewer audit agent.

All 14 page operations exist in `pdfPageOps.ts` and are reachable via the thumbnail right-click context menu (rotate/crop/duplicate/extract/insert/delete) or the Tools dropdown (watermark/header-footer/bates/sanitize/resize/split/compress/merge). Discoverability is the gap, not capability — see [#7](#7-no-discoverable-text-edit--page-rearrange-ui--user-7) above.

26 of 27 tool/save flows correctly create a *separate* output file rather than overwriting the open document. The one exception is `handleOcrSinglePage` which correctly mutates in-place. The user wants this in-place model applied uniformly — see [#4](#4-tools-force-save-as-new-file-before-showing-the-result--user-4).

---

## Recommended order of attack

1. **#5 OCR bundling** — ~30 min. Unblocks a major feature, no architectural risk.
2. **#1 Ctrl+scroll** — ~5 min. Trivial fix, high daily-friction win.
3. **#6 Toolbar dropdown overflow** — ~5 min. Trivial CSS fix.
4. **#2 Sidebar page-click** — ~5 min after manual verification of the actual repro steps.
5. **#3 Sidebar tab rail** — ~30 min. Visual refresh.
6. **P1 Drawing tools blocked by SVG** — ~10 min. Latent bug that will bite next time you test annotations on a PDF that already has them.
7. **#7 Page management discoverability** — ~1-2 hr. Add Tools-menu submenu + thumbnail action toolbar + shortcuts.
8. **#4 Edit-then-save model** — ~2-3 hr. The big one. Affects ~10 handlers, needs op-undo support to be done well.
9. P1/P2 cleanup as time allows.
