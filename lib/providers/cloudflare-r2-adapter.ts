import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

/** Cloudflare R2 control/data-plane adapter. Does not claim compute/block/file storage support. */
export class CloudflareR2Adapter {
  readonly providerId = 'cloudflare-r2';
  private base() { return `https://api.cloudflare.com/client/v4/accounts/${requireEnv('CLOUDFLARE_ACCOUNT_ID')}/r2/buckets`; }
  private headers() { return { Authorization: `Bearer ${requireEnv('CLOUDFLARE_API_TOKEN')}`, 'Content-Type':'application/json' }; }
  async list(): Promise<ProviderOperationResult<any[]>> {
    const response = await fetch(this.base(), { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok || body.success !== true) return { ok:false, error:providerError(this.providerId,'list',response,body) };
    return { ok:true, data:body.result || [] };
  }
  async get(bucket: string): Promise<ProviderOperationResult<any>> {
    const response = await fetch(`${this.base()}/${encodeURIComponent(bucket)}`, { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok || body.success !== true) return { ok:false, error:providerError(this.providerId,'get',response,body) };
    return { ok:true, data:body.result };
  }
  async create(bucket: string, storageClass:'Standard'|'InfrequentAccess'='Standard'): Promise<ProviderOperationResult<any>> {
    const response = await fetch(this.base(), { method:'POST', headers:this.headers(), body:JSON.stringify({ name:bucket, storageClass }), cache:'no-store', signal:AbortSignal.timeout(15000) });
    const body = await safeJson(response);
    if (!response.ok || body.success !== true) return { ok:false, error:providerError(this.providerId,'create',response,body) };
    return { ok:true, data:body.result };
  }
  async delete(bucket: string): Promise<ProviderOperationResult<{deleted:boolean}>> {
    const response = await fetch(`${this.base()}/${encodeURIComponent(bucket)}`, { method:'DELETE', headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(15000) });
    const body = await safeJson(response);
    if (!response.ok || body.success !== true) return { ok:false, error:providerError(this.providerId,'delete',response,body) };
    return { ok:true, data:{deleted:true} };
  }
}
