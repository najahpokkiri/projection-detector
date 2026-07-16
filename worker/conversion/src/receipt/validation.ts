import { isConfirmedCrs, type ExecutionPlan, type VectorStep } from '../execution/protocol'
import { isSha256 } from '../domain/pf202'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> => object(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value)
const only = (value: unknown, required: readonly string[], optional: readonly string[]): value is Record<string, unknown> => object(value) && required.every((key) => key in value) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
const text = (value: unknown, maximum = 512): value is string => typeof value === 'string' && value.length <= maximum
const time = (value: unknown): value is string => text(value, 32) && timestamp.test(value) && !Number.isNaN(Date.parse(value))
const id = (value: unknown): value is string => typeof value === 'string' && uuid.test(value)
const artifact = (value: unknown): boolean => exact(value, ['id', 'mimeType', 'bytes', 'sha256', 'driver', 'relation']) && id(value.id) && text(value.mimeType, 127) && Number.isSafeInteger(value.bytes) && (value.bytes as number) >= 0 && typeof value.sha256 === 'string' && isSha256(value.sha256) && text(value.driver, 64) && (value.relation === null || text(value.relation, 128))
const noUnsafeText = (values: unknown): values is string[] => Array.isArray(values) && values.every((value) => text(value) && !/[\\\n\r\0]/.test(value))
const safeMetrics = (value: unknown): value is Record<string, number | boolean | null> => object(value) && Object.keys(value).length <= 32 && Object.entries(value).every(([key, part]) => /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(key) && (part === null || typeof part === 'boolean' || (typeof part === 'number' && Number.isFinite(part))))

export type ReceiptOutcome = 'succeeded' | 'failed' | 'cancelled'
export type ReceiptDocument = Record<string, unknown>

export function operationReceipt(step: VectorStep): Record<string, unknown> {
  if (step.operation === 'assign_crs') return { kind: step.operation, representation: ['-a_srs', step.crs], options: { crs: step.crs }, warnings: [], changes: ['CRS assigned'] }
  if (step.operation === 'repair') return { kind: step.operation, representation: ['-makevalid'], options: { strategy: step.strategy }, warnings: [], changes: ['invalid geometry repaired'] }
  if (step.operation === 'reproject') return { kind: step.operation, representation: ['-s_srs', step.sourceCrs, '-t_srs', step.targetCrs], options: { sourceCrs: step.sourceCrs, targetCrs: step.targetCrs }, warnings: [], changes: ['coordinates transformed'] }
  if (step.operation === 'convert') return { kind: step.operation, representation: ['-f', step.driver], options: { driver: step.driver }, warnings: [], changes: ['container changed'] }
  return { kind: step.operation, representation: ['zip'], options: { format: step.format }, warnings: [], changes: ['package created'] }
}

export function validateManifest(value: unknown): value is Record<string, unknown> {
  if (!exact(value, ['version', 'jobId', 'artifacts']) || value.version !== '1.0' || !id(value.jobId) || !Array.isArray(value.artifacts) || value.artifacts.length < 1) return false
  return value.artifacts.every((row) => only(row, ['id', 'role', 'objectKey', 'mimeType', 'bytes', 'sha256', 'driver', 'expiresAt', 'accessPurpose'], ['relation']) && id(row.id) && ['input', 'output', 'receipt', 'manifest', 'preview', 'sidecar'].includes(row.role as string) && text(row.objectKey) && new RegExp(`^${value.jobId}/(?:input|output|receipt|preview)/[^/].+$`).test(row.objectKey as string) && text(row.mimeType, 127) && Number.isSafeInteger(row.bytes) && (row.bytes as number) >= 0 && typeof row.sha256 === 'string' && isSha256(row.sha256) && text(row.driver, 64) && time(row.expiresAt) && ['upload', 'download', 'internal_processing', 'evidence'].includes(row.accessPurpose as string) && (row.relation === undefined || text(row.relation, 128)))
}

/** Exact-key semantic validation supplements the compatible v1 JSON schemas. */
export function validateReceipt(value: unknown): value is ReceiptDocument {
  const keys = ['version', 'jobId', 'attempt', 'correlationId', 'outcome', 'input', 'outputs', 'inspection', 'confirmedSourceCrs', 'targetCrs', 'operations', 'toolchain', 'resources', 'fidelity', 'createdAt', 'expiresAt', 'deletionDueAt', 'error']
  if (!exact(value, keys) || value.version !== '1.0' || !id(value.jobId) || !Number.isSafeInteger(value.attempt) || (value.attempt as number) < 1 || !id(value.correlationId) || !['succeeded', 'failed', 'cancelled'].includes(value.outcome as string) || !artifact(value.input) || !Array.isArray(value.outputs) || !value.outputs.every(artifact) || !time(value.createdAt) || !time(value.expiresAt) || !time(value.deletionDueAt)) return false
  const cleanupDelay = Date.parse(value.deletionDueAt as string) - Date.parse(value.createdAt as string)
  if ((value.expiresAt as string) <= (value.createdAt as string) || Date.parse(value.expiresAt as string) - Date.parse(value.createdAt as string) > 72 * 60 * 60_000 || cleanupDelay < 0 || cleanupDelay > 2 * 60 * 60_000) return false
  if (value.outcome === 'succeeded' ? (value.outputs.length === 0 || value.error !== null) : (value.outputs.length !== 0 || value.error === null)) return false
  if (!exact(value.inspection, ['driver', 'layers', 'bands', 'crsStatus', 'axisOrder']) || !text(value.inspection.driver, 64) || !Number.isSafeInteger(value.inspection.layers) || (value.inspection.layers as number) < 0 || !Number.isSafeInteger(value.inspection.bands) || (value.inspection.bands as number) < 0 || !['known', 'candidate', 'ambiguous', 'unknown', 'invalid'].includes(value.inspection.crsStatus as string) || !['xy', 'yx', 'unknown'].includes(value.inspection.axisOrder as string)) return false
  if (value.confirmedSourceCrs !== null && !isConfirmedCrs(value.confirmedSourceCrs)) return false
  if (value.targetCrs !== null && !isConfirmedCrs(value.targetCrs)) return false
  if (!Array.isArray(value.operations) || !value.operations.every((row) => exact(row, ['kind', 'representation', 'options', 'warnings', 'changes']) && ['assign_crs', 'repair', 'reproject', 'convert', 'package', 'compress_lossless', 'reduce_lossy'].includes(row.kind as string) && noUnsafeText(row.representation) && object(row.options) && noUnsafeText(row.warnings) && noUnsafeText(row.changes))) return false
  if (!exact(value.toolchain, ['gdal', 'proj', 'geos', 'imageDigest', 'drivers', 'grids']) || !text(value.toolchain.gdal, 128) || !text(value.toolchain.proj, 128) || !text(value.toolchain.geos, 128) || typeof value.toolchain.imageDigest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(value.toolchain.imageDigest) || !noUnsafeText(value.toolchain.drivers) || !noUnsafeText(value.toolchain.grids)) return false
  if (!exact(value.resources, ['durationMs', 'peakMemoryBytes', 'peakDiskBytes', 'retries']) || !Object.values(value.resources).every((part) => Number.isSafeInteger(part) && (part as number) >= 0)) return false
  if (!exact(value.fidelity, ['tier', 'passed', 'metrics', 'losses']) || !['F0', 'F1', 'F2', 'F3'].includes(value.fidelity.tier as string) || typeof value.fidelity.passed !== 'boolean' || !safeMetrics(value.fidelity.metrics) || !noUnsafeText(value.fidelity.losses) || value.fidelity.losses.length > 32) return false
  return value.outcome !== 'succeeded' || value.fidelity.passed === true
}

export function receiptOperations(plan: ExecutionPlan): Record<string, unknown>[] { return plan.operations.map(operationReceipt) }
