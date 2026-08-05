import { useState, useCallback, useRef } from 'react'
import {
  createConversion,
  uploadFile,
  completeUpload,
  requestInspection,
  getJobStatus,
  submitConversion,
  pollJobStatus,
  cancelJob,
  downloadFile,
  contentTypeForFile,
  type ConversionJob,
  type InspectionResult,
  type ConversionOperation,
} from '@/services/serverConversionClient'

interface ConversionPanelProps {
  file: File | null
  fileSha256: string | null
  detectedCrs: string | null
  onReset: () => void
}

type PanelPhase = 'idle' | 'creating' | 'uploading' | 'inspecting' | 'confirming' | 'submitting' | 'running' | 'succeeded' | 'failed' | 'cancelled'

const OPERATIONS = [
  { id: 'assign_crs', label: 'Assign CRS', icon: 'tag', desc: 'Write the source CRS into the file metadata' },
  { id: 'repair', label: 'Repair Geometry', icon: 'wrench', desc: 'Fix invalid geometries using MakeValid' },
  { id: 'reproject', label: 'Reproject', icon: 'layers', desc: 'Transform coordinates to a different CRS' },
  { id: 'convert', label: 'Convert Format', icon: 'file-output', desc: 'Change file format (GeoJSON, GPKG)' },
  { id: 'package', label: 'Package as ZIP', icon: 'archive', desc: 'Bundle output into a ZIP archive' },
]

const STAGE_LABELS: Record<string, string> = {
  upload: 'Uploading file to server',
  inspect: 'Inspecting file with GDAL',
  await_confirmation: 'Waiting for CRS confirmation',
  queued: 'Queued for processing',
  execute: 'Running GDAL conversion',
  validate: 'Validating output',
  complete: 'Finalizing',
  cancel: 'Cancelling',
  cleanup: 'Cleaning up',
  finalize: 'Finalizing output',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function OpIcon({ name }: { name: string }) {
  const common = 'w-4 h-4'
  switch (name) {
    case 'tag':
      return (<svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l8.59-8.59a1 1 0 0 0 0-1.41z"/><circle cx="7" cy="7" r="1.5"/></svg>)
    case 'wrench':
      return (<svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.1 2.1-2.8-2.8z"/></svg>)
    case 'layers':
      return (<svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>)
    case 'file-output':
      return (<svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l3 3 3-3"/><path d="M12 12v6"/></svg>)
    case 'archive':
      return (<svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><line x1="10" y1="12" x2="14" y2="12"/></svg>)
    default:
      return null
  }
}

export function ConversionPanel({ file, fileSha256, detectedCrs, onReset }: ConversionPanelProps) {
  const [phase, setPhase] = useState<PanelPhase>('idle')
  const [job, setJob] = useState<ConversionJob | null>(null)
  const [ownerCapability, setOwnerCapability] = useState<string | null>(null)
  const [inspection, setInspection] = useState<InspectionResult | null>(null)
  const [confirmedCrs, setConfirmedCrs] = useState<string>('')
  const [selectedOperations, setSelectedOperations] = useState<string[]>(['convert'])
  const [targetCrs, setTargetCrs] = useState<string>('')
  const [outputFormat, setOutputFormat] = useState<string>('geojson')
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const startConversion = useCallback(async () => {
    if (!file || !fileSha256) return
    setError(null)
    setDownloadError(null)
    setDownloadUrl(null)
    setPhase('creating')
    abortRef.current = new AbortController()

    try {
      const created = await createConversion({
        bytes: file.size,
        sha256: fileSha256,
        contentType: contentTypeForFile(file),
      })
      setJob(created.job)
      setOwnerCapability(created.ownerCapability)

      setPhase('uploading')
      await uploadFile(created.upload.url, created.upload.headers, file)

      setPhase('inspecting')
      const completed = await completeUpload(
        created.job.id, created.ownerCapability,
        created.job.artifacts[0], file.size, fileSha256,
      )
      setJob(completed)

      const inspectionResult = await requestInspection(created.job.id, created.ownerCapability)
      setInspection(inspectionResult.inspection ?? null)

      const updatedJob = await getJobStatus(created.job.id, created.ownerCapability)
      setJob(updatedJob)

      if (updatedJob.state === 'NEEDS_CONFIRMATION' && inspectionResult.inspection) {
        setConfirmedCrs(inspectionResult.inspection.crs.authority ?? detectedCrs ?? '')
        setPhase('confirming')
      } else if (updatedJob.state === 'READY') {
        setConfirmedCrs(detectedCrs ?? '')
        setPhase('confirming')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed')
      setPhase('failed')
    }
  }, [file, fileSha256, detectedCrs])

  const handleConfirmAndSubmit = useCallback(async () => {
    if (!job || !ownerCapability || !confirmedCrs) return
    setError(null)
    setPhase('submitting')

    try {
      const operations: ConversionOperation[] = []
      if (selectedOperations.includes('assign_crs')) operations.push({ operation: 'assign_crs', crs: confirmedCrs })
      if (selectedOperations.includes('repair')) operations.push({ operation: 'repair' })
      if (selectedOperations.includes('reproject') && targetCrs) operations.push({ operation: 'reproject', sourceCrs: confirmedCrs, targetCrs })
      if (selectedOperations.includes('convert')) operations.push({ operation: 'convert', driver: outputFormat === 'gpkg' ? 'GPKG' : 'GeoJSON' })
      if (selectedOperations.includes('package')) operations.push({ operation: 'package' })

      const submitted = await submitConversion(
        job.id, ownerCapability, operations,
        confirmedCrs, targetCrs || null,
        job.artifacts[0] ?? '', job.revision,
      )
      setJob(submitted)
      setPhase('running')

      const finalJob = await pollJobStatus(
        job.id, ownerCapability,
        (updated) => setJob(updated),
        abortRef.current?.signal,
      )
      setJob(finalJob)

      if (finalJob.state === 'SUCCEEDED') {
        setPhase('succeeded')
        if (finalJob.artifacts.length > 0) {
          try {
            const artifactId = finalJob.outputArtifactId ?? finalJob.artifacts[finalJob.artifacts.length - 1] ?? finalJob.artifacts[0]
            const dl = await downloadFile(job.id, ownerCapability, artifactId)
            setDownloadUrl(dl.url)
          } catch {
            setDownloadError('Download link expired or unavailable. Try again.')
          }
        }
      } else if (finalJob.state === 'CANCELLED') {
        setPhase('cancelled')
      } else {
        setError(finalJob.error?.code ?? 'Conversion failed')
        setPhase('failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submit failed')
      setPhase('failed')
    }
  }, [job, ownerCapability, confirmedCrs, selectedOperations, targetCrs, outputFormat])

  const handleCancel = useCallback(async () => {
    if (!job || !ownerCapability) return
    abortRef.current?.abort()
    try {
      await cancelJob(job.id, ownerCapability)
      setPhase('cancelled')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed')
    }
  }, [job, ownerCapability])

  const toggleOperation = useCallback((op: string) => {
    setSelectedOperations((prev) => prev.includes(op) ? prev.filter((o) => o !== op) : [...prev, op])
  }, [])

  if (!file || !fileSha256) return null

  const progressPercent = job?.progress.percent ?? 0
  const stageLabel = job ? STAGE_LABELS[job.progress.stage] ?? job.progress.stage : 'Starting...'
  const fileFormat = file.name.toLowerCase().endsWith('.zip') ? 'Shapefile' : file.name.toLowerCase().endsWith('.tif') || file.name.toLowerCase().endsWith('.tiff') ? 'GeoTIFF' : file.name.toLowerCase().endsWith('.geojson') || file.name.toLowerCase().endsWith('.json') ? 'GeoJSON' : file.name.split('.').pop()?.toUpperCase() ?? 'file'
  const inputCrs = inspection?.crs.authority ?? detectedCrs ?? 'unknown'

  const isActive = phase !== 'idle' && phase !== 'succeeded' && phase !== 'failed' && phase !== 'cancelled'

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <svg className="h-5 w-5 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
            <line x1="12" y1="22.08" x2="12" y2="12"/>
          </svg>
          <h3 className="font-display text-lg text-slate-800">Server-Side Conversion</h3>
        </div>
        {isActive && (
          <button
            onClick={handleCancel}
            className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
          >
            Cancel
          </button>
        )}
      </div>

      {}
      <div className="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm">
        <span className="font-medium text-slate-700">{file.name}</span>
        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">{fileFormat}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">{formatBytes(file.size)}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">CRS: {inputCrs}</span>
      </div>

      {error && (
        <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {}
      {phase === 'idle' && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">
            Convert this file using GDAL on the server. Your file is uploaded securely, processed, and deleted within hours.
            This is an explicit opt-in cloud operation — your file leaves your browser.
          </p>
          <button
            onClick={startConversion}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            Upload & Inspect File
          </button>
        </div>
      )}

      {}
      {isActive && phase !== 'confirming' && (
        <div className="mt-4">
          {}
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <StepDot label="Upload" active={phase === 'creating' || phase === 'uploading'} done={phase !== 'creating' && phase !== 'uploading'} />
            <StepLine done={phase !== 'creating' && phase !== 'uploading' && phase !== 'inspecting'} />
            <StepDot label="Inspect" active={phase === 'inspecting'} done={phase === 'submitting' || phase === 'running'} />
            <StepLine done={phase === 'running'} />
            <StepDot label="Convert" active={phase === 'submitting' || phase === 'running'} done={false} />
            <StepLine done={false} />
            <StepDot label="Download" active={false} done={false} />
          </div>

          {}
          <div className="mt-4">
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="text-sm tabular-nums text-slate-500">{progressPercent}%</span>
            </div>
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-blue-500" />
              {stageLabel}
            </p>
          </div>
        </div>
      )}

      {}
      {phase === 'confirming' && inspection && (
        <div className="mt-4 space-y-5">
          {}
          <div className="rounded-lg bg-blue-50 p-4 ring-1 ring-blue-200">
            <div className="flex items-center gap-2">
              <svg className="h-4 w-4 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <p className="text-sm font-medium text-blue-800">Inspection Complete</p>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              <InfoChip label="Driver" value={inspection.driver} />
              <InfoChip label="CRS" value={inspection.crs.authority ?? 'unknown'} />
              <InfoChip label="Confidence" value={`${(inspection.crs.confidence * 100).toFixed(0)}%`} />
              {inspection.layers && inspection.layers.length > 0 && (
                <InfoChip label="Features" value={String(inspection.layers[0].featureCount ?? '?')} />
              )}
              {inspection.extent && (
                <InfoChip label="Extent" value={inspection.extent.map((v) => v.toFixed(0)).join(', ')} />
              )}
            </div>
            {inspection.crs.requiresConfirmation && (
              <p className="mt-2 text-xs text-amber-600">
                The detected CRS requires your confirmation before conversion.
              </p>
            )}
          </div>

          {}
          <div className="rounded-lg border border-slate-200 p-4">
            <label className="text-sm font-medium text-slate-700">Source CRS</label>
            <p className="mt-1 text-xs text-slate-500">Confirm or correct the CRS detected by GDAL</p>
            <input
              type="text"
              value={confirmedCrs}
              onChange={(e) => setConfirmedCrs(e.target.value)}
              placeholder="e.g. EPSG:4326"
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          {}
          <div>
            <label className="text-sm font-medium text-slate-700">Conversion Operations</label>
            <p className="mt-1 text-xs text-slate-500">Select one or more operations to apply</p>
            <div className="mt-3 grid gap-2">
              {OPERATIONS.map((op) => {
                const selected = selectedOperations.includes(op.id)
                return (
                  <button
                    key={op.id}
                    onClick={() => toggleOperation(op.id)}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition ${
                      selected
                        ? 'border-blue-300 bg-blue-50 ring-1 ring-blue-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border ${
                      selected ? 'border-blue-500 bg-blue-500' : 'border-slate-300'
                    }`}>
                      {selected && (
                        <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <OpIcon name={op.icon} />
                        <span className="text-sm font-medium text-slate-800">{op.label ?? op.id}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{op.desc}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {}
          {selectedOperations.includes('reproject') && (
            <div className="rounded-lg border border-slate-200 p-4">
              <label className="text-sm font-medium text-slate-700">Target CRS</label>
              <p className="mt-1 text-xs text-slate-500">The CRS to reproject coordinates into</p>
              <input
                type="text"
                value={targetCrs}
                onChange={(e) => setTargetCrs(e.target.value)}
                placeholder="e.g. EPSG:3857 (Web Mercator)"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          )}

          {}
          {selectedOperations.includes('convert') && (
            <div className="rounded-lg border border-slate-200 p-4">
              <label className="text-sm font-medium text-slate-700">Output Format</label>
              <p className="mt-1 text-xs text-slate-500">Choose the output file format</p>
              <div className="mt-2 flex gap-2">
                {['geojson', 'gpkg'].map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() => setOutputFormat(fmt)}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                      outputFormat === fmt
                        ? 'border-blue-300 bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {fmt === 'geojson' ? 'GeoJSON' : 'GeoPackage (.gpkg)'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {}
          <div className="rounded-lg bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Conversion Summary</p>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span className="font-medium text-slate-700">{fileFormat}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-slate-600">{confirmedCrs || '—'}</span>
              <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
              {selectedOperations.includes('reproject') && targetCrs ? (
                <>
                  <span className="font-mono text-slate-600">{targetCrs}</span>
                  <span className="text-slate-400">·</span>
                </>
              ) : null}
              {selectedOperations.includes('convert') && (
                <span className="font-medium text-slate-700">{outputFormat === 'geojson' ? 'GeoJSON' : 'GeoPackage'}</span>
              )}
              {selectedOperations.includes('package') && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">ZIP</span>
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedOperations.map((opId) => {
                const op = OPERATIONS.find((o) => o.id === opId)
                return op ? (
                  <span key={opId} className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                    {op.label ?? op.id}
                  </span>
                ) : null
              })}
            </div>
          </div>

          {}
          <button
            onClick={handleConfirmAndSubmit}
            disabled={!confirmedCrs || (selectedOperations.includes('reproject') && !targetCrs)}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            Run Conversion on Server
          </button>
        </div>
      )}

      {}
      {phase === 'succeeded' && (
        <div className="mt-4 space-y-4">
          <div className="flex items-center gap-2 rounded-lg bg-green-50 p-4 ring-1 ring-green-200">
            <svg className="h-5 w-5 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            <div>
              <p className="text-sm font-medium text-green-800">Conversion Complete</p>
              <p className="mt-0.5 text-xs text-green-600">
                {job?.operationSummary.join(' → ') || 'File converted successfully'}
              </p>
            </div>
          </div>

          {downloadUrl && (
            <a
              href={downloadUrl}
              className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-3 text-sm font-medium text-white hover:bg-slate-900"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Download Converted File
            </a>
          )}

          {downloadError && !downloadUrl && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700 ring-1 ring-amber-200">
              {downloadError}
            </div>
          )}

          <button
            onClick={onReset}
            className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Start New Conversion
          </button>
        </div>
      )}

      {}
      {phase === 'cancelled' && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">Conversion cancelled. Your uploaded file will be deleted.</p>
          <button
            onClick={onReset}
            className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            Start New Conversion
          </button>
        </div>
      )}

      {}
      {phase === 'failed' && (
        <div className="mt-4">
          <button
            onClick={onReset}
            className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Try Again
          </button>
        </div>
      )}
    </div>
  )
}

function StepDot({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <div className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-medium ${
        done ? 'bg-green-500 text-white' : active ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-400'
      }`}>
        {done ? (
          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        ) : (
          <span>{label.charAt(0)}</span>
        )}
      </div>
      <span className={`text-xs ${active ? 'font-medium text-slate-700' : done ? 'text-slate-500' : 'text-slate-400'}`}>
        {label}
      </span>
    </div>
  )
}

function StepLine({ done }: { done: boolean }) {
  return (
    <div className={`h-0.5 flex-1 rounded-full ${done ? 'bg-green-400' : 'bg-slate-200'}`} />
  )
}

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}:</span>
      <span className="text-sm font-medium text-slate-700">{value}</span>
    </div>
  )
}
