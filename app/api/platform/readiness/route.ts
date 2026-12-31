import { NextResponse } from 'next/server';
import { getPlatformReadiness } from '@/lib/platformReadiness';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const readiness = getPlatformReadiness();
  return NextResponse.json(readiness, {
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
