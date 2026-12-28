import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

/**
 * E2E MyAccount API adapter. Uses documented API Key + Auth Token + project ID.
 * API endpoints/SKU payloads must be confirmed against account-specific API docs
 * before enabling create in production. This adapter intentionally refuses create
 * until an explicit provider SKU/image/SSH config is supplied.
 */
export class E2EComputeAdapter {
  readonly providerId = 'e2e-networks';
  private base() { return (process.env.E2E_API_BASE || 'https://api.e2enetworks.com/myaccount/api/v1').replace(/\/$/,''); }
  private headers() { return { Authorization:`Bearer ${requireEnv('E2E_API_TOKEN')}`, 'Content-Type':'application/json' }; }
  private apiKey() { return requireEnv('E2E_API_KEY'); }
  private projectId() { return requireEnv('E2E_PROJECT_ID'); }
  private url(path:string) { const u=new URL(`${this.base()}/${path.replace(/^\//,'')}`);u.searchParams.set('apikey',this.apiKey());u.searchParams.set('project_id',this.projectId());return u.toString(); }
  async list():Promise<ProviderOperationResult<any[]>> {
    const response=await fetch(this.url('nodes/'),{headers:this.headers(),cache:'no-store',signal:AbortSignal.timeout(15000)});
    const body=await safeJson(response);
    if(!response.ok)return {ok:false,error:providerError(this.providerId,'list',response,body)};
    const items=body?.data?.nodes||body?.nodes||body?.data||body;
    if(!Array.isArray(items))return {ok:false,error:{provider:this.providerId,operation:'list',code:'UNEXPECTED_RESPONSE',message:'E2E list response did not contain a node array.',retryable:false,httpStatus:response.status}};
    return {ok:true,data:items};
  }
  async get(nodeId:string):Promise<ProviderOperationResult<any>> {
    const response=await fetch(this.url(`nodes/${encodeURIComponent(nodeId)}/`),{headers:this.headers(),cache:'no-store',signal:AbortSignal.timeout(15000)});
    const body=await safeJson(response);
    if(!response.ok)return {ok:false,error:providerError(this.providerId,'get',response,body)};
    return {ok:true,data:body?.data||body};
  }
  async action(nodeId:string,action:'start'|'stop'|'restart'):Promise<ProviderOperationResult<any>> {
    const response=await fetch(this.url(`nodes/${encodeURIComponent(nodeId)}/actions/`),{method:'POST',headers:this.headers(),body:JSON.stringify({action}),cache:'no-store',signal:AbortSignal.timeout(15000)});
    const body=await safeJson(response);
    if(!response.ok)return {ok:false,error:providerError(this.providerId,action,response,body)};
    return {ok:true,data:body?.data||body};
  }
  async delete(nodeId:string):Promise<ProviderOperationResult<{deleted:boolean}>> {
    const response=await fetch(this.url(`nodes/${encodeURIComponent(nodeId)}/`),{method:'DELETE',headers:this.headers(),cache:'no-store',signal:AbortSignal.timeout(15000)});
    const body=await safeJson(response);
    if(!response.ok)return {ok:false,error:providerError(this.providerId,'delete',response,body)};
    return {ok:true,data:{deleted:true}};
  }
  async create(_input:Record<string,unknown>):Promise<ProviderOperationResult<never>> {
    return {ok:false,error:{provider:this.providerId,operation:'create',code:'SKU_CONFIG_REQUIRED',message:'Real E2E create is disabled until account-supported SKU, image, SSH key and create payload are validated. No VM was launched.',retryable:false}};
  }
}
