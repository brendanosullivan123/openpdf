# PDF Editor & Reader — Product Specification

**Project codename:** OpenPDF (placeholder)
**Owner:** Brendan O'Sullivan
**Target users:** Single user (self), desktop
**Primary platform:** Windows 10/11 (macOS and Linux as stretch)
**Core principle:** No ads. No paywalls. No telemetry. No account required. No feature behind a subscription.

---

## 1. Product Vision

Build a desktop PDF editor and reader that covers roughly 80% of what Adobe Acrobat Pro does for a typical knowledge worker (reading, marking up, filling forms, signing, merging, splitting, rotating, and light editing) without any of the monetization friction. This is a personal tool, not a commercial product, so the build prioritizes working features over polish, and MIT/Apache licensed libraries over GPL/AGPL ones (so you keep full flexibility later).

### Success criteria

- Open any PDF up to 500 pages or 200 MB in under 3 seconds
- Annotate, save, and reopen the file without corruption
- Merge, split, rotate, and reorder pages reliably
- Fill standard PDF forms and flatten them
- Apply a drawn or image-based signature
- Run entirely offline, no sign-in, no update nagware

---

## 2. Competitive Landscape (feature baseline)

| Product | What's good | What we take | What we ignore |
|---|---|---|---|
| Adobe Acrobat Pro DC | Gold standard for features, comments, forms, signatures, OCR | Feature set and keyboard shortcuts | Subscription, cloud lock-in, Creative Cloud launcher, telemetry |
| Foxit PDF Editor | Fast, lightweight, good UI | UI density, tabbed interface | Paywall on edit features |
| Nitro PDF Pro | Clean Office-style ribbon | Ribbon organization reference | One-time license but still paid |
| PDF-XChange Editor | Extremely fast, deep feature set on Windows | Performance benchmarks, annotation toolset | Watermarks on free tier |
| Sumatra PDF | Minimal, instant open, MuPDF based | Startup speed, minimal chrome mode | No editing at all |
| Xodo / PDFgear | Free but ad-supported or freemium | Feature ideas | Ads, cloud sync requirements |
| Preview (macOS) | Simple, integrated, handles 80% of casual use | Simplicity of annotation UX | macOS-only, limited forms |

**Net takeaway:** The target is "Acrobat Pro feature breadth, Sumatra launch speed, Foxit UI density, zero monetization."

---

## 3. User Personas and Use Cases

Single persona: me (Brendan).

Primary use cases, in order of frequency:

1. **Read a contract or investor memo** — open, scroll, zoom, search, copy text.
2. **Mark up a document for a counterparty** — highlight, comment, strikethrough, free-text callouts, then save.
3. **Assemble a deck or data room bundle** — merge several PDFs, reorder, delete pages, export as single file.
4. **Fill and sign an agreement** — fill AcroForm fields, apply signature image or drawn signature, flatten, save.
5. **Extract specific pages** — split a long document, save selected pages as a new file.
6. **Redact before sharing** — cover sensitive text so it is not recoverable.
7. **Convert Word or images to PDF, and PDF to image** — quick in/out conversions without a web tool.
8. **OCR a scanned PDF** — make a scanned document searchable and selectable.

---

## 4. Functional Requirements

Priority scale: P0 (required for MVP), P1 (required for v1.0), P2 (nice to have), P3 (future).

### 4.1 File operations

| ID | Feature | Priority |
|---|---|---|
| F-001 | Open PDF from disk (file dialog and drag-drop) | P0 |
| F-002 | Open recently used PDFs (last 10) | P0 |
| F-003 | Save and Save As, preserving PDF validity | P0 |
| F-004 | Close document, close all | P0 |
| F-005 | Open multiple PDFs in tabs within one window | P0 |
| F-006 | Handle password-protected PDFs (prompt for password) | P1 |
| F-007 | File association with .pdf extension on Windows | P1 |
| F-008 | Export document (see conversion section) | P1 |
| F-009 | Print with full print dialog and page range | P0 |
| F-010 | Auto-recover unsaved changes on crash | P2 |

### 4.2 Viewing and navigation

| ID | Feature | Priority |
|---|---|---|
| V-001 | Continuous scroll, single page, two-up (facing), two-up continuous views | P0 |
| V-002 | Zoom in/out, fit width, fit page, actual size, custom % | P0 |
| V-003 | Go to page number, next/prev page, first/last page | P0 |
| V-004 | Thumbnail sidebar with click-to-jump and drag-to-reorder | P0 |
| V-005 | Bookmarks/Outlines sidebar (PDF table of contents) | P0 |
| V-006 | Full-text search with match highlighting, next/prev match | P0 |
| V-007 | Rotate view (not the file) 90/180/270 | P1 |
| V-008 | Dark mode / light mode / sepia reading mode | P1 |
| V-009 | Fullscreen / presentation mode | P1 |
| V-010 | Attachments pane (PDFs can embed files) | P2 |
| V-011 | Layers pane (OCG support) | P3 |
| V-012 | Pinch-to-zoom and two-finger pan (on touch devices) | P2 |

### 4.3 Annotation

| ID | Feature | Priority |
|---|---|---|
| A-001 | Text selection with Copy to clipboard | P0 |
| A-002 | Highlight selected text with color picker | P0 |
| A-003 | Underline selected text | P0 |
| A-004 | Strikethrough selected text | P0 |
| A-005 | Sticky note / comment on a point or selection | P0 |
| A-006 | Free-text callout box (add text anywhere) | P0 |
| A-007 | Freehand pen / ink annotation with color and width | P1 |
| A-008 | Shapes: rectangle, circle/ellipse, arrow, line, polygon | P1 |
| A-009 | Stamps: Approved, Draft, Confidential, Reviewed, custom | P1 |
| A-010 | Comment panel listing all annotations with jump-to | P1 |
| A-011 | Edit, move, resize, recolor existing annotations | P0 |
| A-012 | Delete annotations, undo/redo | P0 |
| A-013 | Flatten annotations into page content (option on save) | P1 |

### 4.4 Page manipulation

| ID | Feature | Priority |
|---|---|---|
| P-001 | Rotate pages (not view) 90/180/270, save rotation | P0 |
| P-002 | Delete pages | P0 |
| P-003 | Reorder pages via thumbnail drag | P0 |
| P-004 | Insert blank page at position | P0 |
| P-005 | Insert pages from another PDF | P0 |
| P-006 | Extract pages to a new PDF | P0 |
| P-007 | Split document (by page count, ranges, or every N pages) | P0 |
| P-008 | Merge multiple PDFs into one (reorder before merge) | P0 |
| P-009 | Crop pages | P2 |
| P-010 | Resize pages to standard size (Letter, A4, etc.) | P2 |

### 4.5 Content editing

| ID | Feature | Priority |
|---|---|---|
| E-001 | Add text layer on top of page (text box) | P0 |
| E-002 | Edit existing text content in place | P2 |
| E-003 | Add image to a page (place, move, resize) | P1 |
| E-004 | Replace existing image | P2 |
| E-005 | Add hyperlink to selected area or text | P1 |
| E-006 | Add watermark (text or image, all pages or range) | P1 |
| E-007 | Add header and footer (page numbers, dates, text) | P1 |
| E-008 | Add Bates numbering | P3 |

### 4.6 Forms

| ID | Feature | Priority |
|---|---|---|
| FM-001 | Render and fill AcroForm fields (text, checkbox, radio, dropdown, list, signature) | P0 |
| FM-002 | Save filled form values in the PDF | P0 |
| FM-003 | Reset form to defaults | P1 |
| FM-004 | Import/export form data (FDF or XFDF) | P2 |
| FM-005 | Flatten form (fields become non-editable content) | P1 |
| FM-006 | Create new form fields (drag tool to place) | P3 |
| FM-007 | XFA form rendering (Adobe LiveCycle) | P3 — rare, complex, skip |

### 4.7 Signatures

| ID | Feature | Priority |
|---|---|---|
| S-001 | Apply image signature (PNG with transparency) | P0 |
| S-002 | Draw signature with mouse/trackpad/stylus | P0 |
| S-003 | Type signature with cursive font | P1 |
| S-004 | Save signatures to a local library for reuse | P1 |
| S-005 | Place initials and date stamps | P1 |
| S-006 | Cryptographic signature (PKCS#7) with local cert | P3 — optional, complex |

### 4.8 Security

| ID | Feature | Priority |
|---|---|---|
| SEC-001 | Open AES-128 and AES-256 encrypted PDFs with password | P1 |
| SEC-002 | Add password protection to a PDF | P1 |
| SEC-003 | Remove password from a PDF (when known) | P1 |
| SEC-004 | Redaction: black-out text/region so underlying content is removed, not just covered | P1 |
| SEC-005 | Remove metadata (author, title, software) | P1 |
| SEC-006 | Remove hidden content (comments, form data, attachments) on export | P2 |

### 4.9 OCR

| ID | Feature | Priority |
|---|---|---|
| OCR-001 | Detect scanned / image-only PDF and offer OCR | P1 |
| OCR-002 | OCR full document, produce searchable PDF | P1 |
| OCR-003 | Language selection (English default, multi-language later) | P1 |
| OCR-004 | OCR preview and re-run per page | P2 |

### 4.10 Conversion

| ID | Feature | Priority |
|---|---|---|
| C-001 | Export PDF pages as PNG or JPG (per page or all) | P0 |
| C-002 | Export full text to .txt | P0 |
| C-003 | Combine images (PNG/JPG) into a PDF | P1 |
| C-004 | Print Word/Excel/PowerPoint to PDF via Windows print spooler | P1 |
| C-005 | Export PDF to Word (.docx) with reasonable layout fidelity | P2 |
| C-006 | Export PDF to Excel (.xlsx) for table-heavy pages | P3 |
| C-007 | Export PDF to HTML | P3 |

---

## 5. Non-Functional Requirements

- **Performance**
  - Cold launch under 1.5 seconds
  - 100 MB PDF opens and renders first page under 3 seconds
  - Scroll at 60 fps on a mid-range laptop
  - Search across 500 pages completes under 2 seconds
  - Memory usage stays under 1 GB for typical documents, under 3 GB for extreme cases
- **Reliability**
  - No data loss on save — always write to temp file, then atomic rename
  - Auto-save every 60 seconds to a recovery file
  - Crash recovery offers to reopen last session
- **Privacy**
  - No network calls whatsoever by default
  - No telemetry, no analytics, no crash reporting to third parties
  - Local-only storage of recents, preferences, signature library
- **Licensing**
  - App itself MIT licensed (your choice, but keeps it simple)
  - All bundled libraries permissive (MIT, Apache 2.0, BSD). Avoid GPL and AGPL libraries in the distribution — see section 11.
- **Platforms**
  - Windows 10 and 11 (primary, x64 and ARM64)
  - macOS (stretch goal, Intel and Apple Silicon)
  - Linux (stretch goal, Ubuntu 22.04+)

---

## 6. Recommended Technical Architecture

Two viable stacks. Pick one at the outset and do not mix.

### 6.1 Stack A — Electron + TypeScript (recommended for Claude Code)

**Why this one:** Largest ecosystem, best documentation, Claude Code has the most training signal on Electron and React patterns. Cross-platform for free. Heavier install footprint (150 MB-ish) is fine for a personal tool.

- **Shell:** Electron (Chromium + Node.js)
- **UI framework:** React 18 with TypeScript
- **Styling:** Tailwind CSS
- **State management:** Zustand (simple, no boilerplate) or Redux Toolkit
- **PDF rendering:** PDF.js (Mozilla, Apache 2.0) — renders PDFs to HTML5 canvas
- **PDF editing:** pdf-lib (MIT) — create, modify, merge, split, fill forms, draw on PDFs
- **Low-level PDF ops:** hummus-recipe or muhammara (fork of HummusJS), or shell out to qpdf (permissive) for structural tasks
- **OCR:** Tesseract.js (Apache 2.0), or bundle tesseract binary and shell out
- **Image handling:** sharp (npm) for image conversion
- **Packaging:** electron-builder (produces .exe installer, NSIS or MSI)
- **Bundler:** Vite

### 6.2 Stack B — Tauri + Rust + TypeScript (lighter, more work)

**Why consider it:** Binary size under 20 MB, better performance, no Chromium bundled. Downside: Rust backend means Claude Code has less room to iterate quickly, and some PDF libraries are less mature in the Rust ecosystem.

- **Shell:** Tauri 2.x
- **Backend:** Rust
- **PDF library (Rust):** lopdf (MIT) for structural edits, pdfium-render for rendering (bindings to Google's pdfium)
- **UI:** React + TypeScript (same as Stack A)
- **OCR:** tesseract-rs bindings or shell out

**Recommendation:** Start with Stack A. You can always rebuild in Rust later if performance demands it.

### 6.3 Process architecture (Electron)

```
main process (Node.js)
  ├── window management
  ├── file I/O (fs, native dialogs)
  ├── print
  ├── heavy PDF operations via pdf-lib (merge, split, encrypt)
  └── IPC bridge to renderer

renderer process (Chromium)
  ├── React UI
  ├── PDF.js viewer (rendering, text layer, annotation layer)
  ├── user interactions
  └── IPC calls to main for file ops

worker process(es)
  ├── OCR via Tesseract.js (off main thread)
  └── Heavy PDF transformations
```

### 6.4 Recommended project structure

```
openpdf/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── electron-builder.yml
├── src/
│   ├── main/                    # Electron main process
│   │   ├── index.ts             # app entry
│   │   ├── ipc/                 # IPC handlers
│   │   │   ├── file-handlers.ts
│   │   │   ├── pdf-handlers.ts
│   │   │   └── print-handlers.ts
│   │   ├── services/
│   │   │   ├── pdf-service.ts   # pdf-lib operations
│   │   │   ├── ocr-service.ts
│   │   │   └── recent-files.ts
│   │   └── menu.ts
│   ├── preload/
│   │   └── index.ts             # contextBridge API
│   ├── renderer/                # React app
│   │   ├── index.html
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── Viewer/
│   │   │   │   ├── PdfCanvas.tsx
│   │   │   │   ├── TextLayer.tsx
│   │   │   │   ├── AnnotationLayer.tsx
│   │   │   │   └── Toolbar.tsx
│   │   │   ├── Sidebar/
│   │   │   │   ├── Thumbnails.tsx
│   │   │   │   ├── Bookmarks.tsx
│   │   │   │   └── Comments.tsx
│   │   │   ├── Tabs/
│   │   │   ├── Tools/
│   │   │   │   ├── HighlightTool.tsx
│   │   │   │   ├── InkTool.tsx
│   │   │   │   ├── SignatureTool.tsx
│   │   │   │   └── FormFiller.tsx
│   │   │   └── Dialogs/
│   │   │       ├── MergeDialog.tsx
│   │   │       ├── SplitDialog.tsx
│   │   │       └── PasswordDialog.tsx
│   │   ├── stores/              # Zustand stores
│   │   │   ├── documentStore.ts
│   │   │   ├── uiStore.ts
│   │   │   └── annotationStore.ts
│   │   ├── hooks/
│   │   └── utils/
│   └── shared/
│       └── types.ts             # shared TS types between main/renderer
├── resources/
│   ├── icons/
│   └── stamps/
├── tests/
└── CLAUDE.md                    # instructions for Claude Code
```

---

## 7. File Format Support

- PDF 1.0 through PDF 2.0 (ISO 32000-2)
- Linearized (fast web view) PDFs
- Encrypted: RC4 40/128, AES-128, AES-256
- Forms: AcroForm (full support); XFA (not supported, show warning)
- Embedded fonts: Type 1, TrueType, OpenType, CID
- Attachments (read, extract, add)
- PDF/A-1, PDF/A-2, PDF/A-3 (open and preserve, do not validate)
- Digital signatures: display validity status on open (P2)
- JavaScript in PDF: **disabled by default** for security

---

## 8. UI and UX Specification

### 8.1 Layout

```
┌────────────────────────────────────────────────────────────────┐
│ ≡ File  Edit  View  Tools  Window   [doc1.pdf] [doc2.pdf]  ✕  │  Title bar + tabs
├────────────────────────────────────────────────────────────────┤
│ 📂 💾 ⎙ | ↶ ↷ | 🔍 Q___  | 🖍 ✎ 📝 ⌨ 🖊 | 🔲 ▭ → | 🅰 ⋯     │  Toolbar (grouped)
├──────┬─────────────────────────────────────────┬──────────────┤
│      │                                         │              │
│ [📄] │                                         │ Properties   │
│ [📄] │          PDF page canvas                │ panel        │
│ [📄] │                                         │ (context-    │
│ [📄] │                                         │  sensitive)  │
│      │                                         │              │
│ thumb│                                         │ or collapsed │
│  nails│                                        │              │
├──────┴─────────────────────────────────────────┴──────────────┤
│ Page 3 of 42   |   100%   |   Filter 8.5x11   |  Modified     │  Status bar
└────────────────────────────────────────────────────────────────┘
```

### 8.2 Toolbar groups (left to right)

1. **File:** Open, Save, Print
2. **History:** Undo, Redo
3. **Search:** find box with count
4. **Annotate:** Highlight, Underline, Strikethrough, Note, Text, Ink, Signature
5. **Draw:** Rectangle, Ellipse, Line, Arrow
6. **Pages:** Rotate, Delete, Insert
7. **Tools menu:** Merge, Split, OCR, Redact, Watermark, Compress

### 8.3 Sidebars

- **Left sidebar (toggleable tabs):** Thumbnails, Bookmarks/Outline, Attachments, Comments list
- **Right sidebar (contextual):** Properties of selected annotation, form field details, or hidden when nothing is selected

### 8.4 Dark mode

Three modes selectable from View menu: Light, Dark, Sepia. Dark mode inverts UI chrome and applies a neutral dark background around pages. Page content is not inverted by default (option to invert for reading).

### 8.5 Keyboard shortcuts (Adobe-compatible where possible)

| Action | Shortcut |
|---|---|
| Open | Ctrl+O |
| Save | Ctrl+S |
| Save As | Ctrl+Shift+S |
| Close tab | Ctrl+W |
| Print | Ctrl+P |
| Undo / Redo | Ctrl+Z / Ctrl+Shift+Z |
| Find | Ctrl+F |
| Find next / prev | F3 / Shift+F3 |
| Next / prev page | PgDn / PgUp |
| First / last page | Ctrl+Home / Ctrl+End |
| Go to page | Ctrl+Shift+N |
| Zoom in / out | Ctrl++ / Ctrl+- |
| Fit width | Ctrl+2 |
| Fit page | Ctrl+0 |
| Actual size | Ctrl+1 |
| Rotate view right / left | Ctrl+Shift+Plus / Ctrl+Shift+Minus |
| Fullscreen | Ctrl+L |
| Highlight selected text | Ctrl+H (or toolbar) |
| Hand tool | H |
| Select tool | V |
| New tab | Ctrl+T |
| Toggle thumbnail sidebar | F4 |

### 8.6 Interaction details

- Drag and drop PDFs onto the window to open, onto the thumbnail pane to insert pages, onto the tab bar to open as new tab.
- Right-click on text: Copy, Highlight, Underline, Strikethrough, Add Note, Search web (optional, disabled by default for privacy).
- Right-click on thumbnail: Delete, Rotate, Extract, Insert Before, Insert After, Properties.
- Middle-click drag or Space+drag to pan.
- Ctrl+mouse wheel to zoom around cursor.

---

## 9. Data Model

### 9.1 Document state (in memory)

```typescript
interface OpenDocument {
  id: string;                  // uuid
  filePath: string | null;     // null for unsaved
  originalBytes: Uint8Array;   // for diff/compare
  currentDoc: PDFDocument;     // pdf-lib instance
  viewerDoc: PDFDocumentProxy; // PDF.js instance
  isDirty: boolean;
  annotations: Annotation[];
  pageOrder: number[];         // for reorder preview
  rotations: Record<number, 0 | 90 | 180 | 270>;
  passwordProtected: boolean;
  formData: Record<string, FormFieldValue>;
  recentSearches: string[];
}

interface Annotation {
  id: string;
  type: 'highlight' | 'underline' | 'strikethrough' | 'note'
      | 'text' | 'ink' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'stamp' | 'signature';
  pageIndex: number;
  rect: { x: number; y: number; w: number; h: number };
  color: string;        // hex
  opacity: number;      // 0..1
  contents?: string;    // for notes / text
  points?: number[][];  // for ink
  author: string;
  createdAt: string;    // ISO
  modifiedAt: string;
}
```

### 9.2 Persisted user data (local, no cloud)

Stored in the OS user data directory (`%APPDATA%/OpenPDF/` on Windows):

- `preferences.json` — theme, default zoom, default annotation color, last sidebar state
- `recents.json` — last 20 files with paths and last-opened timestamp
- `signatures/` — PNGs of saved signatures
- `stamps/` — custom stamp images

---

## 10. Implementation Roadmap

Six phases, each ending in a working, shippable-to-yourself build.

### Phase 1 — Viewer MVP (goal: replace Chrome for reading PDFs)

- Electron + React + Vite scaffold, TypeScript strict mode
- File open/close/recent, drag and drop
- PDF.js rendering with continuous scroll and single page mode
- Zoom: fit width, fit page, actual, custom %
- Search with highlight
- Thumbnail sidebar
- Print via Electron's built-in print
- Dark mode
- Keyboard shortcuts for navigation

**Definition of done:** You use this daily instead of Edge/Chrome for reading PDFs for one full week without frustration.

### Phase 2 — Annotations

- Text selection and copy
- Highlight, underline, strikethrough
- Sticky notes
- Free-text callouts
- Freehand ink
- Rectangle, ellipse, line, arrow shapes
- Annotation sidebar with list of comments
- Save annotations back to PDF (pdf-lib writes them as standard PDF annots)
- Undo/redo stack

**Definition of done:** You mark up an investor memo and send it out, and the recipient sees your annotations correctly in Adobe and Chrome.

### Phase 3 — Page operations

- Rotate, delete, reorder, insert blank, insert from another PDF
- Extract selected pages to new file
- Split (by ranges or every N pages)
- Merge multiple files with reorder dialog
- Crop tool

**Definition of done:** You assemble a 50-page data-room bundle from five source PDFs in under 5 minutes.

### Phase 4 — Forms and signatures

- Detect and render AcroForm fields
- Fill all field types, save, flatten option
- Signature pad with draw, image upload, and type-with-font options
- Save signature to library, apply with one click
- Initials and date stamps

**Definition of done:** You fill and sign a standard agreement without leaving the app.

### Phase 5 — Security, OCR, conversion

- Password add/remove
- Redaction (true removal, not black-box overlay)
- Metadata scrub
- Tesseract.js OCR with searchable-PDF output
- Export pages to PNG/JPG
- Combine images to PDF
- Export text to .txt

**Definition of done:** You OCR a scanned contract and redact a counterparty's sensitive figures before sharing.

### Phase 6 — Polish and edge cases

- Encrypted file handling with password prompt
- Auto-save and crash recovery
- File association with .pdf on Windows
- Fullscreen / presentation mode
- Watermark, header/footer
- Accessibility pass: keyboard-only operation, screen reader basic support
- Performance: lazy render pages outside viewport, virtual thumbnail list

---

## 11. Libraries and Dependencies (vetted)

### 11.1 Core — permissive licenses only

| Library | Purpose | License | Notes |
|---|---|---|---|
| electron | App shell | MIT | — |
| react, react-dom | UI | MIT | — |
| typescript | Types | Apache 2.0 | — |
| vite | Bundler | MIT | — |
| tailwindcss | Styling | MIT | — |
| zustand | State | MIT | — |
| pdfjs-dist | Rendering | Apache 2.0 | Mozilla |
| pdf-lib | Editing | MIT | Pure JS, no native deps |
| tesseract.js | OCR | Apache 2.0 | Bundle language data separately |
| sharp | Image ops | Apache 2.0 | Native, works fine |
| uuid | IDs | MIT | — |
| zod | Runtime validation | MIT | For settings files |
| electron-builder | Packaging | MIT | — |

### 11.2 Optional / stretch

| Library | Purpose | License | Warning |
|---|---|---|---|
| qpdf (binary) | Structural PDF fixes, linearize | Apache 2.0 | Shell out to CLI |
| pdfium (binary) | Alternative renderer | BSD-3 | More complex integration |
| hummus / muhammara | Low-level PDF writing | Apache 2.0 | Native deps, build headaches on Windows |

### 11.3 Avoid

- **MuPDF** — AGPL unless you pay Artifex. Skip.
- **Ghostscript** — AGPL. Skip for bundling.
- **iText 7** — AGPL. Skip.
- **PDFTron / Apryse** — Commercial.

If something is missing from pdf-lib that you need, the fallback is shelling out to **qpdf** (permissive) for structural operations, and using **PDF.js** rendering plus a custom write path for anything pdf-lib cannot do.

---

## 12. Build and Distribution

- `npm run dev` — runs Vite dev server + Electron with hot reload
- `npm run build` — builds renderer and main to `dist/`
- `npm run package` — runs electron-builder, outputs:
  - `OpenPDF-Setup-x.y.z.exe` (NSIS installer)
  - `OpenPDF-x.y.z.msi` (MSI for sideloading)
  - Optional `.dmg` and `.AppImage` for macOS / Linux
- No code signing needed for personal use; Windows SmartScreen will warn on first run, which is acceptable.
- No auto-updater. Manual replacement of the installer is fine.

---

## 13. Testing Strategy

- **Unit tests (Vitest):** pdf-service operations (merge, split, rotate) against a test corpus.
- **Integration tests:** open sample PDFs of varying complexity (text-heavy, scanned, form, encrypted, 1000-page stress) and verify metrics.
- **Manual test corpus:** maintain a `tests/fixtures/` folder with 10-15 PDFs covering edge cases. Claude Code should be instructed to run against this corpus whenever touching render or write paths.
- **End-to-end:** Playwright for Electron — open, annotate, save, reopen, verify annotations persist.

Sample edge-case corpus to collect:

1. Simple text PDF (Lorem ipsum, 10 pages)
2. Scanned image-only PDF (40 pages)
3. Form-heavy PDF (W-9, IRS forms are good public samples)
4. Encrypted PDF (AES-256)
5. Large PDF (500+ pages, 50 MB+)
6. PDF with embedded attachments
7. PDF with digital signature
8. PDF with non-Latin scripts (CJK, Arabic, Cyrillic)
9. PDF with complex graphics (CAD drawing export)
10. Malformed PDF (recovered from a broken source)

---

## 14. Accessibility

- Keyboard-only operation for all P0 features
- Screen-reader-friendly labels on all toolbar buttons and controls (aria-label)
- High-contrast mode support
- Respect OS reduced-motion setting for scroll animations
- Font size adjustable for UI chrome (not just PDF content)

---

## 15. Privacy and Security Posture

- Zero outbound network requests in default build. Verify with Wireshark at end of each phase.
- PDF JavaScript disabled by default. Setting to enable per-document with warning.
- Embedded file attachments are never auto-executed; user must explicitly export.
- External links in PDFs show a confirmation dialog before opening in default browser.
- Downloaded updates (if ever added) should be signed and verified; for personal use, skip entirely.

---

## 16. Out of Scope (explicitly)

- Cloud sync, accounts, sharing, collaboration
- Mobile apps
- E-signature services integration (DocuSign, etc.)
- PDF creation from scratch as a design tool
- XFA form support (Adobe LiveCycle forms; extremely rare in modern PDFs)
- OCR languages beyond the ones you actively need (start English-only)
- PDF/A validation / conformance certification
- Cryptographic digital signatures in v1 (can add later)

---

## 17. How to Use This Spec with Claude Code

1. Create a new project folder, e.g. `~/OneDrive/Work/Projects/openpdf/`.
2. Save this spec as `SPEC.md` in that folder.
3. Create a `CLAUDE.md` in the same folder with the following contents (Claude Code reads this automatically on each session):

```markdown
# CLAUDE.md

This project follows `SPEC.md` in this folder. Read SPEC.md before making decisions.

## Working agreements
- Target: Windows desktop PDF editor, Electron + React + TypeScript (Stack A in SPEC.md section 6.1).
- Use only libraries listed in SPEC.md section 11.1 or 11.2. Never add AGPL or GPL dependencies.
- Build phase by phase per SPEC.md section 10. Do not jump ahead.
- All PDF write paths must round-trip: open → modify → save → reopen → verify no data loss.
- No network calls, no telemetry, no analytics in any code path.
- I am non-technical. Explain changes in plain English before writing code. Ask before running shell commands that install anything.

## Current phase
Phase 1 — Viewer MVP. Do not implement Phase 2+ features until I confirm Phase 1 is done.

## How I work
- I prefer step-by-step instructions with exact commands for Windows PowerShell.
- Show me what you plan to do before you do it. Use Plan Mode.
- When something is ambiguous, ask me a single specific question rather than guessing.
```

4. Open a terminal in that folder and run `claude` to start Claude Code.
5. First prompt to Claude Code:

> Read SPEC.md and CLAUDE.md. Then propose a step-by-step plan to complete Phase 1 (Viewer MVP). Do not start coding yet. I want to review the plan first.

6. Work through Phase 1 in small, reviewable steps. Commit to git after each working feature.
7. When Phase 1 is complete and you have used the app for a week, edit `CLAUDE.md` to advance the current phase, and start again.

---

## 18. Appendix — Key PDF Concepts Worth Knowing

A short glossary so the spec and Claude Code's output make sense:

- **AcroForm** — the standard PDF form system. Fields are dictionary objects attached to pages. Widely supported.
- **XFA** — Adobe's XML-based form format. Largely deprecated. Ignore unless needed.
- **Annotation** — a markup layer object attached to a page. Highlights, notes, signatures, and form widgets are all annotations under the hood.
- **Flatten** — merge annotations or form field values into the page's content stream so they become un-editable image/text.
- **Linearization** — reordering a PDF's internal objects so a viewer can show page 1 while the rest is still downloading. Nice-to-have on save.
- **PDF/A** — an archival subset of PDF with strict embedding rules (fonts, colors). Relevant for legal/regulated contexts.
- **OCG (Optional Content Group)** — layers in a PDF, used by CAD and map exports.
- **XRef / XRef stream** — the internal table that maps object IDs to byte offsets. pdf-lib handles this; do not touch it manually.
- **Content stream** — the sequence of drawing instructions (text, shapes, images) on a page.
- **Incremental save** — appending updates to the end of the file rather than rewriting. Preserves signatures and history. Your Save should support this as an option.

---

*End of spec. Revise as you hit real constraints during build.*
