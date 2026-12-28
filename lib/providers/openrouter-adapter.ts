import type { ProviderOperationResult } from '@/lib/provider-contract';
import { providerError, requireEnv, safeJson } from './provider-utils';

export interface OpenRouterUsage { promptTokens:number; completionTokens:number; costUsd:number; }
export interface OpenRouterInference { content:string; model:string; usage:OpenRouterUsage; }

/** OpenRouter inference adapter; not GPU provisioning/model training. */
export class OpenRouterInferenceAdapter {
  readonly providerId = 'openrouter-inference';
  async infer(model:string,messages:Array<{role:'user'|'assistant'|'system';content:string}>,maxTokens=1024):Promise<ProviderOperationResult<OpenRouterInference>> {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', { method:'POST', headers:{ Authorization:`Bearer ${requireEnv('OPENROUTER_API_KEY')}`, 'Content-Type':'application/json', 'HTTP-Referer':'https://crunchwebservices.com', 'X-OpenRouter-Title':'CrunchWebServices' }, body:JSON.stringify({model,messages,max_tokens:maxTokens}), cache:'no-store', signal:AbortSignal.timeout(30000) });
    const body = await safeJson(response);
    const content = body?.choices?.[0]?.message?.content;
    const usage = body?.usage;
    if (!response.ok || typeof content!=='string' || typeof usage?.prompt_tokens!=='number' || typeof usage?.completion_tokens!=='number' || typeof usage?.cost!=='number') return { ok:false, error:providerError(this.providerId,'create',response,body) };
    return { ok:true, data:{ content, model, usage:{promptTokens:usage.prompt_tokens,completionTokens:usage.completion_tokens,costUsd:usage.cost} } };
  }
}
