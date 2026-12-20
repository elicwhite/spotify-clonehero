/**
 * An error crossing `postMessage` as plain data.
 *
 * Posting only the message loses what `reportInfraError` diagnoses with: the
 * error's class (`QuotaExceededError`, `TypeError` for a dead fetch) and the
 * worker's own stack frames. The client would otherwise report every worker
 * failure as a plain `Error` thrown from its `onmessage` handler.
 */
export type WorkerErrorPayload = {
  message: string;
  name: string;
  stack?: string | undefined;
};

export function toWorkerError(error: unknown): WorkerErrorPayload {
  if (error instanceof Error) {
    // `DOMException` carries its class in `name` too.
    return {
      message: error.message,
      name: error.name || 'Error',
      stack: error.stack,
    };
  }
  return {message: String(error), name: typeof error};
}

export function fromWorkerError(payload: WorkerErrorPayload): Error {
  const error = new Error(payload.message);
  error.name = payload.name;
  if (payload.stack) error.stack = payload.stack;
  return error;
}
