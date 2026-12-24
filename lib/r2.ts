import { createHash, createHmac } from 'crypto';

export interface R2Credentials {
  accessKey: string;
  secretKey: string;
}

export function getR2Credentials(): R2Credentials | null {
  const accessKey = process.env.CLOUDFLARE_R2_ACCESS_KEY
    || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID
    || process.env.R2_ACCESS_KEY_ID;
  const secretKey = process.env.CLOUDFLARE_R2_SECRET_KEY
    || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY
    || process.env.R2_SECRET_ACCESS_KEY
    || process.env.R2_SECRET_KEY;
  return accessKey && secretKey ? { accessKey, secretKey } : null;
}

export async function requestR2(
  accountId: string,
  credentials: R2Credentials,
  method: 'GET' | 'PUT' | 'DELETE',
  bucket?: string
) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const path = bucket ? `/${encodeURIComponent(bucket)}` : '/';
  const endpoint = `https://${host}${path}`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash('sha256').update('', 'utf8').digest('hex');
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = `${method}\n${path}\n\n${canonicalHeaders}${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${createHash('sha256').update(canonicalRequest, 'utf8').digest('hex')}`;
  const hmac = (key: Buffer | string, value: string) => createHmac('sha256', key).update(value, 'utf8').digest();
  const dateKey = hmac(`AWS4${credentials.secretKey}`, dateStamp);
  const regionKey = hmac(dateKey, 'auto');
  const serviceKey = hmac(regionKey, 's3');
  const signingKey = hmac(serviceKey, 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${credentials.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(endpoint, {
    method,
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
}
