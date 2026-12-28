import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { isSandboxBucket } from '@/lib/storageSandbox';
import {
  deleteBucketObject,
  getBucketObject,
  getResourceResilient,
  listBucketObjects,
  putBucketObject,
} from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const { searchParams } = new URL(req.url);
  const bucketId = searchParams.get('bucket_id');
  const key = searchParams.get('key');
  if (!bucketId) return NextResponse.json({ error: 'bucket_id is required.' }, { status: 400 });

  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, bucketId);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  if (!isSandboxBucket(bucket.status_detail)) {
    return NextResponse.json({ error: 'Console object operations are only available for sandbox buckets. R2 object operations are not implemented.' }, { status: 501 });
  }

  if (key) {
    const obj = getBucketObject(bucketId, key);
    if (!obj) return NextResponse.json({ error: 'Object not found.' }, { status: 404 });
    const bytes = Buffer.from(obj.content_base64 || '', 'base64');
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': obj.content_type || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(obj.key)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  return NextResponse.json({ objects: listBucketObjects(bucketId), storage_mode: 'sandbox_memory' });
}

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'Multipart form data required.' }, { status: 400 });
  const bucketId = String(form.get('bucket_id') || '');
  const file = form.get('file');
  if (!bucketId || !(file instanceof File)) {
    return NextResponse.json({ error: 'bucket_id and file are required.' }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: 'Max file size for console upload is 5 MB.' }, { status: 413 });
  }

  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, bucketId);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  if (!isSandboxBucket(bucket.status_detail)) {
    return NextResponse.json({ error: 'Console object operations are only available for sandbox buckets. R2 object operations are not implemented.' }, { status: 501 });
  }

  const safeKey = file.name.replace(/[^a-zA-Z0-9._/-]/g, '_').slice(0, 128) || 'object.bin';
  const buf = Buffer.from(await file.arrayBuffer());
  putBucketObject({
    key: safeKey,
    bucket_id: bucketId,
    size_bytes: buf.byteLength,
    content_type: file.type || 'application/octet-stream',
    uploaded_at: new Date().toISOString(),
    content_base64: buf.toString('base64'),
  });

  return NextResponse.json({
    storage_mode: 'sandbox_memory',
    object: {
      key: safeKey,
      bucket_id: bucketId,
      size_bytes: buf.byteLength,
      content_type: file.type || 'application/octet-stream',
      uploaded_at: new Date().toISOString(),
    },
  }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const { searchParams } = new URL(req.url);
  const bucketId = searchParams.get('bucket_id');
  const key = searchParams.get('key');
  if (!bucketId || !key) return NextResponse.json({ error: 'bucket_id and key are required.' }, { status: 400 });
  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, bucketId);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  if (!isSandboxBucket(bucket.status_detail)) {
    return NextResponse.json({ error: 'Console object operations are only available for sandbox buckets. R2 object operations are not implemented.' }, { status: 501 });
  }
  if (!deleteBucketObject(bucketId, key)) return NextResponse.json({ error: 'Object not found.' }, { status: 404 });
  return NextResponse.json({ ok: true, storage_mode: 'sandbox_memory' });
}
