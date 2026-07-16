import { canonicalJsonWithSha256, sha256Hex } from './canonical'
import { validateManifest, validateReceipt, type ReceiptDocument } from './validation'
import type { ExecutionPlan } from '../execution/protocol'
import type { OperationEvidence } from '../execution/service'

export type EvidenceArtifact = { id: string; role: 'input' | 'output' | 'manifest' | 'receipt'; objectKey: string; mimeType: string; bytes: number; sha256: string; driver: string; accessPurpose: 'upload' | 'download' | 'evidence'; relation: string | null; expiresAt: string }
export type FinalizationContext = { jobId: string; attempt: number; correlationId: string; input: EvidenceArtifact; output: EvidenceArtifact; plan: ExecutionPlan; operations: OperationEvidence[]; createdAt: string; expiresAt: string; inputCleanupDueAt: string; inspection: { driver: string; layers: number; bands: number; crsStatus: 'known' | 'candidate' | 'ambiguous' | 'unknown' | 'invalid'; axisOrder: 'xy' | 'yx' | 'unknown' }; confirmedSourceCrs: string | null; toolchain: { gdal: string; proj: string; geos: string; imageDigest: string; drivers: string[]; grids: string[] }; resources: { durationMs: number; peakMemoryBytes: number; peakDiskBytes: number; retries: number }; fidelity: { tier: 'F0' | 'F1' | 'F2' | 'F3'; passed: boolean; metrics: Record<string, unknown>; losses: string[] } }

const artifactReceipt = (value: EvidenceArtifact) => ({ id: value.id, mimeType: value.mimeType, bytes: value.bytes, sha256: value.sha256, driver: value.driver, relation: value.relation })
const artifactManifest = (value: EvidenceArtifact) => ({ id: value.id, role: value.role, objectKey: value.objectKey, mimeType: value.mimeType, bytes: value.bytes, sha256: value.sha256, driver: value.driver, expiresAt: value.expiresAt, accessPurpose: value.accessPurpose, ...(value.relation === null ? {} : { relation: value.relation }) })

export async function buildFinalizationDocuments(context: FinalizationContext): Promise<{ manifest: { canonical: string; bytes: ArrayBuffer; sha256: string }; receipt: { canonical: string; bytes: ArrayBuffer; sha256: string }; receiptDocument: ReceiptDocument }> {
  if (context.inspection.driver !== context.input.driver) throw new Error('PF205_CANONICAL_DRIVER_MISMATCH')
  const planTarget = context.plan.operations.filter((step) => step.operation === 'reproject').at(-1)
  const targetCrs = planTarget && planTarget.operation === 'reproject' ? planTarget.targetCrs : null
  const planSource = context.plan.operations.find((step) => step.operation === 'assign_crs' || step.operation === 'reproject')
  const confirmedSourceCrs = context.confirmedSourceCrs ?? (planSource?.operation === 'assign_crs' ? planSource.crs : planSource?.operation === 'reproject' ? planSource.sourceCrs : null)
  if (Date.parse(context.inputCleanupDueAt) > Date.parse(context.createdAt) + 2 * 60 * 60_000) throw new Error('PF205_INPUT_CLEANUP_DEADLINE_DENIED')
  const manifest = { version: '1.0', jobId: context.jobId, artifacts: [artifactManifest(context.input), artifactManifest(context.output)] }
  if (!validateManifest(manifest)) throw new Error('PF205_INVALID_MANIFEST')
  const manifestBytes = await canonicalJsonWithSha256(manifest)
  const receiptDocument: ReceiptDocument = { version: '1.0', jobId: context.jobId, attempt: context.attempt, correlationId: context.correlationId, outcome: 'succeeded', input: artifactReceipt(context.input), outputs: [artifactReceipt(context.output)], inspection: context.inspection, confirmedSourceCrs, targetCrs, operations: context.operations, toolchain: context.toolchain, resources: context.resources, fidelity: context.fidelity, createdAt: context.createdAt, expiresAt: context.expiresAt, deletionDueAt: context.inputCleanupDueAt, error: null }
  if (!validateReceipt(receiptDocument)) throw new Error('PF205_INVALID_RECEIPT')
  const receiptBytes = await canonicalJsonWithSha256(receiptDocument)
  return { manifest: manifestBytes, receipt: receiptBytes, receiptDocument }
}

export async function verifyObjectBytes(object: { body: ReadableStream<Uint8Array> | null; size: number } | null, expected: Pick<EvidenceArtifact, 'bytes' | 'sha256'>): Promise<boolean> {
  if (!object || !object.body || object.size !== expected.bytes) return false
  const bytes = await new Response(object.body).arrayBuffer()
  return bytes.byteLength === expected.bytes && await sha256Hex(bytes) === expected.sha256
}
