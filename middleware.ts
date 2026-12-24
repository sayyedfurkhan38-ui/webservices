import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextFetchEvent, NextMiddleware, NextRequest, NextResponse } from 'next/server';

const hasClerkConfig = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
);

let cachedHandler: NextMiddleware | null = null;

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  if (!hasClerkConfig) return NextResponse.next();
  if (!cachedHandler) cachedHandler = clerkMiddleware();
  return cachedHandler(request, event);
}

export const config = {
  matcher: ['/((?!.*\\..*|_next).*)', '/', '/(api|trpc)(.*)'],
};
