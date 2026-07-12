import { useCallback, useState } from 'react'
import { clsx } from 'clsx'
import { submitFeedback } from '@/services/api'

type Category = 'great' | 'wrong-result' | 'bug' | 'feature-request' | 'other'

const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'great', label: 'Great result' },
  { value: 'wrong-result', label: 'Wrong result' },
  { value: 'bug', label: 'Bug / error' },
  { value: 'feature-request', label: 'Feature request' },
  { value: 'other', label: 'Other' },
]

interface FeedbackPanelProps {
  status?: string
  onToast?: (message: string, type?: 'success' | 'error') => void
}

export function FeedbackPanel({ status, onToast }: FeedbackPanelProps) {
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [category, setCategory] = useState<Category>('great')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  const reset = useCallback(() => {
    setRating(0)
    setHover(0)
    setCategory('great')
    setMessage('')
    setEmail('')
    setDone(false)
  }, [])

  const handleClose = useCallback(() => {
    setOpen(false)
    reset()
  }, [reset])

  const handleSubmit = useCallback(async () => {
    if (rating < 1 || rating > 5) {
      onToast?.('Please pick a rating from 1 to 5', 'error')
      return
    }
    if (message.trim().length === 0 && category !== 'great') {
      onToast?.('Please add a short message', 'error')
      return
    }
    setSubmitting(true)
    try {
      await submitFeedback({
        rating,
        category,
        message: message.trim(),
        email: email.trim() || undefined,
        status,
        source: 'panel',
      })
      setDone(true)
      onToast?.('Feedback sent — thank you', 'success')
      setTimeout(() => handleClose(), 1400)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send feedback'
      onToast?.(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }, [rating, category, message, email, status, onToast, handleClose])

  return (
    <>
      {/* Floating trigger button */}
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        title="Send feedback"
        aria-label="Send feedback"
      >
        <svg
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M7.5 8.25h9m-9 3H12m-9.75 1.51a9 9 0 1119.5 0c0 1.97-.7 3.78-1.86 5.2L21 21l-2.99-.6a9.02 9.02 0 01-4.76-1.35M4.5 12.75c0 .17.01.34.03.5"
          />
        </svg>
      </button>

      {/* Modal */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={handleClose}
        >
          <div
            className="animate-fade-in w-full max-w-md rounded-xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {done ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
                  <svg
                    className="h-7 w-7"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                </div>
                <p className="font-display text-lg text-slate-800">Thanks for the feedback</p>
              </div>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-display text-lg tracking-tight text-slate-800">Feedback</h3>
                  <button
                    onClick={handleClose}
                    className="text-slate-400 transition-colors hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    aria-label="Close"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Rating */}
                <div className="mb-4">
                  <label className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
                    How did it go?
                  </label>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        onClick={() => setRating(n)}
                        onMouseEnter={() => setHover(n)}
                        onMouseLeave={() => setHover(0)}
                        className="rounded p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        aria-label={`${n} star${n > 1 ? 's' : ''}`}
                      >
                        <svg
                          className={clsx(
                            'h-7 w-7 transition-colors',
                            (hover || rating) >= n ? 'text-blue-500' : 'text-slate-300'
                          )}
                          fill="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path d="M11.48 3.5a.6.6 0 011.04 0l2.04 3.78 4.3.62a.6.6 0 01.33 1.02l-3.1 3.02.73 4.27a.6.6 0 01-.87.63L12 14.77l-3.85 2.02a.6.6 0 01-.87-.63l.73-4.27-3.1-3.02a.6.6 0 01.33-1.02l4.3-.62L11.48 3.5z" />
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category */}
                <div className="mb-4">
                  <label className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
                    Category
                  </label>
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
                </div>

                {/* Message */}
                <div className="mb-4">
                  <label className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
                    Message
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Tell us what happened…"
                    className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Email (optional) */}
                <div className="mb-5">
                  <label className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
                    Email{' '}
                    <span className="text-slate-400">(optional, only if you want a reply)</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={320}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={submitting || rating < 1}
                  className="btn-primary inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? 'Sending…' : 'Send feedback'}
                </button>
                <p className="mt-3 text-center text-xs text-slate-400">
                  Stored anonymously (IP hashed). No file data is ever sent.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
