import { useState, useRef, useEffect } from 'react'

interface Props {
  fileName: string
  isWrong: boolean
  onSubmit: (password: string) => void
  onCancel: () => void
}

export function PasswordDialog({ fileName, isWrong, onSubmit, onCancel }: Props) {
  const [password, setPassword] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (password) onSubmit(password)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-5 w-80 flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Password Required</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 break-all">
          <span className="font-medium">{fileName}</span> is password-protected.
        </p>
        {isWrong && (
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">Incorrect password, try again.</p>
        )}
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!password}
              className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Open
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
