import { NextResponse } from 'next/server';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { recordUsageResilient } from '@/lib/consoleDb';
import { checkRateLimit, clientRateLimitKey } from '@/lib/rateLimit';

interface ChatBody {
  messages?: { role: 'user' | 'assistant'; content: string }[];
  model?: string;
}

interface OpenRouterResponse {
  id?: unknown;
  choices?: { message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown };
}

const MODELS: Record<string, string> = {
  'meta-llama/llama-3.3-70b-instruct': 'Llama 3.3 70B',
  'deepseek/deepseek-chat': 'DeepSeek V3',
  'qwen/qwen-2.5-72b-instruct': 'Qwen 2.5 72B',
  'mistralai/mistral-small': 'Mistral Small',
};

const USD_TO_INR_RATE = 88;

// Temporary conservative provider guardrails; values are USD per 1M tokens.
// Override per model with CWS_OPENROUTER_MAX_PROMPT_USD_1M / COMPLETION env vars.
// Keep each cap below the platform's approved price ceiling; leave unset to fail closed.
const OPENROUTER_MAX_PRICE = {
  prompt: Number(process.env.CWS_OPENROUTER_MAX_PROMPT_USD_1M || 1),
  completion: Number(process.env.CWS_OPENROUTER_MAX_COMPLETION_USD_1M || 2),
};

export async function POST(req: Request) {
  const authGate = await requirePositiveWallet(req, 'ai:invoke');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const limit = checkRateLimit(clientRateLimitKey(req, 'ai:invoke', authGate.userId), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many AI requests. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((limit.resetAtMs - Date.now()) / 1000))) } }
    );
  }
  let body: ChatBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 40) {
    return NextResponse.json({ error: 'Send between 1 and 40 chat messages.' }, { status: 400 });
  }

  const messages: NonNullable<ChatBody['messages']> = [];
  let totalCharacters = 0;
  for (const message of body.messages) {
    if (
      !message || typeof message !== 'object' ||
      !['user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string' ||
      !message.content.trim() ||
      message.content.length > 12_000
    ) {
      return NextResponse.json({ error: 'Each message must have a user or assistant role and contain up to 12,000 characters.' }, { status: 400 });
    }
    totalCharacters += message.content.length;
    if (totalCharacters > 24_000) {
      return NextResponse.json({ error: 'The chat history is too large.' }, { status: 413 });
    }
    messages.push({ role: message.role, content: message.content.trim() });
  }

  if (body.model !== undefined && typeof body.model !== 'string') {
    return NextResponse.json({ error: 'The selected model is not available.' }, { status: 400 });
  }
  const model = body.model || 'meta-llama/llama-3.3-70b-instruct';
  if (!Object.hasOwn(MODELS, model)) {
    return NextResponse.json({ error: 'The selected model is not available.' }, { status: 400 });
  }

  const { wallet } = authGate;
  if (wallet.auto_paused || wallet.balance < 1) {
    return NextResponse.json(
      { error: 'Insufficient prepaid balance. Deposit funds to use the playground.' },
      { status: 402 }
    );
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'CWS AI Inference Engine is not configured for this deployment.' },
      { status: 503 }
    );
  }

  let usageIn = 0;
  let usageOut = 0;
  let content = '';
  let providerCostUsd: number;
  let providerResponse: Response;
  let json: OpenRouterResponse;
  try {
    providerResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://crunchwebservices.com',
        'X-OpenRouter-Title': 'CrunchWebServices AI',
      },
      body: JSON.stringify({ model, messages, max_tokens: 1024, provider: { sort: 'price', max_price: OPENROUTER_MAX_PRICE }, usage: { include: true } }),
      signal: AbortSignal.timeout(30_000),
    });
    json = await providerResponse.json().catch(() => ({})) as OpenRouterResponse;
  } catch {
    return NextResponse.json({ error: 'CWS AI Inference Engine is unavailable.' }, { status: 502 });
  }
  if (!providerResponse.ok) {
    console.error('CWS AI inference request failed.', { status: providerResponse.status });
    return NextResponse.json({ error: 'CWS AI inference request failed.' }, { status: 502 });
  }
  const responseContent = json?.choices?.[0]?.message?.content;
  const promptTokens = json?.usage?.prompt_tokens;
  const completionTokens = json?.usage?.completion_tokens;
  const reportedCost = json?.usage?.cost;
  if (
    typeof responseContent !== 'string' || !responseContent.trim() ||
    typeof promptTokens !== 'number' || !Number.isInteger(promptTokens) || promptTokens < 0 ||
    typeof completionTokens !== 'number' || !Number.isInteger(completionTokens) || completionTokens < 0 ||
    typeof reportedCost !== 'number' || !Number.isFinite(reportedCost) || reportedCost < 0
  ) {
    console.error('CWS AI Inference Engine returned an invalid response or missing usage cost.');
    return NextResponse.json({ error: 'The inference engine did not return valid usage data. No wallet charge was made.' }, { status: 502 });
  }
  content = responseContent;
  usageIn = promptTokens;
  usageOut = completionTokens;
  providerCostUsd = reportedCost;

  const costInr = providerCostUsd > 0
    ? Math.max(Number((providerCostUsd * USD_TO_INR_RATE).toFixed(2)), 0.01)
    : 0;
  if (costInr > 0) {
    try {
      const generationId = typeof json?.id === 'string' && json.id.trim() ? `openrouter:${json.id.trim()}` : null;
      await recordUsageResilient(authGate.supabase, authGate.userId, {
        amount: costInr,
        description: `GenAI ${MODELS[model]} — ${usageIn + usageOut} tokens`,
        service: 'ai',
        quantity: Math.max(usageIn + usageOut, 1),
        unit: 'token',
        resource_id: null,
        idempotency_key: generationId,
      });
    } catch (error) {
      console.error('CWS AI inference wallet charge could not be confirmed.', error);
      return NextResponse.json({ error: 'Inference succeeded, but wallet charging could not be confirmed. Do not retry; contact support.' }, { status: 503 });
    }
  }

  return NextResponse.json({
    content,
    usage: { input_tokens: usageIn, output_tokens: usageOut },
    provider_cost_usd: providerCostUsd,
    cost_inr: costInr,
  });
}
