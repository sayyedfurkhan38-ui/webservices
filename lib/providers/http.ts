export class ProviderError extends Error {
  readonly provider: string;
  readonly status: number;
  readonly upstreamStatus?: number;
  readonly missingEnv?: string[];
  readonly code?: string;
  readonly retryable: boolean;

  constructor(
    provider: string,
    message: string,
    options: {
      status?: number;
      upstreamStatus?: number;
      missingEnv?: string[];
      code?: string;
      retryable?: boolean;
    } = {}
  ) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = options.status ?? 502;
    this.upstreamStatus = options.upstreamStatus;
    this.missingEnv = options.missingEnv;
    this.code = options.code;
    this.retryable = Boolean(options.retryable ?? (this.status === 429 || this.status >= 502));
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}

export function computeBackoffDelayMs(attempt: number, retryAfterHeader?: string | null, baseMs = 250): number {
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 10_000);
    }
    const parsedDate = Date.parse(retryAfterHeader);
    if (Number.isFinite(parsedDate)) {
      const delta = parsedDate - Date.now();
      if (delta > 0) return Math.min(delta, 10_000);
    }
  }
  const exp = baseMs * Math.pow(2, Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * 100);
  return Math.min(exp + jitter, 5_000);
}

export async function providerFetch(
  provider: string,
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15_000, retries = 0, ...fetchInit } = init;
  const maxAttempts = Math.max(1, Math.min(retries + 1, 4));
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...fetchInit,
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (attempt < maxAttempts && (response.status === 429 || response.status >= 500)) {
        const delay = computeBackoffDelayMs(attempt, response.headers.get('retry-after'));
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        const delay = computeBackoffDelayMs(attempt, null);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
    }
  }

  const isTimeout = lastError instanceof Error && lastError.name === 'TimeoutError';
  const message = isTimeout
    ? `${provider} request timed out.`
    : `${provider} upstream request failed.`;
  throw new ProviderError(provider, message, {
    status: 502,
    code: isTimeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNREACHABLE',
    retryable: true,
  });
}

export async function readJsonSafe<T = Record<string, unknown>>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function assertEnv(provider: string, required: Record<string, string | undefined>): void {
  const missing = Object.entries(required)
    .filter(([, value]) => !value || !value.trim())
    .map(([key]) => key);
  if (missing.length > 0) {
    throw new ProviderError(
      provider,
      `${provider} is not configured. Missing required environment variables: ${missing.join(', ')}.`,
      { status: 503, missingEnv: missing }
    );
  }
}
