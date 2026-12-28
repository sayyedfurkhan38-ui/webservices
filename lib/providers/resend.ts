import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';

const RESEND_BASE_URL = 'https://api.resend.com';

export async function sendResendEmail(input: { to: string; subject: string; text: string }) {
  assertEnv('Resend Email', {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  });
  const apiKey = process.env.RESEND_API_KEY!.trim();
  const from = process.env.RESEND_FROM_EMAIL!.trim();

  const res = await providerFetch('Resend Email', `${RESEND_BASE_URL}/emails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.text }),
  });
  const body = await readJsonSafe<{ id?: string; message?: string }>(res);
  if (!res.ok || typeof body?.id !== 'string') {
    throw new ProviderError(
      'Resend Email',
      body?.message || `Resend email delivery failed (HTTP ${res.status}).`,
      { status: 502, upstreamStatus: res.status }
    );
  }
  return { id: body.id, status: 'accepted' as const };
}
