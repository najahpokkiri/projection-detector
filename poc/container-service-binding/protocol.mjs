const ACTIONS = new Set(['gdal-version', 'delay'])
const TRACE_ID = /^pf101-[a-f0-9-]{8,80}$/

export class Pf101Error extends Error {
  constructor(code, status) {
    super(code)
    this.code = code
    this.status = status
  }
}

export function validateCommand(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Pf101Error('PF101_INVALID_REQUEST', 400)
  if (typeof input.trace_id !== 'string' || !TRACE_ID.test(input.trace_id)) throw new Pf101Error('PF101_INVALID_TRACE', 400)
  if (Object.hasOwn(input, 'argv') || Object.hasOwn(input, 'command')) throw new Pf101Error('PF101_ARGUMENTS_NOT_ACCEPTED', 400)
  if (!ACTIONS.has(input.action)) throw new Pf101Error('PF101_ACTION_NOT_ALLOWED', 400)
  for (const field of ['delay_ms', 'timeout_ms', 'cancel_after_ms']) {
    if (input[field] !== undefined && (!Number.isInteger(input[field]) || input[field] < 0 || input[field] > 3_000)) {
      throw new Pf101Error('PF101_INVALID_LIMIT', 400)
    }
  }
  return {
    trace_id: input.trace_id,
    action: input.action,
    delay_ms: input.delay_ms ?? 0,
    timeout_ms: input.timeout_ms ?? 250,
    cancel_after_ms: input.cancel_after_ms,
  }
}

export function sanitized(error) {
  if (error instanceof Pf101Error) return { status: error.status, body: { error: error.code } }
  return { status: 502, body: { error: 'PF101_CONTAINER_UNAVAILABLE' } }
}

export function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Pf101Error('PF101_CONTAINER_CANCELLED', 499))
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason ?? new Pf101Error('PF101_CONTAINER_CANCELLED', 499))
    }, { once: true })
  })
}

/** Local, deterministic model of the private service-binding -> Container boundary. */
export class ContainerEmulator {
  constructor(events) {
    this.events = events
    this.active = 0
    this.maxActive = 0
  }

  async execute(command, signal) {
    this.events.push({ boundary: 'container', event: 'received', trace_id: command.trace_id, action: command.action })
    this.active += 1
    this.maxActive = Math.max(this.maxActive, this.active)
    try {
      if (command.action === 'delay') await wait(command.delay_ms, signal)
      if (signal?.aborted) throw signal.reason ?? new Pf101Error('PF101_CONTAINER_CANCELLED', 499)
      const result = { trace_id: command.trace_id, action: command.action, gdal_version: command.action === 'gdal-version' ? 'GDAL 3.13.1' : undefined }
      this.events.push({ boundary: 'container', event: 'completed', trace_id: command.trace_id, action: command.action })
      return result
    } catch (error) {
      this.events.push({ boundary: 'container', event: 'cancelled', trace_id: command.trace_id, action: command.action })
      throw error
    } finally {
      this.active -= 1
    }
  }
}

export class PrivateOrchestratorEmulator {
  constructor({ internalToken, container, events }) {
    this.internalToken = internalToken
    this.container = container
    this.events = events
  }

  async fetch({ internalToken, input }) {
    if (internalToken !== this.internalToken) throw new Pf101Error('PF101_INTERNAL_UNAUTHORIZED', 401)
    let command
    try {
      command = validateCommand(input)
    } catch (error) {
      return sanitized(error)
    }
    this.events.push({ boundary: 'worker', event: 'service-binding-received', trace_id: command.trace_id })
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(new Pf101Error('PF101_CONTAINER_TIMEOUT', 504)), command.timeout_ms)
    const cancellation = command.cancel_after_ms === undefined ? undefined : setTimeout(() => controller.abort(new Pf101Error('PF101_REQUEST_CANCELLED', 499)), command.cancel_after_ms)
    try {
      const result = await this.container.execute(command, controller.signal)
      this.events.push({ boundary: 'worker', event: 'response', trace_id: command.trace_id })
      return { status: 200, body: result }
    } catch (error) {
      const mapped = sanitized(error)
      this.events.push({ boundary: 'worker', event: 'error', trace_id: command.trace_id, error: mapped.body.error })
      return mapped
    } finally {
      clearTimeout(timeout)
      if (cancellation) clearTimeout(cancellation)
    }
  }
}

export class GatewayWorkerEmulator {
  constructor({ externalToken, internalToken, service, events }) {
    this.externalToken = externalToken
    this.internalToken = internalToken
    this.service = service
    this.events = events
  }

  async fetch({ externalToken, input }) {
    if (externalToken !== this.externalToken) return { status: 401, body: { error: 'PF101_CALLER_UNAUTHORIZED' } }
    this.events.push({ boundary: 'gateway', event: 'authenticated-call', trace_id: input?.trace_id })
    return this.service.fetch({ internalToken: this.internalToken, input })
  }
}
