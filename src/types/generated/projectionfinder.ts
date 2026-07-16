// Generated consumer surface. contracts/projectionfinder is authoritative.
// contract-sha256: e8477609f0f8bf3edd7a83389813244ee70e4df81ccd27784c2b6bf97657955e

export type Runtime = 'local' | 'server'
export type FidelityTier = 'F0' | 'F1' | 'F2' | 'F3'
export type OperationKind =
  | 'assign_crs'
  | 'repair'
  | 'reproject'
  | 'convert'
  | 'package'
  | 'compress_lossless'
  | 'reduce_lossy'

export type JobState =
  | 'CREATED'
  | 'UPLOADING'
  | 'READY'
  | 'INSPECTING'
  | 'NEEDS_CONFIRMATION'
  | 'QUEUED'
  | 'RUNNING'
  | 'VALIDATING'
  | 'SUCCEEDED'
  | 'CANCELLING'
  | 'CANCELLED'
  | 'FAILED'
  | 'EXPIRED'

export interface SafeErrorV1 {
  version: '1.0'
  code: string
  stage: string
  retryable: boolean
  userAction:
    | 'retry'
    | 'correct_input'
    | 'confirm_crs'
    | 'choose_supported_operation'
    | 'contact_support'
    | 'none'
  correlationId: string
  message?: string
}

export interface ProgressEventV1 {
  version: '1.0'
  revision: number
  stage: string
  percent: number
  messageCode: string
  occurredAt: string
  retrying: boolean
  cancellable: boolean
  attempt?: number
}

export interface ConversionRequestV1 {
  version: '1.0'
  jobId: string
  inputArtifactId: string
  confirmedSourceCrs: string
  targetCrs?: string | null
  operations: Array<{ kind: OperationKind; options: Record<string, unknown>; confirmed?: boolean }>
  output: {
    format: string
    options: Record<string, unknown>
    package?: string | null
    compression?: string | null
  }
  runtime: Runtime
  cloudConsent: boolean
  clientRevision: number
  idempotencyKey: string
}

export interface JobV1 {
  version: '1.0'
  id: string
  state: JobState
  revision: number
  attempt: number
  createdAt: string
  updatedAt: string
  progress: ProgressEventV1
  operationSummary: OperationKind[]
  artifacts: string[]
  cancellable: boolean
  retryable: boolean
  expiresAt: string
  error?: SafeErrorV1 | null
  receiptId?: string | null
}

export interface AnalyticsEventV3 {
  version: 3
  name: string
  eventId: string
  occurredAt: string
  environment: 'development' | 'test' | 'preview' | 'staging' | 'production'
  synthetic: boolean
  sessionId: string
  correlationId: string
  jobId?: string | null
  page: string
  referrerHost?: string | null
  format?: string | null
  runtime?: Runtime | 'none'
  stage?: string | null
  outcome: 'started' | 'succeeded' | 'failed' | 'cancelled' | 'abandoned' | 'unknown'
  durationMs?: number | null
  inputBytes?: number | null
  outputBytes?: number | null
  errorCode?: string | null
}
