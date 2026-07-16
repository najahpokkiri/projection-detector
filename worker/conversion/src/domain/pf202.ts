export const PF202_MIGRATION_ID = '0001_pf202_job_state_repository'
export const PF202_SCHEMA_SHA256 = 'b3fb6a57bbe54501a4c2459278401df6e5c816e0a7b9438c28e060fda2e08c12'
export const PF205_MIGRATION_ID = '0002_pf205_finalization'

export const JOB_STATES = [
  'CREATED', 'UPLOADING', 'READY', 'INSPECTING', 'NEEDS_CONFIRMATION', 'QUEUED',
  'RUNNING', 'VALIDATING', 'SUCCEEDED', 'CANCELLING', 'CANCELLED', 'FAILED', 'EXPIRED',
] as const

export type JobState = typeof JOB_STATES[number]
export type ArtifactRole = 'input' | 'output' | 'receipt' | 'manifest' | 'preview' | 'sidecar'
export type CleanupReason = 'success_retention' | 'failure_retention' | 'abandoned_retention' | 'expiry' | 'orphan_reconciliation'
export type ActorKind = 'api' | 'workflow' | 'cleanup' | 'system'
export const OPERATIONS = ['assign_crs', 'repair', 'reproject', 'convert', 'package', 'compress_lossless', 'reduce_lossy'] as const
export type Operation = typeof OPERATIONS[number]

export const TERMINAL_JOB_STATES = new Set<JobState>(['SUCCEEDED', 'CANCELLED', 'FAILED', 'EXPIRED'])

export function isSha256(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value)
}

export function isOperation(value: unknown): value is Operation {
  return typeof value === 'string' && (OPERATIONS as readonly string[]).includes(value)
}
