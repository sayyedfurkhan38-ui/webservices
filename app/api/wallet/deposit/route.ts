import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  return NextResponse.json({
    error: 'Card and third-party checkout deposits are retired. Use the zero-platform-fee bank transfer workflow on /console/billing.',
  }, { status: 410 });
}
