import {
  conversionError,
  type LocalConversionOperation,
  type LocalConversionRequest,
  type LocalConversionResult,
  type LocalConversionWorkerResponse,
  type LocalParseFormat,
  type LocalParseRequest,
  type LocalParseWorkerResponse,
} from './protocol'
import type { ParseResult } from '@/types'

interface WorkerErrorEvent {
  error?: unknown
  message?: string
}

export interface ConversionWorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void
  addEventListener(type: 'message' | 'error', listener: (event: MessageEvent | WorkerErrorEvent) => void): void
  removeEventListener?(type: 'message' | 'error', listener: (event: MessageEvent | WorkerErrorEvent) => void): void
  terminate(): void
}

export interface LocalConversionTask {
  promise: Promise<LocalConversionResult>
  cancel(): void
}

export interface LocalParseTask {
  promise: Promise<ParseResult>
  cancel(): void
}

export interface LocalConversionClientOptions {
  workerFactory?: () => ConversionWorkerLike
}

interface Pending {
  resolve: (result: LocalConversionResult) => void
  reject: (error: unknown) => void
  onMessage: (event: MessageEvent | WorkerErrorEvent) => void
  onError: (event: MessageEvent | WorkerErrorEvent) => void
}

/** A small client facade that keeps all parsing and conversion inside the Worker. */
export class LocalConversionClient {
  private readonly worker: ConversionWorkerLike
  private readonly pending = new Map<string, Pending>()
  private sequence = 0

  constructor(options: LocalConversionClientOptions = {}) {
    this.worker = options.workerFactory?.() ?? createDefaultWorker()
  }

  convert(
    operation: LocalConversionOperation,
    input: ArrayBuffer,
    options: { fileName?: string; signal?: AbortSignal } = {}
  ): LocalConversionTask {
    const id = `pf500-${++this.sequence}`
    const request: LocalConversionRequest = {
      type: 'convert',
      id,
      operation,
      input,
      metadata: { byteLength: input.byteLength, fileName: options.fileName },
    }

    let resolveTask!: (result: LocalConversionResult) => void
    let rejectTask!: (error: unknown) => void
    const promise = new Promise<LocalConversionResult>((resolve, reject) => {
      resolveTask = resolve
      rejectTask = reject
    })
    const onMessage = (event: MessageEvent | WorkerErrorEvent): void => {
      const response = (event as MessageEvent<LocalConversionWorkerResponse>).data
      if (!response || response.type !== 'result' || response.id !== id) return
      this.removePending(id)
      if (response.ok) {
        resolveTask(response.result)
      } else {
        rejectTask(new ConversionWorkerError(response.error))
      }
    }
    const onError = (): void => {
      this.removePending(id)
      rejectTask(
        new ConversionWorkerError(
          conversionError('PF500_CONVERSION_FAILED', 'Local conversion worker failed', operation)
        )
      )
    }
    this.pending.set(id, { resolve: resolveTask, reject: rejectTask, onMessage, onError })
    this.worker.addEventListener('message', onMessage)
    this.worker.addEventListener('error', onError)

    if (options.signal) {
      if (!options.signal.aborted) {
        options.signal.addEventListener('abort', () => this.cancel(id), { once: true })
      }
    }
    // The input ArrayBuffer is explicitly transferred and therefore detached from the caller.
    this.worker.postMessage(request, [input])
    if (options.signal?.aborted) this.cancel(id)

    return {
      promise,
      cancel: () => {
        this.cancel(id)
      },
    }
  }

  parse(
    format: LocalParseFormat,
    input: ArrayBuffer,
    options: { fileName?: string; signal?: AbortSignal } = {}
  ): LocalParseTask {
    const id = `pf500-${++this.sequence}`
    const request: LocalParseRequest = {
      type: 'parse', id, format, input,
      metadata: { byteLength: input.byteLength, fileName: options.fileName },
    }
    let resolveTask!: (result: ParseResult) => void
    let rejectTask!: (error: unknown) => void
    const promise = new Promise<ParseResult>((resolve, reject) => { resolveTask = resolve; rejectTask = reject })
    const onMessage = (event: MessageEvent | WorkerErrorEvent): void => {
      const response = (event as MessageEvent<LocalParseWorkerResponse>).data
      if (!response || response.type !== 'parse-result' || response.id !== id) return
      this.removePending(id)
      if (response.ok) resolveTask(response.result)
      else rejectTask(new ConversionWorkerError(response.error))
    }
    const onError = (): void => {
      this.removePending(id)
      rejectTask(new ConversionWorkerError(conversionError('PF500_CONVERSION_FAILED', 'Local conversion worker failed')))
    }
    this.pending.set(id, { resolve: resolveTask as unknown as (result: LocalConversionResult) => void, reject: rejectTask, onMessage, onError })
    this.worker.addEventListener('message', onMessage)
    this.worker.addEventListener('error', onError)
    if (options.signal && !options.signal.aborted) options.signal.addEventListener('abort', () => this.cancel(id), { once: true })
    this.worker.postMessage(request, [input])
    if (options.signal?.aborted) this.cancel(id)
    return { promise, cancel: () => this.cancel(id) }
  }

  terminate(): void {
    this.worker.terminate()
    for (const [id, pending] of this.pending) {
      pending.reject(
        new ConversionWorkerError(conversionError('PF500_CANCELLED', 'Conversion cancelled'))
      )
      this.removePending(id)
    }
  }

  private cancel(id: string): void {
    if (!this.pending.has(id)) return
    this.worker.postMessage({ type: 'cancel', id })
  }

  private removePending(id: string): void {
    const pending = this.pending.get(id)
    if (!pending) return
    this.worker.removeEventListener?.('message', pending.onMessage)
    this.worker.removeEventListener?.('error', pending.onError)
    this.pending.delete(id)
  }
}

export class ConversionWorkerError extends Error {
  readonly code: string
  readonly operation?: LocalConversionOperation
  readonly limit?: number

  constructor(error: { code: string; message: string; operation?: LocalConversionOperation; limit?: number }) {
    super(error.message)
    this.name = 'ConversionWorkerError'
    this.code = error.code
    this.operation = error.operation
    this.limit = error.limit
  }
}

export function createDefaultWorker(): ConversionWorkerLike {
  return new Worker(new URL('./conversion.worker.ts', import.meta.url), { type: 'module' })
}

/** Convenience one-shot API for callers that do not need to reuse a Worker. */
export function convertInWorker(
  operation: LocalConversionOperation,
  input: ArrayBuffer,
  options: { fileName?: string; signal?: AbortSignal } = {}
): LocalConversionTask {
  const client = new LocalConversionClient()
  const task = client.convert(operation, input, options)
  const finish = (): void => client.terminate()
  void task.promise.then(finish, finish)
  return task
}

/** Convenience one-shot parser for the upload path. */
export function parseInWorker(
  format: LocalParseFormat,
  input: ArrayBuffer,
  options: { fileName?: string; signal?: AbortSignal } = {}
): LocalParseTask {
  const client = new LocalConversionClient()
  const task = client.parse(format, input, options)
  const finish = (): void => client.terminate()
  void task.promise.then(finish, finish)
  return task
}
