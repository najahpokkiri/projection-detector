import { useState, useCallback, useRef } from 'react'
import { clsx } from 'clsx'
import { LoadingMessage } from './AxisSpatialCTA'

interface FileDropzoneProps {
  onFileSelect: (file: File) => void
  isLoading?: boolean
  error?: string
}

// File extensions only - MIME types cause macOS Finder search issues
// Using extensions ensures all file types appear in Finder search results
const ACCEPTED_EXTENSIONS =
  '.zip,.shp,.dbf,.prj,.shx,' + // Shapefile components
  '.geojson,.json,' + // GeoJSON
  '.tif,.tiff,' + // GeoTIFF
  '.gpkg,' + // GeoPackage
  '.csv,' + // CSV
  '.xlsx,.xls' // Excel

const UploadIcon = () => (
  <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
    />
  </svg>
)

const SpinnerIcon = () => (
  <svg className="animate-spin-slow h-12 w-12" fill="none" viewBox="0 0 24 24">
    <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
    <path
      className="opacity-80"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
)

export function FileDropzone({ onFileSelect, isLoading, error }: FileDropzoneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragOver(false)

      const files = e.dataTransfer?.files
      if (files && files.length > 0) {
        onFileSelect(files[0])
      }
    },
    [onFileSelect]
  )

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files
      if (files && files.length > 0) {
        onFileSelect(files[0])
      }
    },
    [onFileSelect]
  )

  const handleClick = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleClick()
      }
    },
    [handleClick]
  )

  return (
    <div className="w-full">
      <div
        data-testid="dropzone"
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={clsx(
          'relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed bg-white p-16 text-center shadow-sm transition-all duration-300',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2',
          isDragOver
            ? 'dropzone-active scale-[1.02] border-blue-400 bg-blue-50 shadow-lg shadow-blue-500/10'
            : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50',
          isLoading && 'pointer-events-none'
        )}
      >
        {/* Crosshair overlay */}
        <div className="crosshair pointer-events-none absolute inset-0" />

        {/* Corner decorations */}
        <div className="pointer-events-none absolute left-4 top-4 h-8 w-8 border-l-2 border-t-2 border-slate-300 transition-colors" />
        <div className="pointer-events-none absolute right-4 top-4 h-8 w-8 border-r-2 border-t-2 border-slate-300 transition-colors" />
        <div className="pointer-events-none absolute bottom-4 left-4 h-8 w-8 border-b-2 border-l-2 border-slate-300 transition-colors" />
        <div className="pointer-events-none absolute bottom-4 right-4 h-8 w-8 border-b-2 border-r-2 border-slate-300 transition-colors" />

        <input
          ref={fileInputRef}
          type="file"
          data-testid="file-input"
          accept={ACCEPTED_EXTENSIONS}
          onChange={handleFileChange}
          className="sr-only"
          aria-label="File input"
        />

        {isLoading ? (
          <div className="relative flex flex-col items-center">
            {/* Scanning animation */}
            <div className="scan-line absolute inset-0" />

            <div className="text-blue-600">
              <SpinnerIcon />
            </div>
            <p className="font-display mt-6 text-xl text-slate-800">Analyzing File</p>
            <p className="mt-2 text-sm text-slate-500">Detecting coordinate reference system...</p>

            {/* Coordinate stream animation */}
            <div className="mt-4 flex flex-col items-center gap-1 overflow-hidden">
              <span className="coord-stream">[-122.4194, 37.7749]</span>
              <span className="coord-stream">[139.6917, 35.6895]</span>
              <span className="coord-stream">[-0.1276, 51.5074]</span>
              <span className="coord-stream">[151.2093, -33.8688]</span>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500"
                style={{ animationDelay: '0.2s' }}
              />
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500"
                style={{ animationDelay: '0.4s' }}
              />
            </div>

            <LoadingMessage />
          </div>
        ) : (
          <>
            <div
              className={clsx(
                'mx-auto flex h-20 w-20 items-center justify-center rounded-2xl transition-all duration-300',
                isDragOver ? 'scale-110 bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-500'
              )}
            >
              <UploadIcon />
            </div>
            <p className="font-display mt-6 text-2xl text-slate-800">
              Drop GIS file here or click to browse
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {[
                { label: 'Shapefile (.zip)', active: true },
                { label: 'GeoTIFF', active: true },
                { label: 'GeoJSON', active: true },
                { label: 'CSV', active: true },
                { label: 'GeoPackage', active: false },
              ].map((format) => (
                <span
                  key={format.label}
                  className={`rounded-full px-3 py-1 font-mono text-xs ring-1 transition-all duration-150 ${
                    format.active
                      ? 'bg-slate-100 text-slate-600 ring-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:ring-blue-200'
                      : 'cursor-not-allowed bg-slate-50 text-slate-400 ring-slate-100'
                  }`}
                  title={format.active ? `Supports ${format.label} files` : 'Coming soon'}
                >
                  {format.label}
                  {!format.active && <span className="ml-1 text-[10px]">(soon)</span>}
                </span>
              ))}
            </div>
            <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-2 text-sm text-blue-700 ring-1 ring-blue-200">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
              <span className="font-medium">100% Private</span>
              <span className="text-blue-600">— Detection runs locally by default</span>
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-red-50 p-4 ring-1 ring-red-200">
          <div className="flex-shrink-0 rounded-full bg-red-100 p-1">
            <svg className="h-4 w-4 text-red-600" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}
    </div>
  )
}
