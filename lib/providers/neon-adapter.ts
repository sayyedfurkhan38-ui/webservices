import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

/** Neon project/branch adapter. It provisions PostgreSQL only, not MySQL/Redis/document DB. */
export class NeonPostgresAdapter {
  readonly providerId = 'neon-postgres';
  private headers() { return { Authorization:`Bearer ${requireEnv('NEON_API_KEY')}`, 'Content-Type':'application/json' }; }
  async list(): Promise<ProviderOperationResult<any[]>> {
    const response = await fetch('https://console.neon.tech/api/v2/projects', { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok || !Array.isArray(body.projects)) return { ok:false, error:providerError(this.providerId,'list',response,body) };
    return { ok:true, data:body.projects };
  }
  async get(projectId:string): Promise<ProviderOperationResult<any>> {
    const response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`, { headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(12000) });
    const body = await safeJson(response);
    if (!response.ok || !body.project) return { ok:false, error:providerError(this.providerId,'get',response,body) };
    return { ok:true, data:body.project };
  }
  async create(name:string, regionId:string): Promise<ProviderOperationResult<any>> {
    const response = await fetch('https://console.neon.tech/api/v2/projects', { method:'POST', headers:this.headers(), body:JSON.stringify({ project:{name,region_id:regionId} }), cache:'no-store', signal:AbortSignal.timeout(20000) });
    const body = await safeJson(response);
    if (!response.ok || !body.project?.id) return { ok:false, error:providerError(this.providerId,'create',response,body) };
    return { ok:true, data:body };
  }
  async delete(projectId:string): Promise<ProviderOperationResult<{deleted:boolean}>> {
    const response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`, { method:'DELETE', headers:this.headers(), cache:'no-store', signal:AbortSignal.timeout(15000) });
    const body = await safeJson(response);
    if (!response.ok) return { ok:false, error:providerError(this.providerId,'delete',response,body) };
    return { ok:true, data:{deleted:true} };
  }
}
