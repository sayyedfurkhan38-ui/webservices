import { NextResponse } from 'next/server';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';
import { isProviderError } from '@/lib/providers/http';
import { sendResendEmail } from '@/lib/providers/resend';

interface EmailBody {
  to?: string;
  subject?: string;
  text?: string;
}

export async function POST(req: Request) {
  let body: EmailBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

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

  let sent;
  try {
    sent = await sendResendEmail({ to, subject, text });
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Resend email delivery failed.' }, { status: 502 });
  }

  await appendAuditLogResilient(
    authGate.supabase,
    authGate.userId,
    'send',
    'email',
    sent.id,
    `Email accepted by Resend for ${to} — ${subject}`
  );

  return NextResponse.json(sent, { status: 201 });
}
