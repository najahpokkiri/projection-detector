import { useCallback, useState } from 'react'
import { submitFeedback } from '@/services/api'
import { track } from '@/services/tracking'

type Category = 'wrong-result' | 'wrong-crs' | 'close-but-not-exact' | 'no-candidates' | 'other'

const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'wrong-result', label: 'Completely wrong' },
  { value: 'wrong-crs', label: 'Detected wrong CRS' },
  { value: 'close-but-not-exact', label: 'Close but not exact' },
  { value: 'no-candidates', label: 'No useful candidates' },
  { value: 'other', label: 'Other issue' },
]

interface ResultFeedbackProps {
  status?: string
  onToast?: (message: string, type?: 'success' | 'error') => void
}

export function ResultFeedback({ status, onToast }: ResultFeedbackProps) {
  const [choice, setChoice] = useState<'up' | 'down' | null>(null)
  const [category, setCategory] = useState<Category>('wrong-result')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  const handleUp = useCallback(async () => {
    setChoice('up')
    setSubmitting(true)
    try {
      await submitFeedback({
        rating: 5,
        category: 'great',
        message: '',
        status,
        source: 'inline',
      })
      track.feedbackCorrect()
      setDone(true)
      onToast?.('Thanks — glad it worked', 'success')
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to send', 'error')
      setChoice(null)
    } finally {
      setSubmitting(false)
    }
  }, [status, onToast])

  const handleDown = useCallback(() => {
    setChoice('down')
  }, [])

  const handleSubmit = useCallback(async () => {
    setSubmitting(true)
    try {
      await submitFeedback({
        rating: 2,
        category,
        message: message.trim(),
        status,
        source: 'inline',
      })
      track.feedbackWrong()
      setDone(true)
      onToast?.('Thanks — we will look into it', 'success')
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to send', 'error')
    } finally {
      setSubmitting(false)
    }
  }, [category, message, status, onToast])

  if (done) {
    return (
      <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-50 px-4 py-2.5 text-sm text-slate-500">
        <svg
          className="h-4 w-4 flex-shrink-0 text-green-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
        Thanks for the feedback
      </div>
    )
  }

  if (choice === 'up' && submitting) {
    return (
      <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
        <svg className="h-4 w-4 animate-spin text-slate-400" fill="none" viewBox="0 0 24 24">
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
        Sending…
      </div>
    )
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <p className="mb-2 font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
        Was this detection correct?
      </p>

      {choice !== 'down' ? (
        <div className="flex items-center gap-3">
          <button
            onClick={handleUp}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-600 disabled:opacity-40"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6.633 10.5c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75A2.25 2.25 0 0116.5 4.5c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.007 0 1.925.575 2.243 1.523.286.848.286 1.773.0 2.622l-1.35 4.003a4.5 4.5 0 01-4.25 3.067H10.5a4.5 4.5 0 01-3.18-1.314l-1.06-1.06a4.5 4.5 0 010-6.364l.55-.55a.75.75 0 01.523-.22h.3z"
              />
            </svg>
            Yes
          </button>
          <button
            onClick={handleDown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M18 9.75a9.041 9.041 0 00-2.861-2.4c-.723-.384-1.35-.956-1.653-1.715a4.498 4.498 0 01-.322-1.672V3a.75.75 0 00-.75-.75 2.25 2.25 0 00-2.25 2.25c0 1.152.26 2.243.723 3.218.266.558-.107 1.282-.725 1.282H4.5c-1.007 0-1.925.575-2.243 1.523a6.744 6.744 0 000 2.622l1.35 4.003a4.5 4.5 0 004.25 3.067H12a4.5 4.5 0 003.18-1.314l1.06-1.06a4.5 4.5 0 000-6.364l-.55-.55a.75.75 0 00-.523-.22H15"
              />
            </svg>
            No
          </button>
        </div>
      ) : (
        <div className="animate-fade-in space-y-2.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="What went wrong? (optional)"
            className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="btn-primary inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? 'Sending…' : 'Send'}
            </button>
            <button
              onClick={() => setChoice(null)}
              className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:text-slate-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
