import { createHash, randomUUID } from 'node:crypto';

export const MAX_R2_OBJECT_BYTES = 4 * 1024 * 1024;
export const MAX_R2_MULTIPART_BYTES = MAX_R2_OBJECT_BYTES + 64 * 1024;
export const MANAGED_R2_BUCKET_PATTERN = /^cws-r2-[a-f0-9]{20}-[a-f0-9]{32}$/;

function tenantBucketPrefix(userId: string): string {
  return `cws-r2-${createHash('sha256').update(userId).digest('hex').slice(0, 20)}-`;
}

export function createManagedR2BucketName(userId: string): string {
  return tenantBucketPrefix(userId) + randomUUID().replace(/-/g, '');
}

export function isManagedR2BucketForTenant(bucket: string | null, userId: string): bucket is string {
  return !!bucket && MANAGED_R2_BUCKET_PATTERN.test(bucket) && bucket.startsWith(tenantBucketPrefix(userId));
}

export function isValidObjectKey(key: unknown): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9._/-]{1,128}$/.test(key) &&
    key.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

export function isValidBucketId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
}

export function isValidObjectETag(value: unknown): value is string {
  return typeof value === 'string' && /^"[a-zA-Z0-9._:-]{1,128}"$/.test(value);
}
