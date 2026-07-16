import { isOperation, isSha256, type Operation } from '../domain/pf202'

export const PF204_PROTOCOL_VERSION = 'pf-204-v1'
export const PF204_LIMITS = {
  maxOperations: 5,
  maxInputBytes: 64 * 1024 * 1024,
  maxOutputBytes: 96 * 1024 * 1024,
  timeoutMs: 90_000,
  // Lite instances have 256 MiB RAM and 2 GiB disk. Keep child memory below
  // the instance envelope and leave headroom for the Worker/runtime process.
  maxPeakMemoryBytes: 192 * 1024 * 1024,
  maxPeakStagedDiskBytes: 768 * 1024 * 1024,
} as const

export const VECTOR_DRIVERS = ['GeoJSON', 'GPKG'] as const
export type VectorDriver = typeof VECTOR_DRIVERS[number]
export type VectorOperation = Extract<Operation, 'assign_crs' | 'repair' | 'reproject' | 'convert' | 'package'>

export type AssignCrsStep = { operation: 'assign_crs'; crs: string }
export type RepairStep = { operation: 'repair'; strategy: 'make_valid' }
export type ReprojectStep = { operation: 'reproject'; sourceCrs: string; targetCrs: string }
export type ConvertStep = { operation: 'convert'; driver: VectorDriver }
export type PackageStep = { operation: 'package'; format: 'zip' }
export type VectorStep = AssignCrsStep | RepairStep | ReprojectStep | ConvertStep | PackageStep

export type ExecutionPlan = { version: typeof PF204_PROTOCOL_VERSION; operations: readonly VectorStep[] }
export type ExecutionFailure = { ok: false; code: Pf204ErrorCode }
export type ExecutionValid = { ok: true; plan: ExecutionPlan }
export type Pf204ErrorCode =
  | 'PF204_INVALID_REQUEST'
  | 'PF204_OPERATION_DISABLED'
  | 'PF204_OPERATION_ORDER'
  | 'PF204_CRS_UNCONFIRMED'
  | 'PF204_CRS_INVALID'
  | 'PF204_CRS_GRID_UNAVAILABLE'
  | 'PF204_DRIVER_DENIED'
  | 'PF204_RESOURCE_LIMIT'
  | 'PF204_CONTAINER_PROTOCOL'
  | 'PF204_CONTAINER_UNAVAILABLE'
  | 'PF204_EXECUTION_FAILED'
  | 'PF204_OUTPUT_INVALID'
  | 'PF204_CANCELLED'

export type ExecutionCapabilities = {
  assignCrs: boolean
  repair: boolean
  reproject: boolean
  convert: boolean
  package: boolean
}

const operationOrder: readonly VectorOperation[] = ['assign_crs', 'repair', 'reproject', 'convert', 'package']
const capabilityFor: Readonly<Record<VectorOperation, keyof ExecutionCapabilities>> = { assign_crs: 'assignCrs', repair: 'repair', reproject: 'reproject', convert: 'convert', package: 'package' }
const crs = /^(?:EPSG:[1-9][0-9]{0,5}|OGC:CRS84)$/
const plainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const exactKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every((key) => key in value)

export function isConfirmedCrs(value: unknown): value is string {
  return typeof value === 'string' && crs.test(value)
}

function validateStep(value: unknown, previousOrder: number, capabilities: ExecutionCapabilities): ExecutionValid | ExecutionFailure {
  if (!plainObject(value) || !isOperation(value.operation) || !operationOrder.includes(value.operation as VectorOperation)) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  const operation = value.operation as VectorOperation
  const order = operationOrder.indexOf(operation)
  if (order <= previousOrder) return { ok: false, code: 'PF204_OPERATION_ORDER' }
  if (!capabilities[capabilityFor[operation]]) return { ok: false, code: 'PF204_OPERATION_DISABLED' }
  if (operation === 'assign_crs') {
    if (!exactKeys(value, ['operation', 'crs']) || !isConfirmedCrs(value.crs)) return { ok: false, code: 'PF204_CRS_INVALID' }
  } else if (operation === 'repair') {
    if (!exactKeys(value, ['operation', 'strategy']) || value.strategy !== 'make_valid') return { ok: false, code: 'PF204_INVALID_REQUEST' }
  } else if (operation === 'reproject') {
    if (!exactKeys(value, ['operation', 'sourceCrs', 'targetCrs']) || !isConfirmedCrs(value.sourceCrs) || !isConfirmedCrs(value.targetCrs) || value.sourceCrs === value.targetCrs) return { ok: false, code: 'PF204_CRS_UNCONFIRMED' }
  } else if (operation === 'convert') {
    if (!exactKeys(value, ['operation', 'driver']) || typeof value.driver !== 'string' || !(VECTOR_DRIVERS as readonly string[]).includes(value.driver)) return { ok: false, code: 'PF204_DRIVER_DENIED' }
  } else if (!exactKeys(value, ['operation', 'format']) || value.format !== 'zip') return { ok: false, code: 'PF204_INVALID_REQUEST' }
  return { ok: true, plan: { version: PF204_PROTOCOL_VERSION, operations: [value as VectorStep] } }
}

/** Validates an ordered, explicit execution plan. No operation aliases another. */
export function validateExecutionPlan(value: unknown, capabilities: ExecutionCapabilities): ExecutionValid | ExecutionFailure {
  if (!plainObject(value) || !exactKeys(value, ['version', 'operations']) || value.version !== PF204_PROTOCOL_VERSION || !Array.isArray(value.operations) || value.operations.length === 0 || value.operations.length > PF204_LIMITS.maxOperations) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  let prior = -1
  const operations: VectorStep[] = []
  for (const step of value.operations) {
    const checked = validateStep(step, prior, capabilities)
    if (!checked.ok) return checked
    const accepted = checked.plan.operations[0]
    prior = operationOrder.indexOf(accepted.operation)
    operations.push(accepted)
  }
  return { ok: true, plan: { version: PF204_PROTOCOL_VERSION, operations } }
}

export function capabilitiesFromEnv(env: Record<string, unknown>): ExecutionCapabilities {
  return {
    assignCrs: env.PF204_ASSIGN_CRS_ENABLED === '1',
    repair: env.PF204_REPAIR_ENABLED === '1',
    reproject: env.PF204_REPROJECT_ENABLED === '1',
    convert: env.PF204_CONVERT_ENABLED === '1',
    package: env.PF204_PACKAGE_ENABLED === '1',
  }
}

export function isExecutionHash(value: unknown): value is string { return typeof value === 'string' && isSha256(value) }
