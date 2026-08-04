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

export function ConversionPanel({ file, fileSha256, detectedCrs, onReset }: ConversionPanelProps) {
  const [phase, setPhase] = useState<PanelPhase>('idle')
  const [job, setJob] = useState<ConversionJob | null>(null)
  const [ownerCapability, setOwnerCapability] = useState<string | null>(null)
  const [inspection, setInspection] = useState<InspectionResult | null>(null)
  const [confirmedCrs, setConfirmedCrs] = useState<string>('')
  const [selectedOperations, setSelectedOperations] = useState<string[]>(['convert'])
  const [targetCrs, setTargetCrs] = useState<string>('')
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showPanel, setShowPanel] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const startConversion = useCallback(async () => {
    if (!file || !fileSha256) return
    setError(null)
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
      if (selectedOperations.includes('convert')) operations.push({ operation: 'convert', driver: 'GeoJSON' })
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
          const dl = await downloadFile(job.id, ownerCapability, finalJob.artifacts[0])
          setDownloadUrl(dl.url)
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
  }, [job, ownerCapability, confirmedCrs, selectedOperations, targetCrs])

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

  if (!showPanel) {
    return (
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-display text-lg text-slate-800">Server Conversion</h3>
        <p className="mt-2 text-sm text-slate-600">
          Convert this file on the server using GDAL. The file is uploaded securely and deleted after processing.
          This is an explicit opt-in cloud operation — your file leaves your browser.
        </p>
        <button
          onClick={() => setShowPanel(true)}
          className="mt-3 rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
        >
          Show Server Conversion Options
        </button>
      </div>
    )
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg text-slate-800">Server Conversion</h3>
        {job && phase !== 'succeeded' && phase !== 'failed' && phase !== 'cancelled' && (
          <button
            onClick={handleCancel}
            className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
          >
            Cancel
          </button>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {phase === 'idle' && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">
            Convert this file on the server using GDAL. The file is uploaded securely and deleted after processing.
          </p>
          <button
            onClick={startConversion}
            className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Start Server Conversion
          </button>
        </div>
      )}

      {phase !== 'idle' && phase !== 'confirming' && phase !== 'succeeded' && (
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
          <p className="mt-2 text-sm text-slate-600">
            {job ? `${job.state} — ${job.progress.stage}` : 'Starting...'}
          </p>
        </div>
      )}

      {phase === 'confirming' && inspection && (
        <div className="mt-4 space-y-4">
          <div className="rounded-lg bg-blue-50 p-4 ring-1 ring-blue-200">
            <p className="text-sm font-medium text-blue-800">Inspection Complete</p>
            <p className="mt-1 text-sm text-blue-600">
              Driver: {inspection.driver} • CRS: {inspection.crs.authority ?? 'unknown'} • Confidence: {(inspection.crs.confidence * 100).toFixed(0)}%
            </p>
            {inspection.crs.requiresConfirmation && (
              <p className="mt-1 text-xs text-amber-600">CRS requires confirmation</p>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">Source CRS (confirm or correct)</label>
            <input
              type="text"
              value={confirmedCrs}
              onChange={(e) => setConfirmedCrs(e.target.value)}
              placeholder="e.g. EPSG:4326"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">Operations</label>
            <div className="mt-1 flex flex-wrap gap-2">
              {[
                { id: 'assign_crs', label: 'Assign CRS' },
                { id: 'repair', label: 'Repair Geometry' },
                { id: 'reproject', label: 'Reproject' },
                { id: 'convert', label: 'Convert Format' },
                { id: 'package', label: 'Package as ZIP' },
              ].map((op) => (
                <button
                  key={op.id}
                  onClick={() => toggleOperation(op.id)}
                  className={`rounded-full px-3 py-1 text-sm ring-1 transition ${
                    selectedOperations.includes(op.id)
                      ? 'bg-blue-100 text-blue-700 ring-blue-300'
                      : 'bg-slate-50 text-slate-500 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>

          {selectedOperations.includes('reproject') && (
            <div>
              <label className="text-sm font-medium text-slate-700">Target CRS</label>
              <input
                type="text"
                value={targetCrs}
                onChange={(e) => setTargetCrs(e.target.value)}
                placeholder="e.g. EPSG:3857"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <button
            onClick={handleConfirmAndSubmit}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Confirm & Submit
          </button>
        </div>
      )}

      {phase === 'succeeded' && (
        <div className="mt-4">
          <div className="rounded-lg bg-green-50 p-4 ring-1 ring-green-200">
            <p className="text-sm font-medium text-green-800">Conversion Succeeded</p>
            <p className="mt-1 text-sm text-green-600">
              {job?.operationSummary.join(', ')}
            </p>
          </div>
          {downloadUrl && (
            <a
              href={downloadUrl}
              className="mt-3 inline-block rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"
            >
              Download Result
            </a>
          )}
          <button
            onClick={onReset}
            className="ml-3 inline-block rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            New Conversion
          </button>
        </div>
      )}

      {phase === 'cancelled' && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">Conversion cancelled.</p>
          <button
            onClick={onReset}
            className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            New Conversion
          </button>
        </div>
      )}
    </div>
  )
}
