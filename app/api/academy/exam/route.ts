import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const courseSlug = new URL(request.url).searchParams.get('course')?.trim();
  if (!courseSlug || !/^[a-z0-9-]{1,80}$/.test(courseSlug)) {
    return NextResponse.json({ error: 'A valid course slug is required.' }, { status: 400 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: 'Academy exam is temporarily unavailable.' }, { status: 503 });
  }

  const supabase = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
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
