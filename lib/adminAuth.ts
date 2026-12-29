import { auth, currentUser } from '@clerk/nextjs/server';
import { getSupabaseSessionUser } from '@/lib/supabaseAuth';
import { isClerkConfigured } from '@/lib/consoleDb';

function getOwnerAdminEmails(): string[] {
  const extra = (process.env.OWNER_ADMIN_EMAIL || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set(['sayyedfurkhan38@gmail.com', ...extra]));
}

export async function isOwnerAdmin() {
  const allowed = getOwnerAdminEmails();

  // 1. Primary: verified Supabase Auth session
  try {
    const sbUser = await getSupabaseSessionUser();
    if (sbUser && sbUser.emailVerified && allowed.includes(sbUser.email.toLowerCase())) {
      return true;
    }
  } catch {
    // Fall through to legacy Clerk check
  }

  // 2. Fallback: legacy Clerk verified email
  if (!isClerkConfigured()) return false;
  try {
    const { userId } = await auth();
    if (!userId) return false;

    const user = await currentUser();
    return Boolean(
      user?.id === userId &&
      user.emailAddresses.some((address) =>
        allowed.includes(address.emailAddress.toLowerCase())
        && address.verification?.status === 'verified'
      )
    );
  } catch {
    return false;
  }
}
