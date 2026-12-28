import { createHash, createHmac } from 'crypto';

export interface R2Credentials {
  accessKey: string;
  secretKey: string;
}

export interface R2ObjectSummary {
  key: string;
  size_bytes: number;
  uploaded_at: string;
  etag?: string;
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

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function canonicalizePath(rawPath: string): string {
  if (!rawPath || rawPath === '/') return '/';
  return rawPath
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
}

function canonicalizeQuery(query: Record<string, string> = {}): string {
  return Object.entries(query)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join('&');
}

function hmacSha256(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function sha256Hex(payload: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(payload).digest('hex');
}

export async function requestR2(
  accountId: string,
  credentials: R2Credentials,
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  bucket?: string,
  options?: {
    key?: string;
    query?: Record<string, string>;
    body?: Uint8Array;
    contentType?: string;
    timeoutMs?: number;
  }
) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const rawPath = bucket
    ? options?.key
      ? `/${bucket}/${options.key}`
      : `/${bucket}`
    : '/';
  const canonicalPath = canonicalizePath(rawPath);
  const canonicalQuery = canonicalizeQuery(options?.query);
  const endpoint = `https://${host}${canonicalPath}${canonicalQuery ? `?${canonicalQuery}` : ''}`;

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = options?.body ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);

  const headerMap: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (options?.contentType && method === 'PUT') {
    headerMap['content-type'] = options.contentType;
  }

  const sortedHeaderKeys = Object.keys(headerMap).sort();
  const signedHeaders = sortedHeaderKeys.join(';');
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headerMap[k]}\n`).join('');
  const canonicalRequest = `${method}\n${canonicalPath}\n${canonicalQuery}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256Hex(canonicalRequest)}`;
  const dateKey = hmacSha256(`AWS4${credentials.secretKey}`, dateStamp);
  const regionKey = hmacSha256(dateKey, 'auto');
  const serviceKey = hmacSha256(regionKey, 's3');
  const signingKey = hmacSha256(serviceKey, 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${credentials.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (options?.contentType && method === 'PUT') {
    headers['Content-Type'] = options.contentType;
  }

  return fetch(endpoint, {
    method,
    headers,
    ...(method === 'PUT' && options?.body ? { body: Buffer.from(options.body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(options?.timeoutMs ?? 12_000),
  });
}

function extractXmlTag(block: string, tag: string): string {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return match ? match[1].trim() : '';
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function parseListObjectsV2Xml(xml: string): R2ObjectSummary[] {
  const contents = xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || [];
  const results: R2ObjectSummary[] = [];
  for (const block of contents) {
    const key = decodeXmlEntities(extractXmlTag(block, 'Key'));
    if (!key) continue;
    const sizeRaw = Number(extractXmlTag(block, 'Size') || 0);
    const uploadedAt = extractXmlTag(block, 'LastModified') || new Date().toISOString();
    const etag = decodeXmlEntities(extractXmlTag(block, 'ETag')).replace(/^"|"$/g, '');
    results.push({
      key,
      size_bytes: Number.isFinite(sizeRaw) && sizeRaw >= 0 ? sizeRaw : 0,
      uploaded_at: uploadedAt,
      ...(etag ? { etag } : {}),
    });
  }
  return results;
}
