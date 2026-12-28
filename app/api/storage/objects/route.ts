import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient, getResourceResilient } from '@/lib/consoleDb';
import {
  deleteR2Object,
  getR2Object,
  isValidObjectKey,
  listR2Objects,
  putR2Object,
} from '@/lib/providers/cloudflare';
import { isProviderError } from '@/lib/providers/http';

export const dynamic = 'force-dynamic';

function providerErrorResponse(error: unknown, fallback: string) {
  if (isProviderError(error)) {
    return NextResponse.json(
      { error: error.message, provider: error.provider, missing: error.missingEnv },
      { status: error.status }
    );
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}

function safeDownloadFilename(key: string): string {
  const base = key.split('/').pop() || 'object.bin';
  return base.replace(/[\r\n"\\]/g, '_').slice(0, 128);
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { searchParams } = new URL(req.url);
  const bucketId = searchParams.get('bucket_id');
  const key = searchParams.get('key');
  const prefix = searchParams.get('prefix') || '';
  if (!bucketId) return NextResponse.json({ error: 'bucket_id is required.' }, { status: 400 });

  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, bucketId);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  const bucketName = bucket.external_id || bucket.name;

  if (key) {
    if (!isValidObjectKey(key)) {
      return NextResponse.json({ error: 'Invalid object key.' }, { status: 400 });
    }
    try {
      const obj = await getR2Object(bucketName, key);
      return new NextResponse(obj.bytes, {
        headers: {
          'Content-Type': obj.contentType || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeDownloadFilename(key)}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error) {
      return providerErrorResponse(error, 'Could not download object from Cloudflare R2.');
    }
  }

  try {
    const objects = await listR2Objects(bucketName, prefix);
    return NextResponse.json({
      objects: objects.map((obj) => ({ ...obj, bucket_id: bucketId })),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return providerErrorResponse(error, 'Could not list objects in Cloudflare R2.');
  }
}

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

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

  const safeKey = file.name.replace(/[^a-zA-Z0-9._/-]/g, '_').replace(/^\/+/, '').slice(0, 128) || 'object.bin';
  if (!isValidObjectKey(safeKey)) {
    return NextResponse.json({ error: 'Invalid object filename/key.' }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());

  try {
    const uploaded = await putR2Object(
      bucket.external_id || bucket.name,
      safeKey,
      bytes,
      file.type || 'application/octet-stream'
    );
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'upload', 'storage_object', bucketId, `Uploaded ${safeKey} to ${bucket.name}`);
    return NextResponse.json({ object: { ...uploaded, bucket_id: bucketId } }, { status: 201 });
  } catch (error) {
    return providerErrorResponse(error, 'Could not upload object to Cloudflare R2.');
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { searchParams } = new URL(req.url);
  const bucketId = searchParams.get('bucket_id');
  const key = searchParams.get('key');
  if (!bucketId || !key) return NextResponse.json({ error: 'bucket_id and key are required.' }, { status: 400 });
  if (!isValidObjectKey(key)) return NextResponse.json({ error: 'Invalid object key.' }, { status: 400 });

  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, bucketId);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });

  try {
    await deleteR2Object(bucket.external_id || bucket.name, key);
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'storage_object', bucketId, `Deleted ${key} from ${bucket.name}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return providerErrorResponse(error, 'Could not delete object from Cloudflare R2.');
  }
}
