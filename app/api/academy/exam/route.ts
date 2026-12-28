import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';

export async function GET(request: Request) {
  const courseSlug = new URL(request.url).searchParams.get('course')?.trim();
  if (!courseSlug || !/^[a-z0-9-]{1,80}$/.test(courseSlug)) {
    return NextResponse.json({ error: 'A valid course slug is required.' }, { status: 400 });
  }
  const supabase = getServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Academy exam is temporarily unavailable.' }, { status: 503 });
  }

  const { data: questions, error } = await supabase
    .from('exam_questions')
    .select('id, course_slug, position, question, options')
    .eq('course_slug', courseSlug)
    .order('position');
  if (error) {
    console.error('Academy exam lookup failed:', error.message);
    return NextResponse.json({ error: 'Academy exam is temporarily unavailable.' }, { status: 500 });
  }
  return NextResponse.json({ questions }, { headers: { 'Cache-Control': 'no-store' } });
}
