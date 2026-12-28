import type { ProviderError, ProviderOperation, ProviderOperationResult } from '@/lib/provider-contract';

export function providerError(provider: string, operation: ProviderOperation, response: Response, body: any): ProviderError {
  return {
    provider, operation,
    code: String(body?.code || body?.error_code || response.status),
    message: String(body?.message || body?.error || body?.errors?.[0]?.message || `${provider} returned HTTP ${response.status}`).slice(0, 500),
    retryable: response.status === 408 || response.status === 429 || response.status >= 500,
    requestId: response.headers.get('x-request-id') || response.headers.get('cf-ray') || undefined,
    httpStatus: response.status,
  };
}
export async function safeJson(response: Response): Promise<any> {
  return response.json().catch(() => ({}));
}
export function resultError<T>(error: ProviderError): ProviderOperationResult<T> {
  return { ok: false, error, providerRequestId: error.requestId };
}
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}
export function requestId(response: Response): string | undefined {
  return response.headers.get('x-request-id') || response.headers.get('cf-ray') || undefined;
}
