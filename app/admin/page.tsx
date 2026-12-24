import { notFound } from 'next/navigation';
import { isOwnerAdmin } from '@/lib/adminAuth';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!await isOwnerAdmin()) notFound();
  return <AdminDashboard />;
}
