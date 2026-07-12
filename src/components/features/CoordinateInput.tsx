import { useCallback, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'

export interface CoordinateInputProps {
  onAnalyze: (input: string) => Promise<void>
  isLoading?: boolean
  error?: string | null
  onToast?: (message: string, type?: 'success' | 'error') => void
}

const coordinateExamples = [
  {
    label: 'WGS84 example',
    value: '-0.1276, 51.5072\n-0.1180, 51.5090\n-0.1410, 51.5155',
  },
  {
    label: 'Projected / UTM example',
    value: '699316, 5710163\n699842, 5710344\n698991, 5710872',
  },
]

export function CoordinateInput({
  onAnalyze,
  isLoading = false,
  error = null,
  onToast,
}: CoordinateInputProps) {
  const [input, setInput] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const pointCount = useMemo(
    () => input.split(/\r?\n/).filter((line) => line.trim().length > 0).length,
    [input]
  )

  const handleInputChange = useCallback((value: string) => {
    setInput(value)
    setLocalError(null)
  }, [])

  const handleExample = useCallback((value: string) => {
    setInput(value)
    setLocalError(null)
  }, [])

  const handleAnalyze = useCallback(async () => {
    if (!input.trim()) {
      const message =
        'Enter at least one coordinate pair before analyzing (for example: -0.1276, 51.5072).'
      setLocalError(message)
      onToast?.(message, 'error')
      return
    }

    try {
      await onAnalyze(input)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not analyze these coordinates.'
      const actionableMessage = `${message} Check that each line contains one numeric pair.`
      setLocalError(actionableMessage)
      onToast?.(actionableMessage, 'error')
    }
  }, [input, onAnalyze, onToast])

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      void handleAnalyze()
    },
    [handleAnalyze]
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        void handleAnalyze()
      }
    },
    [handleAnalyze]
  )

  const displayedError = localError ?? error

  return (
    <section aria-labelledby="coordinate-input-title" className="card rounded-xl p-4 sm:p-6">
      <div className="mb-4">
        <h2
          id="coordinate-input-title"
          className="font-display text-lg tracking-tight text-slate-800"
        >
          Paste coordinates
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Provide coordinate pairs and Projection Finder will analyze their likely CRS.
        </p>
      </div>

      <div className="mb-4 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
        <p className="mb-1 font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
          Accepted formats
        </p>
        <ul className="space-y-1 text-sm text-slate-600">
          <li>One x,y or lon,lat pair per line.</li>
          <li>Use commas, tabs, or whitespace between the two values.</li>
          <li className="text-slate-500">
            Point count is based on non-empty lines; it does not identify a CRS.
          </li>
        </ul>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-sm font-medium text-slate-700">Try an example</p>
        <div className="flex flex-wrap gap-2">
          {coordinateExamples.map((example) => (
            <button
              key={example.label}
              type="button"
              disabled={isLoading}
              onClick={() => handleExample(example.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
            >
              {example.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <label
          htmlFor="coordinate-input"
          className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500"
        >
          Coordinate pairs
        </label>
        <textarea
          id="coordinate-input"
          value={input}
          onChange={(event) => handleInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={6}
          placeholder={'-0.1276, 51.5072\n-0.1180, 51.5090'}
          aria-describedby="coordinate-input-help"
          aria-invalid={displayedError ? 'true' : 'false'}
          disabled={isLoading}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white px-4 py-3 font-mono text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-slate-50"
          spellCheck={false}
        />

        <div
          id="coordinate-input-help"
          className="mt-2 flex flex-col gap-1 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between"
          aria-live="polite"
        >
          <span>
            {pointCount} {pointCount === 1 ? 'point' : 'points'} entered
          </span>
          <span>Use Ctrl/⌘ + Enter to analyze</span>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200"
          >
            <p>{displayedError}</p>
            <p className="mt-1 text-xs text-red-600">
              Check that each line has one numeric pair separated by a comma, tab, or whitespace.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          aria-busy={isLoading}
          className="btn-primary mt-4 inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
        >
          {isLoading ? 'Analyzing coordinates…' : 'Analyze coordinates'}
        </button>
      </form>
    </section>
  )
}
