import { useCallback, useState } from 'react'
import { matchWktToEpsg, type WktMatchResult } from '@/services/wktMatcher'
import { getCRSDefinition } from '@/crs/registry'
import { downloadPrjFile, copyWKT, copyProj4 } from '@/services/exportService'
import { track } from '@/services/tracking'

interface WktInputProps {
  onResult?: (result: WktMatchResult) => void
  onToast?: (message: string, type?: 'success' | 'error') => void
}

export function WktInput({ onResult, onToast }: WktInputProps) {
  const [input, setInput] = useState('')
  const [result, setResult] = useState<WktMatchResult | null>(null)
  const [loading, setLoading] = useState(false)

  const handleAnalyze = useCallback(async () => {
    if (!input.trim()) {
      onToast?.('Please paste a WKT, PROJ, or PROJJSON string', 'error')
      return
    }
    setLoading(true)
    try {
      const res = matchWktToEpsg(input)
      setResult(res)
      onResult?.(res)
      track.crsResult(res.epsg ? 'FOUND' : 'UNKNOWN', res.epsg ?? undefined, res.candidates.length)
      if (res.epsg) {
        onToast?.(`Matched: EPSG:${res.epsg} — ${res.name}`, 'success')
      } else {
        onToast?.('No exact match — see candidates below', 'error')
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to analyze WKT', 'error')
    } finally {
      setLoading(false)
    }
  }, [input, onResult, onToast])

  const handleCopyWkt = useCallback(async () => {
    if (!result?.wkt) return
    const success = await copyWKT(result.wkt)
    onToast?.(success ? 'WKT copied' : 'Failed to copy', success ? 'success' : 'error')
  }, [result, onToast])

  const handleCopyProj4 = useCallback(async () => {
    if (!result?.proj4) return
    const success = await copyProj4(result.proj4)
    onToast?.(success ? 'PROJ4 copied' : 'Failed to copy', success ? 'success' : 'error')
  }, [result, onToast])

  const handleDownloadPrj = useCallback(() => {
    if (!result?.epsg || !result.wkt) return
    const def = getCRSDefinition(result.epsg)
    const wkt = def?.wkt ?? result.wkt
    downloadPrjFile(wkt, result.epsg)
    track.exportPrj()
    onToast?.('Downloaded .prj file', 'success')
  }, [result, onToast])

  const handleCopyEpsg = useCallback(async () => {
    if (!result?.epsg) return
    try {
      await navigator.clipboard.writeText(`EPSG:${result.epsg}`)
      onToast?.('EPSG code copied', 'success')
    } catch {
      onToast?.('Failed to copy', 'error')
    }
  }, [result, onToast])

  const formatLabel = (source: WktMatchResult['source']): string => {
    const labels: Record<string, string> = {
      wkt1: 'WKT1',
      wkt2: 'WKT2',
      'esri-wkt': 'ESRI WKT',
      proj: 'PROJ string',
      projjson: 'PROJJSON',
      unknown: 'Unknown',
    }
    return labels[source] ?? source
  }

  return (
    <div className="space-y-4">
      {/* Input */}
      <div>
        <label className="mb-1.5 block font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
          Paste WKT, PROJ, or PROJJSON
        </label>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={8}
          placeholder={`PROJCS["NAD83 / UTM zone 10N",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-123],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",1640416.67],PARAMETER["false_northing",0],UNIT["metre",1]]`}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white px-4 py-3 font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          spellCheck={false}
        />
      </div>

      <button
        onClick={handleAnalyze}
        disabled={loading || !input.trim()}
        className="btn-primary inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? 'Analyzing…' : 'Identify CRS'}
      </button>

      {/* Results */}
      {result && (
        <div className="animate-fade-in space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
          {/* Format detected */}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="rounded bg-slate-200 px-2 py-0.5 font-mono uppercase">
              {formatLabel(result.source)}
            </span>
            {result.error && <span className="text-red-400">{result.error}</span>}
          </div>

          {/* Exact match or top candidate */}
          {result.epsg ? (
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-blue-100 px-3 py-1 font-mono text-lg font-bold text-blue-700">
                  EPSG:{result.epsg}
                </span>
                <button
                  onClick={handleCopyEpsg}
                  className="text-slate-400 transition-colors hover:text-slate-600"
                  title="Copy EPSG code"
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
                      d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184"
                    />
                  </svg>
                </button>
              </div>
              <p className="font-display text-sm text-slate-700">{result.name}</p>
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${result.confidence >= 95 ? 'bg-green-500' : result.confidence >= 70 ? 'bg-blue-500' : 'bg-amber-500'}`}
                    style={{ width: `${result.confidence}%` }}
                  />
                </div>
                <span className="font-mono text-xs text-slate-500">{result.confidence}%</span>
              </div>
              {result.exact && (
                <p className="text-xs text-green-600">Exact match (AUTHORITY tag found)</p>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  onClick={handleDownloadPrj}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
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
                      d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                    />
                  </svg>
                  .prj
                </button>
                <button
                  onClick={handleCopyWkt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                >
                  Copy WKT
                </button>
                {result.proj4 && (
                  <button
                    onClick={handleCopyProj4}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                  >
                    Copy PROJ4
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No matching EPSG code found. Try refining your WKT.
            </p>
          )}

          {/* Alternative candidates */}
          {result.candidates.length > 1 && (
            <div className="border-t border-slate-200 pt-3">
              <p className="mb-2 font-mono text-xs font-medium uppercase tracking-wider text-slate-500">
                Other candidates
              </p>
              <div className="space-y-1.5">
                {result.candidates.slice(1).map((c) => (
                  <div key={c.epsg} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-600">EPSG:{c.epsg}</span>
                    <span className="flex-1 truncate text-slate-500">{c.name}</span>
                    <span className="text-slate-400">{c.confidence}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
