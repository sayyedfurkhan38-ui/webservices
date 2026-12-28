import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

/** Bunny Pull Zone adapter; cache purge/analytics and origin data-plane checks remain separate capabilities. */
export class BunnyCdnAdapter {
  readonly providerId = 'bunny-cdn';
  private headers() { return { AccessKey:requireEnv('BUNNY_API_KEY'), 'Content-Type':'application/json' }; }
  async list(): Promise<ProviderOperationResult<any[]>> {
    const response = await fetch('https://api.bunny.net/pullzone', { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok || !Array.isArray(body)) return { ok:false, error:providerError(this.providerId,'list',response,body) };
    return { ok:true, data:body };
  }
  async get(id:number): Promise<ProviderOperationResult<any>> {
    const response = await fetch(`https://api.bunny.net/pullzone/${id}`, { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok) return { ok:false, error:providerError(this.providerId,'get',response,body) };
    return { ok:true, data:body };
  }
  async create(name:string, originUrl:string): Promise<ProviderOperationResult<any>> {
    const response = await fetch('https://api.bunny.net/pullzone', { method:'POST', headers:this.headers(), body:JSON.stringify({ Name:name, OriginUrl:originUrl }), cache:'no-store', signal:AbortSignal.timeout(15000) });
    const body = await safeJson(response);
    if (!response.ok || !body?.Id) return { ok:false, error:providerError(this.providerId,'create',response,body) };
    return { ok:true, data:body };
  }
  async delete(id:number): Promise<ProviderOperationResult<{deleted:boolean}>> {
    const response = await fetch(`https://api.bunny.net/pullzone/${id}`, { method:'DELETE', headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(15000) });
    const body = await safeJson(response);
    if (!response.ok) return { ok:false, error:providerError(this.providerId,'delete',response,body) };
    return { ok:true, data:{deleted:true} };
  }
}
