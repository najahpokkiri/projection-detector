import { useCallback, useState } from 'react'
import { generateGeoLibreProject } from '@/services/geolibreProject'
import { shareProject } from '@/services/api'
import { track } from '@/services/tracking'
import type { ParseResult, CRSCandidate } from '@/types'

interface GeoLibreShareProps {
  result: ParseResult
  selectedCandidate?: CRSCandidate
  onToast?: (message: string, type?: 'success' | 'error') => void
}

export function GeoLibreShare({ result, selectedCandidate, onToast }: GeoLibreShareProps) {
  const [loading, setLoading] = useState(false)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canGenerate = !!result.features && result.features.features.length > 0

  const handleShare = useCallback(async () => {
    if (!canGenerate) return
    const project = generateGeoLibreProject(result, selectedCandidate)
    if (!project) return
    setLoading(true)
    setError(null)
    try {
      const res = await shareProject(project)
      setShareUrl(res.geolibre_url)
      track.geolibreShare()
      window.open(res.geolibre_url, '_blank', 'noopener,noreferrer')
      onToast?.('Opened in GeoLibre', 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to share project'
      setError(msg)
      onToast?.(msg, 'error')
    } finally {
      setLoading(false)
    }
  }, [result, selectedCandidate, canGenerate, onToast])

  if (!canGenerate) return null

  return (
    <div className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <svg
          className="h-4 w-4 text-emerald-600"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z"
          />
        </svg>
        <button
          onClick={handleShare}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200 transition-all hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <>
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
              Uploading…
            </>
          ) : (
            'Open in GeoLibre'
          )}
        </button>
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          reprojected to WGS84 · 5 MB max
        </span>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {shareUrl && (
        <div className="mt-3 flex items-center gap-2">
          <input
            readOnly
            value={shareUrl}
            className="flex-1 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-600"
          />
          <button
            onClick={() => navigator.clipboard.writeText(shareUrl)}
            className="rounded-md bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            Copy
          </button>
        </div>
      )}
    </div>
  )
}
