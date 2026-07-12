/**
 * Candidate Feedback
 *
 * Per-candidate thumbs-up / thumbs-down inline feedback. Lets the user
 * flag which candidate is correct (or wrong) without leaving the candidate
 * list. Sends feedback to the backend via the tracking module.
 */

import { useState, useCallback } from 'react'
import { track } from '@/services/tracking'

interface CandidateFeedbackProps {
  epsg: number
}

export function CandidateFeedback({ epsg }: CandidateFeedbackProps) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null)

  const handleUp = useCallback(() => {
    if (vote === 'up') return
    setVote('up')
    track.feedbackCorrect(epsg)
  }, [vote, epsg])

  const handleDown = useCallback(() => {
    if (vote === 'down') return
    setVote('down')
    track.feedbackWrong(epsg)
  }, [vote, epsg])

  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="text-xs text-slate-400">This candidate:</span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          handleUp()
        }}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
          vote === 'up'
            ? 'bg-green-100 text-green-700'
            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
        }`}
        title="This candidate is correct"
      >
        <svg
          className="h-3.5 w-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6.633 10.5c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.2-2.306c.418-.305.874-.682 1.196-1.18.305-.47.469-.998.469-1.566 0-.683-.389-1.3-.92-1.628A2.22 2.22 0 0011.4 2c-.572 0-1.124.18-1.587.493a9.137 9.137 0 00-1.322 1.058 9.516 9.516 0 00-1.094 1.286c-.273.42-.474.885-.588 1.39a3.4 3.4 0 00-.078.856c0 .155.016.31.046.462a2.97 2.97 0 01-.393-.012l-.034 0c-.399 0-.78.16-1.062.44a1.5 1.5 0 00-.438 1.06c0 .39.158.763.438 1.04.282.28.663.44 1.062.44z"
          />
        </svg>
        Correct
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation()
          handleDown()
        }}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
          vote === 'down'
            ? 'bg-red-100 text-red-700'
            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
        }`}
        title="This candidate is wrong"
      >
        <svg
          className="h-3.5 w-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M17.367 13.5c-.806 0-1.533-.446-2.031-1.08a9.041 9.041 0 01-2.2-2.306c-.418-.305-.874-.682-1.196-1.18-.305-.47-.469-.998-.469-1.566 0-.683.389-1.3.92-1.628A2.22 2.22 0 0112.6 6c.572 0 1.124.18 1.587.493a9.137 9.137 0 011.322 1.058 9.516 9.516 0 011.094 1.286c.273.42.474.885.588 1.39.062.282.092.57.078.856a3.06 3.06 0 01-.046.462c.131.012.263.012.393.012l.034 0c.399 0 .78-.16 1.062-.44a1.5 1.5 0 00.438-1.06c0-.39-.158-.763-.438-1.04a1.5 1.5 0 00-1.062-.44z"
          />
        </svg>
        Wrong
      </button>
    </div>
  )
}
