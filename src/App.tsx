import { useCallback, useState, useEffect } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { useFileParser } from '@/hooks/useFileParser'
import { FileDropzone } from '@/components/features/FileDropzone'
import { FAQ } from '@/components/features/FAQ'
import { HowItWorks } from '@/components/features/HowItWorks'
import { SupportedFormats } from '@/components/features/SupportedFormats'
import { CRSDisplay } from '@/components/features/CRSDisplay'
import { MapPreview } from '@/components/features/MapPreview'
import { Toast } from '@/components/common/Toast'
import { transformFeaturesToWGS84, transformBBoxToWGS84 } from '@/services/transformService'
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

const GlobeIcon = () => (
  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418"
    />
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
    selectCandidate,
    reset,
  } = useFileParser()

  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [toastType, setToastType] = useState<'success' | 'error'>('success')
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 })

  // Parallax effect for background
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const x = (e.clientX / window.innerWidth - 0.5) * 20
      const y = (e.clientY / window.innerHeight - 0.5) * 20
      setMousePosition({ x, y })
    }
    window.addEventListener('mousemove', handleMouseMove)
    return () => window.removeEventListener('mousemove', handleMouseMove)
  }, [])

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToastMessage(null) // Reset to trigger new toast
    setTimeout(() => {
      setToastMessage(message)
      setToastType(type)
    }, 10)
  }

  const handleFileSelect = useCallback(
    async (file: File) => {
      await parseFile(file)
    },
    [parseFile]
  )

  const handleSelectCandidate = useCallback(
    (candidate: CRSCandidate) => {
      selectCandidate(candidate)
    },
    [selectCandidate]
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
        showToast(
          success ? `Reprojected from EPSG:${epsg} → WGS84 and downloaded` : 'Failed to export',
          success ? 'success' : 'error'
        )
      }
    }
  }, [result, fileName, selectedCandidate])

  // Get features for map preview
  const previewFeatures = result?.features
    ? result.crs.status === 'FOUND' && result.crs.epsg
      ? transformFeaturesToWGS84(result.features, result.crs.epsg)
      : selectedCandidate
        ? transformFeaturesToWGS84(result.features, selectedCandidate.epsg)
        : result.features
    : undefined

  // Transform bbox to WGS84 for map display
  const previewBBox = result?.bbox
    ? result.crs.status === 'FOUND' && result.crs.epsg
      ? transformBBoxToWGS84(result.bbox, result.crs.epsg)
      : selectedCandidate
        ? transformBBoxToWGS84(result.bbox, selectedCandidate.epsg)
        : result.bbox
    : undefined

  // Get CRS info for display
  const displayEpsg = result?.crs.epsg ?? selectedCandidate?.epsg
  const displayCRS = displayEpsg ? getCRSDefinition(displayEpsg) : undefined

  return (
    <div
      className="topo-pattern topo-pattern-animated min-h-screen bg-[var(--cream-50)]"
      style={{
        backgroundPosition: `${mousePosition.x}px ${mousePosition.y}px, ${mousePosition.x * 0.5}px ${mousePosition.y * 0.5}px, ${mousePosition.x * 0.3}px ${mousePosition.y * 0.3}px`,
      }}
    >
      {/* Header */}
      <header className="relative border-b border-slate-200 bg-white/80 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-6 py-5">
          <div className="flex items-center justify-between">
            <button
              onClick={reset}
              className="group flex items-center gap-4 rounded-lg transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
              title="Go to home"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-teal-600 text-white shadow-lg shadow-teal-500/20 transition-transform group-hover:scale-105">
                <GlobeIcon />
              </div>
              <div className="text-left">
                <h1 className="font-display text-2xl tracking-tight text-slate-800">
                  Projection Finder
                </h1>
                <p className="text-sm text-slate-500">
                  Find the projection of Shapefiles, GeoTIFFs & GeoJSON{' '}
                  <span className="text-teal-600">— 100% in-browser</span>
                </p>
              </div>
            </button>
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
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {!result ? (
          <div className="animate-fade-in">
            <FileDropzone
              onFileSelect={handleFileSelect}
              isLoading={isLoading}
              error={error ?? undefined}
            />
            <HowItWorks />
            <SupportedFormats />
            <FAQ />
          </div>
        ) : (
          <div className="space-y-6">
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
                      <span className="font-mono text-xs uppercase tracking-wider text-teal-600">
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
                    <span className="text-teal-600">[</span>
                    {result.bbox[0].toFixed(2)}, {result.bbox[1].toFixed(2)}
                    <span className="text-teal-600">]</span>
                    <span className="mx-1 text-slate-300">→</span>
                    <span className="text-teal-600">[</span>
                    {result.bbox[2].toFixed(2)}, {result.bbox[3].toFixed(2)}
                    <span className="text-teal-600">]</span>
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
                <CRSDisplay
                  result={result.crs}
                  selectedCandidate={selectedCandidate ?? undefined}
                  onSelectCandidate={handleSelectCandidate}
                />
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
                    <span className="text-teal-600">EPSG:{displayEpsg}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Export Options */}
            <div className="animate-fade-in animate-delay-300 card rounded-xl p-6">
              <div className="section-divider mb-5">
                <h3 className="font-display text-lg tracking-tight text-slate-800">Export</h3>
              </div>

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

                <button
                  onClick={handleDownloadReport}
                  className="btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium"
                >
                  <DocumentIcon />
                  Download Report
                </button>

                {result.features && (result.crs.epsg || selectedCandidate?.epsg) && (
                  <button
                    onClick={handleDownloadGeoJSON}
                    className="btn-primary inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-teal-500 to-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-teal-500/20 transition-all hover:shadow-lg hover:shadow-teal-500/30"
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
              </div>

              {/* WKT Preview */}
              {(result.crs.wkt ||
                (selectedCandidate && getCRSDefinition(selectedCandidate.epsg)?.wkt)) && (
                <div className="mt-6">
                  <p className="mb-3 font-mono text-xs uppercase tracking-wider text-slate-500">
                    WKT Definition
                  </p>
                  <pre className="max-h-32 overflow-auto rounded-lg bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200">
                    {getWKT(result, selectedCandidate ?? undefined)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Axis Spatial Branding Section */}
      <section className="border-t border-slate-200 bg-gradient-to-b from-slate-50 to-slate-100 py-12">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <img
            src="/axis-spatial-logo-banner.png"
            alt="Axis Spatial"
            className="mx-auto mb-6 h-12 w-auto"
          />
          <h2 className="font-display text-2xl tracking-tight text-slate-800">
            Need Help with Complex Geospatial Challenges?
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">
            Axis Spatial is a geospatial consultancy specializing in custom GIS development, data
            processing pipelines, and enterprise solutions. We built Projection Finder to help our
            fellow professionals work more efficiently.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
            <a
              href="https://axisspatial.com/services"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-teal-500 to-teal-600 px-6 py-3 font-medium text-white shadow-lg shadow-teal-500/20 transition-all hover:shadow-xl hover:shadow-teal-500/30"
            >
              Explore Our Services
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M14 5l7 7m0 0l-7 7m7-7H3"
                />
              </svg>
            </a>
            <a
              href="https://axisspatial.com/contact"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-3 font-medium text-slate-700 transition-all hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
            >
              Get a Quote
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white/60 py-6">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-sm text-slate-500">
              <span className="text-teal-500">●</span> All processing happens locally in your
              browser — files never leave your device.
            </p>
            {/* Source of Truth badge */}
            <p className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 font-mono text-xs text-slate-500">
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
              Data sourced from EPSG Registry & PROJ
            </p>
            <p className="text-xs text-slate-400">
              © {new Date().getFullYear()} Projection Finder — A free tool by{' '}
              <a
                href="https://axisspatial.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-teal-600 hover:text-teal-700 hover:underline"
              >
                Axis Spatial
              </a>
            </p>
          </div>
        </div>
      </footer>
      <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage(null)} />
      <Analytics />
      {import.meta.env.PROD && <SpeedInsights />}
    </div>
  )
}

export default App
