import type { ArtifactWithCleanup, ConversionJobRepository } from '../repository/job-repository'
import { buildFinalizationDocuments, verifyObjectBytes, type EvidenceArtifact, type FinalizationContext } from './service'

type Bucket = { get(key: string): Promise<{ body: ReadableStream<Uint8Array> | null; size: number } | null>; put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string }; onlyIf: { etagDoesNotMatch: '*' } }): Promise<unknown>; delete(key: string): Promise<void> }
export type FinalizationWrite = Omit<ArtifactWithCleanup, 'role' | 'sha256' | 'byteCount' | 'mimeType' | 'driver' | 'accessPurpose' | 'relation'> & { objectKey: string }
export type FinalizationRequest = { context: Omit<FinalizationContext, 'manifest' | 'receipt'>; output: ArtifactWithCleanup; manifest: FinalizationWrite; receipt: FinalizationWrite }
export type FinalizationRecordOwnership = 'none' | 'owned' | 'unknown'

function evidence(write: FinalizationWrite, bytes: { bytes: ArrayBuffer; sha256: string }, role: 'manifest' | 'receipt'): ArtifactWithCleanup {
  return { ...write, role, mimeType: 'application/json', byteCount: bytes.bytes.byteLength, sha256: bytes.sha256, driver: 'ProjectionFinder evidence', accessPurpose: 'evidence', relation: 'pf205:finalization' }
}

async function putImmutable(bucket: Bucket, key: string, bytes: ArrayBuffer, sha256: string): Promise<boolean> {
  // R2's conditional put closes the read/check/write race. A conditional miss
  // is an idempotent replay only when the exact canonical bytes already exist.
  const result = await bucket.put(key, bytes, { httpMetadata: { contentType: 'application/json' }, onlyIf: { etagDoesNotMatch: '*' } })
  const existing = await bucket.get(key)
  if (!existing || !await verifyObjectBytes(existing, { bytes: bytes.byteLength, sha256 })) throw new Error('PF205_FINALIZATION_CONFLICT')
  return result !== null
}

/** Finalization is content-addressed and replay-safe: unequal existing bytes refuse success. */
export async function finalizeSucceededAttempt(bucket: Bucket, repository: ConversionJobRepository, request: FinalizationRequest): Promise<{ manifest: ArtifactWithCleanup; receipt: ArtifactWithCleanup; createdKeys: string[]; createdRecords: boolean; recordOwnership: FinalizationRecordOwnership }> {
  const { context, output } = request
  if (!context.fidelity.passed || !await verifyObjectBytes(await bucket.get(context.input.objectKey), context.input) || !await verifyObjectBytes(await bucket.get(context.output.objectKey), context.output)) throw new Error('PF205_ARTIFACT_TAMPERED_OR_MISSING')
  const documents = await buildFinalizationDocuments(context)
  const manifest = evidence(request.manifest, documents.manifest, 'manifest')
  const receipt = evidence(request.receipt, documents.receipt, 'receipt')
  if (manifest.objectKey !== `${context.jobId}/receipt/attempt-${context.attempt}.manifest.json` || receipt.objectKey !== `${context.jobId}/receipt/attempt-${context.attempt}.receipt.json`) throw new Error('PF205_EVIDENCE_KEY_DENIED')
  const created: string[] = []
  let recordOwnership: FinalizationRecordOwnership = 'none'
  try {
    if (await putImmutable(bucket, manifest.objectKey, documents.manifest.bytes, manifest.sha256)) created.push(manifest.objectKey)
    if (await putImmutable(bucket, receipt.objectKey, documents.receipt.bytes, receipt.sha256)) created.push(receipt.objectKey)
    const persisted = { output, manifest, receipt }
    try { await repository.recordFinalizationArtifacts(persisted); recordOwnership = 'owned' } catch (error) {
      // D1 can commit before the client observes an error, and an exact-row
      // match can also belong to a concurrent finalizer. Both are unknown
      // ownership: preserve evidence and let the D1 owner reconcile it.
      recordOwnership = 'unknown'
      if (!await repository.hasExactFinalizationArtifacts(persisted)) { recordOwnership = 'none'; throw error }
    }
    return {
      manifest, receipt,
      // Existing callers use this boolean as the D1 rollback fence. Unknown
      // ownership must never invoke destructive D1 cleanup.
      createdRecords: recordOwnership === 'owned',
      recordOwnership,
      // Likewise, unknown writes are not object-owned even when this attempt
      // performed the R2 puts; retain those keys for reconciliation.
      createdKeys: recordOwnership === 'unknown' ? [] : created,
    }
  } catch (error) {
    const rollbackOwnership = recordOwnership as FinalizationRecordOwnership
    await rollbackFinalization(bucket, repository, { jobId: context.jobId, capabilityHash: output.capabilityHash, attemptNo: context.attempt, artifacts: [
      { id: output.id, cleanupId: output.cleanupId, objectKey: output.objectKey, role: 'output' },
      { id: manifest.id, cleanupId: manifest.cleanupId, objectKey: manifest.objectKey, role: 'manifest' },
      { id: receipt.id, cleanupId: receipt.cleanupId, objectKey: receipt.objectKey, role: 'receipt' },
    ], createdKeys: rollbackOwnership === 'unknown' ? [] : created, removeRecords: rollbackOwnership === 'owned' })
    throw error
  }
}

export async function rollbackFinalization(bucket: Bucket, repository: ConversionJobRepository, input: { jobId: string; capabilityHash: string; attemptNo: number; artifacts: readonly { id: string; cleanupId: string; objectKey: string; role: 'output' | 'manifest' | 'receipt' }[]; createdKeys: readonly string[]; removeRecords: boolean }): Promise<void> {
  // The repository fence returns false after a winner reached SUCCEEDED. In
  // that case this invocation never deletes shared evidence.
  if (input.removeRecords && !await repository.removeFinalizationArtifactsWithCleanup(input)) return
  for (const key of input.createdKeys) await bucket.delete(key)
}
