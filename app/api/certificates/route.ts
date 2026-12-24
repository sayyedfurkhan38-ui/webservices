import { randomBytes } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';

const VERIFICATION_ID_PATTERN = /^CWS-CERT-\d{4}-[A-F0-9]{16}$/;
const PASS_MARK = 70;
const requestsByIp = new Map<string, number[]>();

function isRateLimited(request: Request, limit: number) {
  const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const recent = (requestsByIp.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= limit) {
    requestsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  requestsByIp.set(ip, recent);
  if (requestsByIp.size > 5000) {
    for (const [key, times] of Array.from(requestsByIp.entries())) {
      if (!times.some((time) => now - time < 60_000)) requestsByIp.delete(key);
    }
  }
  return false;
}

export async function GET(request: Request) {
  if (isRateLimited(request, 30)) {
    return NextResponse.json({ error: 'Too many verification requests. Please try again shortly.' }, { status: 429 });
  }
  const verificationId = new URL(request.url).searchParams.get('id')?.trim().toUpperCase();
  if (!verificationId || !VERIFICATION_ID_PATTERN.test(verificationId)) {
    return NextResponse.json({ error: 'Enter a valid certificate verification ID.' }, { status: 400 });
  }
  const supabase = getServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Certificate verification is temporarily unavailable.' }, { status: 503 });
  }

  const { data: certificate, error } = await supabase
    .from('certificates')
    .select('learner_name, course_slug, score, verification_id, created_at')
    .eq('verification_id', verificationId)
    .maybeSingle();
  if (error) {
    console.error('Certificate verification lookup failed:', error.message);
    return NextResponse.json({ error: 'Certificate verification is temporarily unavailable.' }, { status: 500 });
  }
  if (!certificate) return NextResponse.json({ error: 'No publicly verifiable certificate matches that ID.' }, { status: 404 });

  const { data: course, error: courseError } = await supabase
    .from('courses')
    .select('title')
    .eq('slug', certificate.course_slug)
    .maybeSingle();
  if (courseError || !course) {
    console.error('Certificate course lookup failed:', courseError?.message || 'Course not found');
    return NextResponse.json({ error: 'Certificate course details are temporarily unavailable.' }, { status: 500 });
  }

  return NextResponse.json({
    certificate: {
      ...certificate,
      course_title: course.title,
      status: certificate.score >= PASS_MARK ? 'verified' : 'invalid',
    },
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (isRateLimited(request, 6)) {
    return NextResponse.json({ error: 'Too many exam submissions. Please wait a moment before trying again.' }, { status: 429 });
  }
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 16_000) {
    return NextResponse.json({ error: 'Exam submission is too large.' }, { status: 413 });
  }
  let body: { course_slug?: unknown; answers?: unknown; learner_name?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const rawAnswers = body.answers;
  if (
    typeof body.course_slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(body.course_slug) ||
    typeof body.learner_name !== 'string' || !body.learner_name.trim() || body.learner_name.trim().length > 120 ||
    !Array.isArray(rawAnswers) || rawAnswers.length < 1 || rawAnswers.length > 100 ||
    !rawAnswers.every((answer: unknown): answer is number => typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 25)
  ) {
    return NextResponse.json({ error: 'Course, learner name, and exam answers are required.' }, { status: 400 });
  }
  const answers: number[] = rawAnswers;

  const serviceClient = getServiceRoleClient();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const scoringClient = serviceClient || (url && anonKey
    ? createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null);
  if (!scoringClient) {
    return NextResponse.json({ error: 'Exam scoring is temporarily unavailable.' }, { status: 503 });
  }
  const { data: questions, error: questionError } = await scoringClient
    .from('exam_questions')
    .select('correct_index, options')
    .eq('course_slug', body.course_slug)
    .order('position');
  if (questionError) {
    console.error('Certificate exam lookup failed:', questionError.message);
    return NextResponse.json({ error: 'Exam scoring is temporarily unavailable.' }, { status: 500 });
  }
  if (!questions?.length || questions.length !== answers.length) {
    return NextResponse.json({ error: 'Exam answers do not match the published exam.' }, { status: 400 });
  }
  if (questions.some((question, index) => answers[index] >= (question.options as unknown[]).length)) {
    return NextResponse.json({ error: 'An answer is outside the available choices.' }, { status: 400 });
  }

  const correct = questions.reduce(
    (score, question, index) => score + (answers[index] === question.correct_index ? 1 : 0),
    0
  );
  const score = Math.round((correct / questions.length) * 100);
  if (score < PASS_MARK) return NextResponse.json({ passed: false, score, certificate: null });
  if (!serviceClient) {
    return NextResponse.json({
      passed: true,
      score,
      certificate: null,
      error: 'The exam was scored, but online certificate storage is not configured.',
    }, { status: 202 });
  }

  const year = new Date().getUTCFullYear();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const verificationId = `CWS-CERT-${year}-${randomBytes(8).toString('hex').toUpperCase()}`;
    const { data: certificate, error } = await serviceClient
      .from('certificates')
      .insert({
        learner_name: body.learner_name.trim(),
        course_slug: body.course_slug,
        score,
        verification_id: verificationId,
      })
      .select()
      .single();
    if (!error && certificate) return NextResponse.json({ passed: true, score, certificate }, { status: 201 });
    if (error?.code !== '23505') {
      console.error('Certificate issuance failed:', error?.message || 'No certificate returned');
      return NextResponse.json({
        passed: true,
        score,
        certificate: null,
        error: 'The exam was scored, but online certificate storage failed.',
      }, { status: 202 });
    }
  }
  return NextResponse.json({
    passed: true,
    score,
    certificate: null,
    error: 'The exam was scored, but a unique public certificate ID could not be generated.',
  }, { status: 202 });
}
