import { useCallback, useState, useEffect } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { useFileParser } from '@/hooks/useFileParser'
import { FileDropzone } from '@/components/features/FileDropzone'
import { CoordinateInput } from '@/components/features/CoordinateInput'
import { WktInput } from '@/components/features/WktInput'
import { FAQ } from '@/components/features/FAQ'
import { HowItWorks } from '@/components/features/HowItWorks'
import { SupportedFormats } from '@/components/features/SupportedFormats'
import { CRSDisplay } from '@/components/features/CRSDisplay'
import { MapPreview } from '@/components/features/MapPreview'
import { AxisSpatialCTA } from '@/components/features/AxisSpatialCTA'
import { AiExplain } from '@/components/features/AiExplain'
import { FeedbackPanel } from '@/components/features/FeedbackPanel'
import { ResultFeedback } from '@/components/features/ResultFeedback'
import { GeoLibreShare } from '@/components/features/GeoLibreShare'
import { ConversionPanel } from '@/components/features/ConversionPanel'
import { LocationHint } from '@/components/features/LocationHint'
import { Toast } from '@/components/common/Toast'
import {
  TransformError,
  transformFeaturesToWGS84,
  transformBBoxToWGS84,
} from '@/services/transformService'
import {
  downloadPrjFile,
  downloadCaseReport,
  downloadGeoJSON,
  getWKT,
  getProj4,
  copyWKT,
  copyProj4,
} from '@/services/exportService'
import { getCRSDefinition } from '@/crs/registry'
import type { CRSCandidate } from '@/types'
import { track } from '@/services/tracking'
import { getSampleDatasets } from '@/services/sampleDatasets'
import { initWebMCP } from '@/services/webmcp'

// Icons as components
const CopyIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184"
    />
  </svg>
)

const DownloadIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"
    />
  </svg>
)

const DocumentIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
    />
  </svg>
)

// Crosshairs icon - precision instrument aesthetic
const CrosshairsIcon = () => (
  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <circle cx="12" cy="12" r="8" />
    <line x1="12" y1="2" x2="12" y2="6" />
    <line x1="12" y1="18" x2="12" y2="22" />
    <line x1="2" y1="12" x2="6" y2="12" />
    <line x1="18" y1="12" x2="22" y2="12" />
  </svg>
)

function App() {
  const {
    result,
    isLoading,
    error,
    fileName,
    selectedCandidate,
    parseFile,
    parseCoordinates,
    selectCandidate,
    reset,
    setRegionHint,
    regionHint,
  } = useFileParser()

  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [toastType, setToastType] = useState<'success' | 'error'>('success')
  const [inputMode, setInputMode] = useState<'upload' | 'coordinates' | 'wkt'>('upload')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileSha256, setFileSha256] = useState<string | null>(null)

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToastMessage(null) // Reset to trigger new toast
    setTimeout(() => {
      setToastMessage(message)
      setToastType(type)
    }, 10)
  }

  useEffect(() => {
    track.toolView()
  }, [])

  useEffect(() => {
    initWebMCP()
  }, [])

  const handleFileSelect = useCallback(
    async (file: File) => {
      track.fileSelected(file)
      track.sampleStarted()
      setSelectedFile(file)
      try {
        const buffer = await file.arrayBuffer()
        const digest = await crypto.subtle.digest('SHA-256', buffer)
        setFileSha256([...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join(''))
      } catch { setFileSha256(null) }
      await parseFile(file)
    },
    [parseFile]
  )

  const handleSelectCandidate = useCallback(
    (candidate: CRSCandidate) => {
      const candidates = result?.crs.candidates ?? []
      const rank = candidates.findIndex((item) => item.epsg === candidate.epsg) + 1
      const topScore = candidates[0]?.score ?? candidate.score
      track.candidateSelected(
        result?.crs.status,
        candidate.epsg,
        rank || undefined,
        topScore - candidate.score
      )
      selectCandidate(candidate)
    },
    [selectCandidate, result]
  )

  const handleCopyWKT = useCallback(async () => {
    if (result) {
      const wkt = getWKT(result, selectedCandidate ?? undefined)
      if (wkt) {
        const success = await copyWKT(wkt)
        showToast(
          success ? 'WKT copied to clipboard' : 'Failed to copy to clipboard',
          success ? 'success' : 'error'
        )
      }
    }
  }, [result, selectedCandidate])

  const handleCopyProj4 = useCallback(async () => {
    if (result) {
      const proj4Str = getProj4(result, selectedCandidate ?? undefined)
      if (proj4Str) {
        const success = await copyProj4(proj4Str)
        showToast(
          success ? 'PROJ4 copied to clipboard' : 'Failed to copy to clipboard',
          success ? 'success' : 'error'
        )
      }
    }
  }, [result, selectedCandidate])

  const handleDownloadPrj = useCallback(() => {
    if (result) {
      const wkt = getWKT(result, selectedCandidate ?? undefined)
      const epsg = result.crs.epsg ?? selectedCandidate?.epsg
      if (wkt) {
        downloadPrjFile(wkt, epsg)
        track.exportPrj()
        showToast('Downloaded .prj file')
      }
    }
  }, [result, selectedCandidate])

  const handleDownloadReport = useCallback(() => {
    if (result && fileName) {
      downloadCaseReport(result, fileName, selectedCandidate ?? undefined)
      showToast('Downloaded report')
    }
  }, [result, fileName, selectedCandidate])

  const handleDownloadGeoJSON = useCallback(() => {
    if (result && fileName) {
      const epsg = result.crs.epsg ?? selectedCandidate?.epsg
      if (epsg) {
        const success = downloadGeoJSON(result, fileName, epsg)
        if (success) track.exportCorrectedFile()
        showToast(
          success ? `Reprojected from EPSG:${epsg} → WGS84 and downloaded` : 'Failed to export',
          success ? 'success' : 'error'
        )
      }
    }
  }, [result, fileName, selectedCandidate])

  const previewSourceEpsg =
    result?.crs.status === 'FOUND' ? result.crs.epsg : selectedCandidate?.epsg
  let previewFeatures: GeoJSON.FeatureCollection | undefined
  let previewBBox: [number, number, number, number] | undefined

  if (result && previewSourceEpsg) {
    try {
      previewFeatures = result.features
        ? transformFeaturesToWGS84(result.features, previewSourceEpsg)
        : undefined
      previewBBox = result.bbox ? transformBBoxToWGS84(result.bbox, previewSourceEpsg) : undefined
    } catch (error) {
      if (!(error instanceof TransformError)) throw error
      // Fail closed: never render source coordinates on a WGS84 map when the
      // transformation cannot be trusted.
      previewFeatures = undefined
      previewBBox = undefined
    }
  }

  // Get CRS info for display
  const displayEpsg = result?.crs.epsg ?? selectedCandidate?.epsg
  const displayCRS = displayEpsg ? getCRSDefinition(displayEpsg) : undefined

  useEffect(() => {
    if (previewFeatures) track.mapVerified()
  }, [previewFeatures])

  return (
    <div className="min-h-screen">
      {/* Header - Precision Grid Design */}
      <header className="relative bg-transparent">
        <div className="mx-auto max-w-7xl px-6 py-5">
          <div className="flex items-center justify-between">
            <button
              onClick={reset}
              className="group flex items-center gap-4 rounded-lg transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
              title="Go to home"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-slate-900 text-slate-900 transition-transform group-hover:scale-105">
                <CrosshairsIcon />
              </div>
              <div className="text-left">
                <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                  Projection Finder
                </h1>
                <p className="font-mono text-sm text-slate-500">
                  Find the likely CRS — even when metadata is missing or wrong{' '}
                  <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-600">
                    in-browser
                  </span>
                </p>
              </div>
            </button>
            <div className="flex items-center gap-4">
              {/* Axis Spatial Header Branding - Stamp style */}
              <a
                href="https://axisspatial.com?utm_source=projectionfinder&utm_medium=header&utm_campaign=free_tool_funnel"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-slate-400 transition-colors hover:text-slate-600 sm:flex"
              >
                <span>Built by</span>
                <span className="text-blue-600">Axis Spatial</span>
              </a>
              {result && (
                <button
                  onClick={reset}
                  className="btn-secondary group flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all"
                >
                  <svg
                    className="h-4 w-4 transition-transform group-hover:-rotate-45"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.5}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  New File
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {!result ? (
          <div className="animate-fade-in">
            {/* Hero positioning */}
            <div className="mb-6 text-center">
              <h1 className="font-display mb-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Find the likely coordinate system — even when metadata is{' '}
                <span className="text-blue-600">missing, incomplete or wrong</span>
              </h1>
              <p className="mx-auto max-w-2xl text-sm text-slate-500 sm:text-base">
                Other tools read an existing CRS. Projection Finder analyzes coordinate ranges, file
                metadata and geographic plausibility to rank the most likely CRS candidates.
              </p>
            </div>

            {/* Input mode tabs */}
            <div className="mb-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setInputMode('upload')}
                aria-pressed={inputMode === 'upload'}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${inputMode === 'upload' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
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
                    d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                  />
                </svg>
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setInputMode('coordinates')}
                aria-pressed={inputMode === 'coordinates'}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${inputMode === 'coordinates' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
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
                    d="M4.5 7.5h15m-15 4.5h15m-15 4.5h9"
                  />
                </svg>
                Paste coordinates
              </button>
              <button
                type="button"
                onClick={() => setInputMode('wkt')}
                aria-pressed={inputMode === 'wkt'}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${inputMode === 'wkt' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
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
                    d="M17.25 6.75L22.5 12l-5.25 5.25m0-10.5h-13.5v10.5h13.5V6.75z"
                  />
                </svg>
                Paste WKT
              </button>
            </div>

            {inputMode === 'upload' ? (
              <>
                <div className="mb-4 flex justify-center">
                  <LocationHint value={regionHint} onChange={setRegionHint} disabled={isLoading} />
                </div>
                <FileDropzone
                  onFileSelect={handleFileSelect}
                  isLoading={isLoading}
                  error={error ?? undefined}
                />
                {!isLoading && (
                  <div className="mt-4">
                    <p className="mb-2 text-center text-sm text-slate-500">Or try an example:</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {getSampleDatasets().map((sample) => (
                        <button
                          key={sample.label}
                          onClick={() => handleFileSelect(sample.file)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600"
                        >
                          {sample.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : inputMode === 'coordinates' ? (
              <>
                <div className="mb-4 flex justify-center">
                  <LocationHint value={regionHint} onChange={setRegionHint} disabled={isLoading} />
                </div>
                <CoordinateInput
                  onAnalyze={parseCoordinates}
                  isLoading={isLoading}
                  error={error}
                  onToast={showToast}
                />
              </>
            ) : (
              <div className="card rounded-xl p-6">
                <h3 className="font-display mb-2 text-lg tracking-tight text-slate-800">
                  Identify CRS from WKT
                </h3>
                <p className="mb-4 text-sm text-slate-500">
                  Paste a WKT, PROJ, or PROJJSON string to identify its EPSG code.
                </p>
                <WktInput onToast={showToast} />
              </div>
            )}
            <HowItWorks />
            <SupportedFormats />
            <FAQ />
          </div>
        ) : (
          <div className="space-y-8">
            {/* File Info Bar */}
            <div className="animate-fade-in card rounded-xl px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br from-orange-100 to-orange-50 text-orange-600 ring-1 ring-orange-200">
                    <DocumentIcon />
                  </div>
                  <div>
                    <h2
                      className="max-w-xs truncate text-lg font-semibold text-slate-800 sm:max-w-sm md:max-w-md lg:max-w-lg"
                      title={fileName ?? undefined}
                    >
                      {fileName}
                    </h2>
                    <div className="flex items-center gap-3 text-sm text-slate-500">
                      <span className="font-mono text-xs uppercase tracking-wider text-blue-600">
                        {result.format}
                      </span>
                      {typeof result.metadata?.featureCount === 'number' && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>{result.metadata.featureCount} features</span>
                        </>
                      )}
                      {typeof result.metadata?.width === 'number' && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>
                            {result.metadata.width} × {String(result.metadata.height)}px
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {result.bbox && (
                  <div className="coord-display rounded-lg bg-slate-50 px-4 py-2 ring-1 ring-slate-200">
                    <span className="text-slate-400">Extent:</span>{' '}
                    <span className="text-blue-600">[</span>
                    {result.bbox[0].toFixed(2)}, {result.bbox[1].toFixed(2)}
                    <span className="text-blue-600">]</span>
                    <span className="mx-1 text-slate-300">→</span>
                    <span className="text-blue-600">[</span>
                    {result.bbox[2].toFixed(2)}, {result.bbox[3].toFixed(2)}
                    <span className="text-blue-600">]</span>
                  </div>
                )}
              </div>
            </div>

            {/* Empty features warning */}
            {result.features && result.features.features.length === 0 && (
              <div className="animate-fade-in flex items-start gap-3 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
                <svg
                  className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
                  />
                </svg>
                <div>
                  <p className="font-medium text-amber-800">No features found</p>
                  <p className="text-sm text-amber-700">
                    This file contains no geometry features to analyze. The CRS cannot be detected
                    from coordinates without features.
                  </p>
                </div>
              </div>
            )}

            {/* Main Grid */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* CRS Detection Result */}
              <div className="animate-fade-in animate-delay-100 card rounded-xl p-6">
                <div className="section-divider mb-5">
                  <h3 className="font-display text-lg tracking-tight text-slate-800">
                    CRS Detection
                  </h3>
                </div>
                {/* Primary result — first thing the user sees */}
                <CRSDisplay
                  result={result.crs}
                  selectedCandidate={selectedCandidate ?? undefined}
                  onSelectCandidate={handleSelectCandidate}
                />
                {/* Subtle inline feedback — present but not visually heavy */}
                <ResultFeedback status={result.crs.status} onToast={showToast} />
                {/* Divider separating primary result from secondary actions */}
                <div className="mt-5 border-t border-slate-100" />
                {/* Secondary actions — side by side, not competing with the main result */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <AiExplain
                    result={result}
                    selectedCandidate={selectedCandidate ?? undefined}
                    onToast={showToast}
                  />
                  <GeoLibreShare
                    result={result}
                    selectedCandidate={selectedCandidate ?? undefined}
                    onToast={showToast}
                  />
                </div>
              </div>

              {/* Map Preview */}
              <div className="animate-fade-in animate-delay-200 card rounded-xl p-6">
                <div className="section-divider mb-5">
                  <h3 className="font-display text-lg tracking-tight text-slate-800">
                    Map Preview
                  </h3>
                </div>
                {result.metadata?.lightweightMode ? (
                  <div className="flex flex-col items-center justify-center rounded-lg bg-amber-50 p-8 text-center ring-1 ring-amber-200">
                    <svg
                      className="mb-3 h-12 w-12 text-amber-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
                      />
                    </svg>
                    <p className="font-medium text-amber-800">Large File Mode</p>
                    <p className="mt-1 text-sm text-amber-700">
                      Features not loaded to prevent browser memory issues.
                    </p>
                    <p className="mt-2 text-xs text-amber-600">
                      CRS detection works from the .prj file and shapefile header only.
                    </p>
                    {result.bbox && (
                      <p className="mt-3 font-mono text-xs text-amber-700">
                        Extent: [{result.bbox.map((v) => v.toFixed(2)).join(', ')}]
                      </p>
                    )}
                  </div>
                ) : (
                  <MapPreview
                    features={previewFeatures}
                    bbox={previewBBox}
                    isLoading={isLoading}
                    isRaster={result.format === 'geotiff'}
                    rasterDimensions={
                      result.format === 'geotiff' &&
                      typeof result.metadata?.width === 'number' &&
                      typeof result.metadata?.height === 'number'
                        ? {
                            width: result.metadata.width,
                            height: result.metadata.height as number,
                          }
                        : undefined
                    }
                  />
                )}
                {displayCRS && !result.metadata?.lightweightMode && (
                  <p className="mt-3 text-center font-mono text-xs text-slate-500">
                    {result.format === 'geotiff' ? 'Raster extent' : 'Transformed to WGS84 from'}{' '}
                    <span className="text-blue-600">EPSG:{displayEpsg}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Export Options */}
            <div className="animate-fade-in animate-delay-300 card rounded-xl p-6">
              <div className="section-divider mb-5">
                <h3 className="font-display text-lg tracking-tight text-slate-800">Export</h3>
              </div>

              <div className="space-y-4">
                {/* Primary: copy & download CRS definitions */}
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={handleCopyWKT}
                    disabled={!getWKT(result, selectedCandidate ?? undefined)}
                    className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CopyIcon />
                    Copy WKT
                  </button>

                  <button
                    onClick={handleCopyProj4}
                    disabled={!getProj4(result, selectedCandidate ?? undefined)}
                    className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CopyIcon />
                    Copy PROJ4
                  </button>

                  <button
                    onClick={handleDownloadPrj}
                    disabled={!getWKT(result, selectedCandidate ?? undefined)}
                    className="btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <DownloadIcon />
                    Download .prj
                  </button>
                </div>

                {/* Secondary: reproject (transforms coordinates) + report */}
                <div className="flex flex-wrap items-center gap-3">
                  {result.features && (result.crs.epsg || selectedCandidate?.epsg) && (
                    <button
                      onClick={handleDownloadGeoJSON}
                      className="btn-primary inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 to-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-blue-500/20 transition-all hover:shadow-lg hover:shadow-blue-500/30"
                      title="Transform coordinates and download as WGS84 GeoJSON"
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
                          d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5"
                        />
                      </svg>
                      Reproject to WGS84
                    </button>
                  )}

                  <button
                    onClick={handleDownloadReport}
                    className="btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium"
                  >
                    <DocumentIcon />
                    Download Report
                  </button>
                </div>

                {result.format === 'geotiff' && (
                  <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 ring-1 ring-amber-200">
                    <svg
                      className="h-4 w-4 flex-shrink-0"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span>
                      Raster reprojection requires pixel resampling — use QGIS or GDAL for GeoTIFF
                      conversion
                    </span>
                  </div>
                )}

                {/* Collapsible WKT Definition — hidden by default to reduce clutter */}
                {(result.crs.wkt ||
                  (selectedCandidate && getCRSDefinition(selectedCandidate.epsg)?.wkt)) && (
                  <details className="group rounded-lg bg-slate-50 ring-1 ring-slate-200">
                    <summary className="flex cursor-pointer items-center justify-between px-4 py-3 font-mono text-xs uppercase tracking-wider text-slate-500 transition-colors hover:text-slate-700">
                      WKT Definition
                      <svg
                        className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-90"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </summary>
                    <pre className="max-h-32 overflow-auto border-t border-slate-200 px-4 py-3 font-mono text-xs leading-relaxed text-slate-600">
                      {getWKT(result, selectedCandidate ?? undefined)}
                    </pre>
                  </details>
                )}
              </div>
            </div>

            {/* Server Conversion Panel */}
            {selectedFile && fileSha256 && (
              <ConversionPanel
                file={selectedFile}
                fileSha256={fileSha256}
                detectedCrs={result.crs.epsg ? `EPSG:${result.crs.epsg}` : (selectedCandidate?.epsg ? `EPSG:${selectedCandidate.epsg}` : null)}
                onReset={reset}
              />
            )}

            {/* Axis Spatial CTA */}
            <AxisSpatialCTA status={result.crs.status} />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="relative bg-transparent py-10">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col items-center gap-6 text-center">
            {/* Axis Spatial Logo */}
            <a
              href="https://axisspatial.com?utm_source=projectionfinder&utm_medium=footer&utm_campaign=free_tool_funnel"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-opacity hover:opacity-80"
            >
              <img src="/axis-spatial-logo-banner.png" alt="Axis Spatial" className="h-10 w-auto" />
            </a>
            <p className="text-sm text-slate-600">
              A free tool by{' '}
              <a
                href="https://axisspatial.com?utm_source=projectionfinder&utm_medium=footer&utm_campaign=free_tool_funnel"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
              >
                Axis Spatial
              </a>{' '}
              — The agentic layer for geospatial teams
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-sm">
              <a
                href="/blog/"
                className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
              >
                Projection Guides
              </a>
              <span className="hidden h-4 w-px bg-slate-300 sm:block" />
              <p className="flex items-center gap-1.5 text-slate-500">
                <span className="text-blue-500">●</span> Local by default — cloud processing only
                after an explicit choice
              </p>
              <span className="hidden h-4 w-px bg-slate-300 sm:block" />
              <p className="inline-flex items-center gap-1.5 text-slate-500">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                  />
                </svg>
                Data from EPSG Registry & PROJ
              </p>
            </div>
            <p className="text-xs text-slate-400">© {new Date().getFullYear()} Projection Finder</p>
          </div>
        </div>
      </footer>
      <FeedbackPanel status={result?.crs.status} onToast={showToast} />
      <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage(null)} />
      <Analytics />
      {import.meta.env.PROD && <SpeedInsights />}
    </div>
  )
}

export default App
