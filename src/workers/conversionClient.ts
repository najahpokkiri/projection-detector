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
  signal?: AbortSignal
  onAbort?: () => void
  operation?: LocalConversionOperation
}

/** A small client facade that keeps all parsing and conversion inside the Worker. */
export class LocalConversionClient {
  private readonly worker: ConversionWorkerLike
  private readonly pending = new Map<string, Pending>()
  private sequence = 0
  private terminated = false

  constructor(options: LocalConversionClientOptions = {}) {
    this.worker = options.workerFactory?.() ?? createDefaultWorker()
  }

  convert(
    operation: LocalConversionOperation,
    input: ArrayBuffer,
    options: { fileName?: string; signal?: AbortSignal } = {}
  ): LocalConversionTask {
    if (this.terminated) return cancelledTask<LocalConversionResult>()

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
    this.worker.addEventListener('message', onMessage)
    this.worker.addEventListener('error', onError)

    let onAbort: (() => void) | undefined
    if (options.signal && !options.signal.aborted) {
      onAbort = () => this.cancel(id)
      options.signal.addEventListener('abort', onAbort, { once: true })
    }
    this.pending.set(id, {
      resolve: resolveTask,
      reject: rejectTask,
      onMessage,
      onError,
      signal: options.signal,
      onAbort,
      operation,
    })
    // The input ArrayBuffer is explicitly transferred and therefore detached from the caller.
    if (options.signal?.aborted) {
      this.cancel(id)
    } else {
      this.worker.postMessage(request, [input])
    }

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
    if (this.terminated) return cancelledTask<ParseResult>()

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
    let onAbort: (() => void) | undefined
    if (options.signal && !options.signal.aborted) {
      onAbort = () => this.cancel(id)
      options.signal.addEventListener('abort', onAbort, { once: true })
    }
    this.pending.set(id, {
      resolve: resolveTask as unknown as (result: LocalConversionResult) => void,
      reject: rejectTask,
      onMessage,
      onError,
      signal: options.signal,
      onAbort,
    })
    this.worker.addEventListener('message', onMessage)
    this.worker.addEventListener('error', onError)
    if (options.signal?.aborted) {
      this.cancel(id)
    } else {
      this.worker.postMessage(request, [input])
    }
    return { promise, cancel: () => this.cancel(id) }
  }

  terminate(): void {
    if (this.terminated) return
    this.terminated = true
    const pending = [...this.pending.entries()]
    for (const [id, task] of pending) {
      this.removePending(id)
      task.reject(
        new ConversionWorkerError(conversionError('PF500_CANCELLED', 'Conversion cancelled', task.operation))
      )
    }
    this.worker.terminate()
  }

  private cancel(id: string): void {
    if (!this.pending.has(id)) return
    // Conversion and parsing are synchronous inside the Worker. A queued cancel
    // message cannot be observed until that work returns, so cancellation must
    // hard-terminate the Worker and settle every task that shared it.
    this.terminate()
  }

  private removePending(id: string): void {
    const pending = this.pending.get(id)
    if (!pending) return
    this.worker.removeEventListener?.('message', pending.onMessage)
    this.worker.removeEventListener?.('error', pending.onError)
    if (pending.signal && pending.onAbort) pending.signal.removeEventListener('abort', pending.onAbort)
    this.pending.delete(id)
  }
}

function cancelledTask<T>(): { promise: Promise<T>; cancel(): void } {
  const promise = Promise.reject<T>(
    new ConversionWorkerError(conversionError('PF500_CANCELLED', 'Conversion cancelled'))
  )
  return { promise, cancel: () => undefined }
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
