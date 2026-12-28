import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedR2BucketName, isManagedR2BucketForTenant, isValidObjectKey, isValidObjectETag } from '../lib/r2ObjectPolicy.ts';

test('R2 bucket names are unique and bound to one tenant', () => {
  const bucket = createManagedR2BucketName('tenant-a');
  assert.notEqual(bucket, createManagedR2BucketName('tenant-a'));
  assert.ok(bucket.length <= 63 && isManagedR2BucketForTenant(bucket, 'tenant-a'));
  assert.equal(isManagedR2BucketForTenant(bucket, 'tenant-b'), false);
  assert.equal(isManagedR2BucketForTenant('legacy-bucket', 'tenant-a'), false);
});

test('object keys and update ETags are bounded and unambiguous', () => {
  assert.ok(isValidObjectKey('folder/asset_01.png'));
  for (const key of ['a/../b', '/x', 'x/', 'x//y', '.', 'a%2Fb', 'a\n', '', 'x'.repeat(129)]) assert.equal(isValidObjectKey(key), false, key);
  assert.ok(isValidObjectETag('"0123456789abcdef"'));
  for (const tag of ['*', 'abc', '"a", "b"', 'W/"abc"', null]) assert.equal(isValidObjectETag(tag), false);
});
