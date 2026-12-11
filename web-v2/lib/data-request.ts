export class DataRequestError extends Error {
  status: number | null;
  retryable: boolean;
  constructor(message: string, status: number | null, retryable: boolean) {
    super(message);
    this.name = "DataRequestError";
    this.status = status;
    this.retryable = retryable;
  }
}

function retryDelay(milliseconds: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal!.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, milliseconds);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, {once: true});
  });
}

/** Read-only data requests, including POST queries. Retry one transient failure. */
export async function requestData<T>(url: string, label: string, init: RequestInit = {}, options: {timeoutMs?: number; retryDelayMs?: number} = {}): Promise<T> {
  const unavailable = `${label} could not be loaded. Please retry.`;
  for (let attempt = 0; attempt < 2; attempt++) {
    init.signal?.throwIfAborted();
    try {
      const deadline = AbortSignal.timeout(options.timeoutMs ?? 30_000);
      const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
      const response = await fetch(url, {...init, signal});
      const retryable = response.ok || response.status === 408 || response.status === 429 || response.status >= 500;
      let data: unknown;
      try { data = await response.json(); }
      catch { throw new DataRequestError(unavailable, response.status, retryable); }
      init.signal?.throwIfAborted();
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new DataRequestError(unavailable, response.status, retryable);
      }
      const message = "error" in data && typeof data.error === "string" ? data.error : null;
      if (!response.ok || message) throw new DataRequestError(message || unavailable, response.status, !response.ok && retryable);
      return data as T;
    } catch (error) {
      init.signal?.throwIfAborted();
      const failure = error instanceof DataRequestError ? error : new DataRequestError(unavailable, null, true);
      if (attempt === 1 || !failure.retryable) throw failure;
      await retryDelay(options.retryDelayMs ?? 500, init.signal);
    }
  }
  throw new DataRequestError(unavailable, null, false);
}
