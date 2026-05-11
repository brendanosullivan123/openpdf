interface Props {
  onClose: () => void
}

const SECTIONS = [
  {
    title: 'File',
    shortcuts: [
      ['Ctrl+O / Ctrl+T', 'Open file(s) / new tab'],
      ['Ctrl+S', 'Save'],
      ['Ctrl+Shift+S', 'Save As'],
      ['Ctrl+W', 'Close tab'],
      ['Ctrl+P', 'Print'],
    ]
  },
  {
    title: 'View',
    shortcuts: [
      ['Ctrl+\\', 'Toggle sidebar'],
      ['F4', 'Toggle sidebar'],
      ['Ctrl+Shift+N', 'Go to page…'],
      ['Ctrl+F', 'Find in document'],
      ['F3 / Shift+F3', 'Next / previous match'],
      ['Ctrl+ / Ctrl−', 'Zoom in / out'],
      ['Ctrl+1', '100% zoom'],
      ['Ctrl+2', 'Fit width'],
      ['Ctrl+0', 'Fit page'],
      ['Ctrl+L', 'Toggle fullscreen'],
      ['F5', 'Presentation mode (Esc to exit)'],
      ['⟳ button', 'Rotate view (display only)'],
      ['Space+drag / middle-click drag', 'Pan / scroll'],
      ['PgDn / PgUp', 'Next / previous page'],
      ['Ctrl+Home / End', 'First / last page'],
    ]
  },
  {
    title: 'Annotation tools',
    shortcuts: [
      ['Esc / V', 'Select tool'],
      ['H', 'Highlight'],
      ['U', 'Underline'],
      ['S', 'Strikethrough'],
      ['N', 'Sticky note'],
      ['T', 'Text box'],
      ['D', 'Freehand draw'],
      ['R', 'Rectangle'],
      ['E', 'Ellipse'],
      ['O', 'Polygon'],
      ['K', 'Link area'],
      ['L', 'Line'],
      ['A', 'Arrow'],
      ['G', 'Signature'],
      ['X', 'Redact'],
      ['I', 'Insert image'],
      ['B', 'Stamp'],
    ]
  },
  {
    title: 'Editing',
    shortcuts: [
      ['Ctrl+Z', 'Undo'],
      ['Ctrl+Shift+Z', 'Redo'],
      ['Delete / Backspace', 'Delete selected annotation'],
      ['Ctrl+C', 'Copy selected annotation'],
      ['Ctrl+V', 'Paste annotation'],
    ]
  },
  {
    title: 'Other',
    shortcuts: [
      ['?', 'Show this help'],
    ]
  }
]

export function ShortcutsModal({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-200">Keyboard Shortcuts</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {SECTIONS.map((section) => (
            <div key={section.title}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-2">{section.title}</h3>
              <table className="w-full text-xs">
                <tbody>
                  {section.shortcuts.map(([key, desc]) => (
                    <tr key={key} className="border-b border-gray-100 dark:border-gray-700 last:border-0">
                      <td className="py-1 pr-3 font-mono text-blue-700 dark:text-blue-300 whitespace-nowrap">{key}</td>
                      <td className="py-1 text-gray-600 dark:text-gray-300">{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-gray-400 text-center">Press Esc or click outside to close</p>
      </div>
    </div>
  )
}
