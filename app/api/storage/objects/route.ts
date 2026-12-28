import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { deleteBucketObject, getBucketObject, getResourceResilient, listBucketObjects, putBucketObject } from '@/lib/consoleDb';
import { isManagedR2BucketDetail, isSandboxBucket } from '@/lib/storageSandbox';
import { getR2ObjectClient, r2ObjectError } from '@/lib/r2Objects';
import {
  isManagedR2BucketForTenant, isValidBucketId, isValidObjectETag, isValidObjectKey,
  MAX_R2_MULTIPART_BYTES, MAX_R2_OBJECT_BYTES,
} from '@/lib/r2ObjectPolicy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const HEADERS = { 'Cache-Control': 'private, no-store' };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: HEADERS });
const fail = (error: string, status: number) => json({ error }, status);
const signal = () => ({ abortSignal: AbortSignal.timeout(12000) });

async function authorize(req: Request) {
  return requireAuthenticatedUser(req, 'storage:write');
}

type Authorized = Exclude<Awaited<ReturnType<typeof authorize>>, { response: unknown }>;

async function resolveBucket(auth: Authorized, id: string) {
  const bucket = await getResourceResilient(auth.supabase, auth.userId, id);
  if (!bucket || bucket.kind !== 'storage') return { response: fail('Bucket not found.', 404) } as const;
  if (isSandboxBucket(bucket.status_detail)) return { mode: 'sandbox_memory' } as const;
  if (!isManagedR2BucketDetail(bucket.status_detail) || !isManagedR2BucketForTenant(bucket.external_id, auth.userId)) {
    return { response: fail('This bucket has no verified tenant-managed R2 object adapter.', 409) } as const;
  }
  if (!bucket.table || bucket.table === 'memory') return { response: fail('Durable bucket ownership could not be verified.', 503) } as const;
  if (process.env.CWS_R2_OBJECTS_ENABLED !== 'true') return { response: fail('R2 object operations are not enabled.', 503) } as const;
  const client = getR2ObjectClient();
  if (!client) return { response: fail('R2 object credentials are not configured.', 503) } as const;
  return { mode: 'r2', client, physicalName: bucket.external_id } as const;
}

function download(body: Uint8Array | ReadableStream<Uint8Array>, key: string, length: number) {
  return new NextResponse(body, {
    headers: {
      ...HEADERS,
      'Content-Length': String(length),
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(key.split('/').at(-1) || 'object.bin')}"`,
    },
  });
}

export async function GET(req: Request) {
  const auth = await authorize(req);
  if ('response' in auth) return fail(auth.response.error, auth.response.status);
  const params = new URL(req.url).searchParams;
  const bucketId = params.get('bucket_id');
  const key = params.get('key');
  const cursor = params.get('cursor');
  if (!isValidBucketId(bucketId) || (key !== null && !isValidObjectKey(key)) ||
      (cursor !== null && (!cursor || cursor.length > 2048 || key !== null))) {
    return fail('Provide a valid bucket ID, object key, or listing cursor.', 400);
  }
  const bucket = await resolveBucket(auth, bucketId);
  if (bucket.response) return bucket.response;
  if (bucket.mode === 'sandbox_memory') {
    if (cursor) return fail('Sandbox listings are not paginated.', 400);
    if (!key) return json({ storage_mode: bucket.mode, objects: listBucketObjects(bucketId), next_cursor: null });
    const obj = getBucketObject(bucketId, key);
    if (!obj) return fail('Object not found.', 404);
    const bytes = Uint8Array.from(Buffer.from(obj.content_base64 || '', 'base64'));
    return download(bytes, key, bytes.byteLength);
  }
  try {
    if (key) {
      const result = await bucket.client.send(new GetObjectCommand({ Bucket: bucket.physicalName, Key: key }), signal());
      if (!result.Body || result.$metadata.httpStatusCode !== 200) return fail('Object download was not confirmed.', 502);
      const stream = result.Body.transformToWebStream();
      const length = result.ContentLength;
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > MAX_R2_OBJECT_BYTES) {
        await stream.cancel().catch(() => undefined);
        return fail('The object size could not be confirmed within the 4 MiB console download limit.', 413);
      }
      return download(stream, key, length);
    }
    const result = await bucket.client.send(new ListObjectsV2Command({
      Bucket: bucket.physicalName, MaxKeys: 50, ContinuationToken: cursor ?? undefined,
    }), signal());
    if (result.$metadata.httpStatusCode !== 200 || (result.IsTruncated && !result.NextContinuationToken)) {
      return fail('Object listing was not confirmed.', 502);
    }
    const objects = (result.Contents ?? []).flatMap((object) => isValidObjectKey(object.Key) ? [{
      key: object.Key, bucket_id: bucketId, size_bytes: object.Size ?? null,
      uploaded_at: object.LastModified?.toISOString() ?? null, etag: object.ETag ?? null,
    }] : []);
    return json({ storage_mode: bucket.mode, objects, next_cursor: result.IsTruncated ? result.NextContinuationToken : null });
  } catch (error) {
    const mapped = r2ObjectError(error);
    return fail(mapped.error, mapped.status);
  }
}

async function readUpload(req: Request): Promise<FormData | NextResponse> {
  const type = req.headers.get('content-type');
  if (!type || type.length > 512 || !/^multipart\/form-data\s*;/i.test(type) || !req.body) {
    return fail('Multipart form data with a file is required.', 400);
  }
  const length = req.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_R2_MULTIPART_BYTES)) {
    return fail('The request exceeds the 4 MiB upload limit.', 413);
  }
  const reader = req.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_R2_MULTIPART_BYTES) {
        await reader.cancel().catch(() => undefined);
        return fail('The request exceeds the 4 MiB upload limit.', 413);
      }
      chunks.push(value);
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return await new Request(req.url, { method: 'POST', headers: { 'Content-Type': type }, body }).formData();
  } catch {
    return fail('Invalid multipart upload.', 400);
  } finally {
    reader.releaseLock();
  }
}

async function writeObject(req: Request, update: boolean) {
  const auth = await authorize(req);
  if ('response' in auth) return fail(auth.response.error, auth.response.status);
  const form = await readUpload(req);
  if (form instanceof NextResponse) return form;
  const bucketId = form.get('bucket_id');
  const file = form.get('file');
  if (!isValidBucketId(bucketId) || !(file instanceof File) || form.getAll('file').length !== 1 || form.getAll('bucket_id').length !== 1 ||
      form.getAll('key').length > 1 || form.getAll('etag').length > 1) {
    return fail('Provide one bucket ID and one file.', 400);
  }
  const key = form.get('key') ?? file.name;
  const etag = form.get('etag');
  if (!isValidObjectKey(key) || (update ? !isValidObjectETag(etag) : etag !== null)) {
    return fail('Use a valid key (1–128 letters, numbers, dots, underscores, dashes, or slashes); updates require the current ETag.', 400);
  }
  if (file.size > MAX_R2_OBJECT_BYTES) return fail('The file exceeds the 4 MiB upload limit.', 413);
  const bucket = await resolveBucket(auth, bucketId);
  if (bucket.response) return bucket.response;
  const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const object = { key, bucket_id: bucketId, size_bytes: bytes.byteLength, content_type: contentType, uploaded_at: new Date().toISOString() };
  if (bucket.mode === 'sandbox_memory') {
    if (update) return fail('Version-checked updates are supported only for R2 buckets.', 501);
    putBucketObject({ ...object, content_base64: Buffer.from(bytes).toString('base64') });
    return json({ storage_mode: bucket.mode, object }, 201);
  }
  try {
    const result = await bucket.client.send(new PutObjectCommand({
      Bucket: bucket.physicalName, Key: key, Body: bytes, ContentType: contentType, ContentLength: bytes.byteLength,
      ...(update && typeof etag === 'string' ? { IfMatch: etag } : { IfNoneMatch: '*' }),
    }), signal());
    if (result.$metadata.httpStatusCode !== 200 || !isValidObjectETag(result.ETag)) {
      return fail('Object write was not confirmed.', 502);
    }
    return json({ storage_mode: bucket.mode, object: { ...object, etag: result.ETag } }, update ? 200 : 201);
  } catch (error) {
    const mapped = r2ObjectError(error);
    return fail(mapped.status === 409 && update ? 'The object changed. Reload its ETag before updating.' : mapped.error, mapped.status);
  }
}

export async function POST(req: Request) {
  return writeObject(req, false);
}

export async function PUT(req: Request) {
  return writeObject(req, true);
}

export async function DELETE(req: Request) {
  const auth = await authorize(req);
  if ('response' in auth) return fail(auth.response.error, auth.response.status);
  const params = new URL(req.url).searchParams;
  const bucketId = params.get('bucket_id');
  const key = params.get('key');
  if (!isValidBucketId(bucketId) || !isValidObjectKey(key)) return fail('A valid bucket ID and object key are required.', 400);
  const bucket = await resolveBucket(auth, bucketId);
  if (bucket.response) return bucket.response;
  if (bucket.mode === 'sandbox_memory') {
    if (!deleteBucketObject(bucketId, key)) return fail('Object not found.', 404);
    return json({ ok: true, storage_mode: bucket.mode });
  }
  try {
    const result = await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.physicalName, Key: key }), signal());
    if (result.$metadata.httpStatusCode !== 204) return fail('Object deletion was not confirmed.', 502);
    return json({ ok: true, storage_mode: bucket.mode, deletion_acknowledged: true });
  } catch (error) {
    const mapped = r2ObjectError(error);
    return fail(mapped.error, mapped.status);
  }
}
