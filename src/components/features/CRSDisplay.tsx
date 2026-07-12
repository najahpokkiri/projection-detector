import { useCallback, useState } from 'react'
import { clsx } from 'clsx'
import type { CRSResult, CRSCandidate } from '@/types'
import { CandidateFeedback } from '@/components/features/CandidateFeedback'
import { downloadTransformationReport } from '@/services/transformationReport'
import { track } from '@/services/tracking'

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

  const handleDownloadReport = useCallback(() => {
    downloadTransformationReport(result, { selectedCandidate: selectedCandidate ?? undefined })
  }, [result, selectedCandidate])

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
            <button
              onClick={handleDownloadReport}
              title="Download a self-contained HTML report with the detected CRS, WGS 84 equivalent, transformation parameters, and a coordinate sample"
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-2"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                />
              </svg>
              Download Report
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
  const [expanded, setExpanded] = useState(false)

  const positiveEvidence = candidate.evidence.filter(
    (e) =>
      !e.startsWith('Region hint: expected') &&
      !e.includes('failed to transform') &&
      !e.includes('outside CRS area') &&
      !e.includes('global-spanning') &&
      !e.includes('near edge')
  )
  const negativeEvidence = candidate.evidence.filter(
    (e) =>
      e.startsWith('Region hint: expected') ||
      e.includes('failed to transform') ||
      e.includes('outside CRS area') ||
      e.includes('global-spanning') ||
      e.includes('near edge') ||
      e.includes('swapped axis') ||
      e.includes('No valid transformed')
  )

  return (
    <div
      className={clsx(
        'rounded-lg border transition-all',
        isSelected
          ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-500'
          : 'border-slate-200 bg-white hover:border-blue-300'
      )}
    >
      <button
        onClick={onSelect}
        className="w-full p-3 text-left focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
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
          <div className="flex items-center gap-2">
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
            <svg
              className={clsx(
                'h-4 w-4 text-slate-400 transition-transform',
                expanded && 'rotate-180'
              )}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
              onClick={(e) => {
                e.stopPropagation()
                setExpanded(!expanded)
                if (!expanded) track.candidateViewed()
              }}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-3 pb-3 pt-2">
          {positiveEvidence.length > 0 && (
            <div className="mb-2">
              <p className="mb-1 text-xs font-medium text-green-600">Evidence for</p>
              <ul className="space-y-0.5">
                {positiveEvidence.map((e, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs text-slate-600">
                    <svg
                      className="mt-0.5 h-3 w-3 flex-shrink-0 text-green-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4.5 12.75l6 6 9-13.5"
                      />
                    </svg>
                    {e}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {negativeEvidence.length > 0 && (
            <div className="mb-2">
              <p className="mb-1 text-xs font-medium text-red-500">Evidence against</p>
              <ul className="space-y-0.5">
                {negativeEvidence.map((e, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs text-slate-600">
                    <svg
                      className="mt-0.5 h-3 w-3 flex-shrink-0 text-red-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    {e}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <CandidateFeedback epsg={candidate.epsg} />
        </div>
      )}
    </div>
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
