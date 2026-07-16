import type { CleanupClaim, ConversionJobRepository } from '../repository/job-repository'

type Bucket = { get(key: string): Promise<{ body: ReadableStream<Uint8Array> | null; size: number } | null>; delete(key: string): Promise<void>; list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated?: boolean; cursor?: string }> }

/** Claim/CAS stays in the repository. This side-effect layer only deletes exact owned keys. */
export async function deleteClaimedArtifact(bucket: Bucket, repository: ConversionJobRepository, claim: CleanupClaim, ownerHash: string, tokenHash: string, completedAt: string): Promise<boolean> {
  const target = await repository.loadCleanupTarget(claim)
  if (!target || !target.object_key || !target.object_key.startsWith(`${claim.job_id}/`)) return false
  await bucket.delete(target.object_key)
  if (await bucket.get(target.object_key)) return false
  return repository.completeCleanup(claim.id, ownerHash, tokenHash, claim.claim_revision, completedAt)
}

/** Reconciliation never accepts a caller-provided prefix and cannot traverse outside one UUID job. */
export async function reconcileJobOrphans(bucket: Bucket, repository: ConversionJobRepository, jobId: string): Promise<{ deleted: string[]; missing: string[] }> {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(jobId)) throw new Error('PF205_INVALID_JOB_PREFIX')
  const prefix = `${jobId}/`
  const expected = new Set(await repository.listActiveArtifactKeysForJob(jobId))
  const listed = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) })
    for (const object of page.objects) listed.add(object.key)
    if (!page.truncated) break
    if (!page.cursor || page.cursor === cursor) throw new Error('PF205_R2_PAGINATION_INVALID')
    cursor = page.cursor
  } while (true)
  const deleted: string[] = []
  for (const key of listed) {
    if (!key.startsWith(prefix) || key.includes('..') || expected.has(key)) continue
    await bucket.delete(key)
    if (!await bucket.get(key)) deleted.push(key)
  }
  return { deleted, missing: [...expected].filter((key) => !listed.has(key)) }
}
