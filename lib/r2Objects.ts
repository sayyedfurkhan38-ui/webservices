import { S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { getR2Credentials } from '@/lib/r2';

export function getR2ObjectClient(): S3Client | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const credentials = getR2Credentials();
  if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !credentials) return null;
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: { accessKeyId: credentials.accessKey, secretAccessKey: credentials.secretKey },
    maxAttempts: 1,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

export function r2ObjectError(error: unknown): { error: string; status: number } {
  if (error instanceof S3ServiceException) {
    if (error.name === 'NoSuchKey') return { error: 'Object not found.', status: 404 };
    if (error.name === 'PreconditionFailed' || error.$metadata.httpStatusCode === 412) {
      return { error: 'An object with this key already exists.', status: 409 };
    }
    if (error.$metadata.httpStatusCode === 429 || error.name === 'SlowDown') {
      return { error: 'Object storage is temporarily busy.', status: 503 };
    }
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return { error: 'Object storage did not confirm the operation before the timeout.', status: 504 };
  }
  return { error: 'Object storage could not confirm the operation.', status: 502 };
}
