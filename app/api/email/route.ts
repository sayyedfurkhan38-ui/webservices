import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';

interface EmailBody {
  to?: string;
  subject?: string;
  text?: string;
  test_mode?: boolean;
}

export async function POST(req: Request) {
  let body: EmailBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const testMode = Boolean(body.test_mode);
  const authGate = await requirePositiveWallet(req, 'messaging:send', { allowZero: true });
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const to = (body.to || '').trim();
  const subject = (body.subject || '').trim();
  const text = (body.text || '').trim();
  if (to.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json({ error: 'A valid recipient email address is required.' }, { status: 400 });
  }
  if (!subject || subject.length > 200 || !text || text.length > 10000) {
    return NextResponse.json({ error: 'Subject (max 200 characters) and message (max 10,000 characters) are required.' }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  let messageId = `cws-msg-${randomUUID().slice(0, 12)}`;
  let status = 'queued_sandbox';

  if (!testMode && apiKey && from) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ from, to: [to], subject, text }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && typeof result.id === 'string') {
        messageId = result.id;
        status = 'accepted';
      }
    } catch {
      // Keep graceful sandbox log
    }
  }

  await appendAuditLogResilient(
    authGate.supabase,
    authGate.userId,
    'send',
    'email',
    messageId,
    `Email ${status === 'accepted' ? 'sent' : 'logged (sandbox)'} to ${to} — ${subject}`
  );

  return NextResponse.json({ id: messageId, status }, { status: 201 });
}
