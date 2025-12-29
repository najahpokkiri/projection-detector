import { useCallback, useState } from 'react'
import { clsx } from 'clsx'
import type { CRSResult, CRSCandidate } from '@/types'

interface CRSDisplayProps {
  result: CRSResult
  selectedCandidate?: CRSCandidate
  onSelectCandidate?: (candidate: CRSCandidate) => void
}

export function CRSDisplay({ result, selectedCandidate, onSelectCandidate }: CRSDisplayProps) {
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)

  const showCopyFeedback = useCallback((message: string) => {
    setCopyFeedback(message)
    setTimeout(() => setCopyFeedback(null), 2000)
  }, [])

  const handleCopyWKT = useCallback(async () => {
    if (result.wkt) {
      try {
        await navigator.clipboard.writeText(result.wkt)
        showCopyFeedback('Copied!')
      } catch {
        showCopyFeedback('Failed to copy')
      }
    }
  }, [result.wkt, showCopyFeedback])

  const handleDownloadPrj = useCallback(() => {
    if (result.wkt) {
      const blob = new Blob([result.wkt], { type: 'text/plain' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `EPSG_${result.epsg || 'unknown'}.prj`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }
  }, [result.wkt, result.epsg])

  return (
    <div className="space-y-4">
      {/* Status Badge */}
      <div className="flex items-center gap-3">
        <StatusBadge status={result.status} />
      </div>

      {/* Terminal-style EPSG Result for FOUND status */}
      {result.status === 'FOUND' && result.epsg && (
        <div className="terminal-result flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold">EPSG:{result.epsg}</span>
            <span className="text-sm text-slate-400">|</span>
            <span className="text-sm text-slate-300">{result.evidence?.[0] || 'Detected'}</span>
          </div>
          <a
            href={`https://epsg.io/${result.epsg}`}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-300 transition-all hover:bg-white/20"
            title="View full CRS details, WKT, PROJ4, and conversion tools on epsg.io"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"
              />
            </svg>
            <span>epsg.io</span>
            <svg
              className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          </a>
        </div>
      )}

      {/* FOUND: Show CRS details and export buttons */}
      {result.status === 'FOUND' && (
        <div className="space-y-3">
          {/* Export buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyWKT}
              className="btn-primary inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              Copy WKT
            </button>
            {copyFeedback && (
              <span className="animate-fade-in text-sm font-medium text-blue-600">
                {copyFeedback}
              </span>
            )}
            <button
              onClick={handleDownloadPrj}
              className="btn-secondary inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-2"
            >
              Download .prj
            </button>
          </div>

          {/* Evidence */}
          {result.evidence && result.evidence.length > 0 && (
            <EvidenceList evidence={result.evidence} />
          )}
        </div>
      )}

      {/* GUESSED: Show candidate list */}
      {result.status === 'GUESSED' && result.candidates && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Select the most likely CRS based on the evidence below:
          </p>
          <div className="space-y-2">
            {result.candidates.map((candidate) => (
              <CandidateItem
                key={candidate.epsg}
                candidate={candidate}
                isSelected={selectedCandidate?.epsg === candidate.epsg}
                onSelect={() => onSelectCandidate?.(candidate)}
              />
            ))}
          </div>

          {/* General evidence */}
          {result.evidence && result.evidence.length > 0 && (
            <EvidenceList evidence={result.evidence} />
          )}
        </div>
      )}

      {/* UNKNOWN: Show help message */}
      {result.status === 'UNKNOWN' && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Could not determine CRS from the file. Please select manually or provide additional
            context.
          </p>
          {result.evidence && result.evidence.length > 0 && (
            <EvidenceList evidence={result.evidence} />
          )}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: CRSResult['status'] }) {
  const badgeClasses = {
    FOUND: 'status-found',
    GUESSED: 'status-guessed',
    UNKNOWN: 'status-unknown',
  }

  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider',
        badgeClasses[status]
      )}
    >
      {status}
    </span>
  )
}

function CandidateItem({
  candidate,
  isSelected,
  onSelect,
}: {
  candidate: CRSCandidate
  isSelected: boolean
  onSelect: () => void
}) {
  return (
    <button
      onClick={onSelect}
      className={clsx(
        'w-full rounded-lg border p-3 text-left transition-all',
        'hover:border-blue-300 hover:bg-blue-50',
        'focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2',
        isSelected ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-500' : 'border-slate-200 bg-white'
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="epsg-pill">EPSG:{candidate.epsg}</span>
          <a
            href={`https://epsg.io/${candidate.epsg}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition-colors hover:bg-blue-100 hover:text-blue-700"
            title="View on epsg.io"
          >
            epsg.io
            <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          </a>
          <span className="text-slate-600">{candidate.name}</span>
        </div>
        <span
          className={clsx(
            'rounded-full px-2 py-1 font-mono text-xs font-semibold',
            candidate.score >= 80
              ? 'bg-green-100 text-green-700'
              : candidate.score >= 50
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 text-slate-600'
          )}
        >
          {candidate.score}%
        </span>
      </div>
      {candidate.evidence.length > 0 && (
        <ul className="mt-2 space-y-1">
          {candidate.evidence.map((e, i) => (
            <li key={i} className="text-xs text-slate-500">
              • {e}
            </li>
          ))}
        </ul>
      )}
    </button>
  )
}

function EvidenceList({ evidence }: { evidence: string[] }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
      <p className="mb-2 font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
        Evidence
      </p>
      <ul className="space-y-1">
        {evidence.map((e, i) => (
          <li key={i} className="text-sm text-slate-600">
            • {e}
          </li>
        ))}
      </ul>
    </div>
  )
}
