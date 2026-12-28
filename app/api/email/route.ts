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

  const testMode = body.test_mode === true;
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

  let messageId: string;
  const status = testMode ? 'sandbox_logged' : 'accepted';

  if (testMode) {
    messageId = `cws-msg-${randomUUID().slice(0, 12)}`;
  } else {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) return NextResponse.json({ error: 'Email sending is unavailable.' }, { status: 503 });
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ from, to: [to], subject, text }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Email provider rejected the request');
      const result = await response.json();
      if (typeof result?.id !== 'string' || !result.id) throw new Error('Email provider acceptance unconfirmed');
      messageId = result.id;
    } catch {
      return NextResponse.json({ error: 'Email provider acceptance could not be confirmed.' }, { status: 502 });
    }
  }

  await appendAuditLogResilient(
    authGate.supabase,
    authGate.userId,
    'send',
    'email',
    messageId,
    `Email ${status === 'accepted' ? 'accepted by provider' : 'logged (sandbox)'} to ${to} — ${subject}`
  );

  return NextResponse.json({ id: messageId, status }, { status: 201 });
}
