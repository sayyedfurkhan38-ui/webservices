import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CONFIGURED_MODELS = [
  { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B', enabled_for_inference: true },
  { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3', enabled_for_inference: true },
  { id: 'qwen/qwen-2.5-72b-instruct', name: 'Qwen 2.5 72B', enabled_for_inference: true },
  { id: 'mistralai/mistral-small', name: 'Mistral Small', enabled_for_inference: true },
];

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'ai:invoke');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({
      source: 'configured_not_connected',
      openrouter_configured: false,
      models: CONFIGURED_MODELS,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({
        source: 'configured_fallback',
        openrouter_configured: true,
        error: `OpenRouter model catalog returned HTTP ${res.status}.`,
        models: CONFIGURED_MODELS,
      }, { status: 502, headers: { 'Cache-Control': 'private, no-store' } });
    }
    const json = await res.json().catch(() => ({})) as { data?: Record<string, unknown>[] };
    const enabledSet = new Set(CONFIGURED_MODELS.map((m) => m.id));
    const models = (Array.isArray(json.data) ? json.data : [])
      .filter((m) => typeof m?.id === 'string')
      .map((m) => ({
        id: String(m.id),
        name: String(m.name || m.id),
        context_length: typeof m.context_length === 'number' ? m.context_length : null,
        pricing: m.pricing || null,
        enabled_for_inference: enabledSet.has(String(m.id)),
      }));
    return NextResponse.json({
      source: 'openrouter_live',
      openrouter_configured: true,
      total_provider_models: models.length,
      models,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({
      source: 'configured_fallback',
      openrouter_configured: true,
      error: 'Could not reach OpenRouter model catalog.',
      models: CONFIGURED_MODELS,
    }, { status: 502, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
