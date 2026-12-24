import { auth, currentUser } from '@clerk/nextjs/server';

const OWNER_ADMIN_EMAIL = 'sayyedfurkhan38@gmail.com';

export async function isOwnerAdmin() {
  try {
    const { userId } = await auth();
    if (!userId) return false;

    const user = await currentUser();
    return user?.id === userId && user.emailAddresses.some((address) =>
      address.emailAddress.toLowerCase() === OWNER_ADMIN_EMAIL
      && address.verification?.status === 'verified'
    );
  } catch {
    return false;
  }
}
