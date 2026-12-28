export function isSandboxBucket(statusDetail?: string | null): boolean {
  return statusDetail === 'CWS S3 Object Storage Core · standard · sandbox' ||
    statusDetail === 'CWS S3 Object Storage Core · archive · sandbox';
}
