import { useCallback, useState } from 'react'
import { explainResult } from '@/services/api'
import { buildExplainContext } from '@/services/aiContext'
import { track } from '@/services/tracking'
import type { ParseResult, CRSCandidate } from '@/types'

interface AiExplainProps {
  result: ParseResult
  selectedCandidate?: CRSCandidate
  onToast?: (message: string, type?: 'success' | 'error') => void
}

export function AiExplain({ result, selectedCandidate, onToast }: AiExplainProps) {
  const [explanation, setExplanation] = useState<string | null>(null)
  const [model, setModel] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleExplain = useCallback(async () => {
    setLoading(true)
    setError(null)
    setExplanation(null)
    track.aiExplain()
    try {
      const context = buildExplainContext(result, selectedCandidate)
      const res = await explainResult(
        context,
        'Explain this CRS detection result in plain language.'
      )
      setExplanation(res.explanation)
      setModel(res.model)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to get explanation'
      setError(msg)
      onToast?.(msg, 'error')
    } finally {
      setLoading(false)
    }
  }, [result, selectedCandidate, onToast])

  return (
    <div className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex items-center gap-2">
        <svg
          className="h-4 w-4 text-blue-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.456-2.456L14.25 6l1.035-.259a3.375 3.375 0 002.456-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z"
          />
        </svg>
        <button
          onClick={handleExplain}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-blue-600 ring-1 ring-blue-200 transition-all hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <>
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
              Explaining…
            </>
          ) : explanation ? (
            'Re-explain'
          ) : (
            'Explain this result'
          )}
        </button>
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          AI narration · no CRS truth
        </span>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {explanation && (
        <div className="animate-fade-in mt-3">
          <p className="text-sm leading-relaxed text-slate-700">{explanation}</p>
          {model && <p className="mt-2 font-mono text-[10px] text-slate-400">model: {model}</p>}
        </div>
      )}
    </div>
  )
}
