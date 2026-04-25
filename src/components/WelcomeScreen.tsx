interface Props {
  onOpen: () => void
}

export function WelcomeScreen({ onOpen }: Props) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-6 text-gray-500 dark:text-gray-400 select-none">
      <div className="text-6xl">📄</div>
      <h1 className="text-2xl font-semibold text-gray-700 dark:text-gray-300">OpenPDF</h1>
      <p className="text-sm">No ads. No accounts. No telemetry.</p>
      <button
        onClick={onOpen}
        className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium"
      >
        Open PDF
      </button>
      <p className="text-xs">or drag a PDF file here</p>
    </div>
  )
}
