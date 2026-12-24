import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';
import { isOwnerAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 1000;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function readAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!await isOwnerAdmin()) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404, headers });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Admin data is not configured.' }, { status: 503, headers });
  }

  try {
    const [profiles, transactions, resources] = await Promise.all([
      readAllPages((from, to) => supabase.from('profiles').select('*').order('created_at', { ascending: false }).range(from, to)),
      readAllPages((from, to) => supabase.from('transactions').select('*').order('created_at', { ascending: false }).range(from, to)),
      readAllPages((from, to) => supabase.from('resources').select('*').order('created_at', { ascending: false }).range(from, to)),
    ]);

    return NextResponse.json({ profiles, transactions, resources, updated_at: new Date().toISOString() }, { headers });
  } catch (error) {
    console.error('Owner admin data query failed.', error);
    return NextResponse.json({ error: 'Could not load complete admin data.' }, { status: 503, headers });
  }
}
