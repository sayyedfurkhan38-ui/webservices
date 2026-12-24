import type { SupabaseClient } from '@supabase/supabase-js';

export async function deductWallet(
  client: SupabaseClient,
  userId: string,
  amount: number,
  description: string
): Promise<{ balance: number; auto_paused: boolean } | null> {
  const { data, error } = await client.rpc('record_wallet_usage', {
    p_user_id: userId,
    p_amount: amount,
    p_description: description,
    p_service: 'other',
    p_quantity: 1,
    p_unit: 'charge',
    p_resource_id: null,
  });
  if (error || !data) return null;
  return data as { balance: number; auto_paused: boolean };
}

export async function getWallet(client: SupabaseClient, userId: string) {
  const { data } = await client.from('wallet').select('*').eq('user_id', userId).maybeSingle();
  return data;
}
