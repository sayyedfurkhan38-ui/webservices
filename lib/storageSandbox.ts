export function isSandboxBucket(statusDetail?: string | null): boolean {
  return statusDetail === 'CWS S3 Object Storage Core · standard · sandbox' ||
    statusDetail === 'CWS S3 Object Storage Core · archive · sandbox';
}

export function managedR2BucketDetail(tier: 'standard' | 'archive'): string {
  return `CWS S3 Object Storage Core · ${tier} · active · tenant-managed`;
}

export function isManagedR2BucketDetail(detail: string | null): boolean {
  return detail === managedR2BucketDetail('standard') || detail === managedR2BucketDetail('archive');
}
