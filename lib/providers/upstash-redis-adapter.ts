import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

/** Upstash REST Redis adapter for server-side data-plane commands; managed DB creation is a distinct API. */
export class UpstashRedisAdapter {
  readonly providerId = 'upstash-redis-rest';
  private url() { return requireEnv('UPSTASH_REDIS_REST_URL').replace(/\/$/,''); }
  private token() { return requireEnv('UPSTASH_REDIS_REST_TOKEN'); }
  async command<T=unknown>(command:string[]): Promise<ProviderOperationResult<T>> {
    if (!command.length || command.some(part => typeof part !== 'string')) return { ok:false, error:{provider:this.providerId,operation:'get',code:'INVALID_COMMAND',message:'Redis command must be a non-empty string array.',retryable:false} };
    const response = await fetch(this.url(), { method:'POST', headers:{ Authorization:`Bearer ${this.token()}`, 'Content-Type':'application/json' }, body:JSON.stringify(command), cache:'no-store', signal:AbortSignal.timeout(10000) });
    const body = await safeJson(response);
    if (!response.ok || body.error) return { ok:false, error:providerError(this.providerId,'get',response,body) };
    return { ok:true, data:body.result as T };
  }
  async ping(): Promise<ProviderOperationResult<string>> { return this.command<string>(['PING']); }
  async get(key:string): Promise<ProviderOperationResult<string|null>> { return this.command<string|null>(['GET',key]); }
  async set(key:string,value:string,ttlSeconds?:number): Promise<ProviderOperationResult<string>> {
    return this.command<string>(ttlSeconds && ttlSeconds>0 ? ['SET',key,value,'EX',String(Math.floor(ttlSeconds))] : ['SET',key,value]);
  }
  async delete(key:string): Promise<ProviderOperationResult<number>> { return this.command<number>(['DEL',key]); }
}
