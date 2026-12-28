import { randomUUID } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CloudResource, ResourceKind, ResourceStatus, Transaction, Wallet } from '@/lib/types';

export interface ProfileRecord {
  id: string;
  email: string;
  full_name: string;
  wallet_balance: number;
  updated_at?: string;
}

export interface ApiKeyRecord {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface SshKeyRecord {
  id: string;
  user_id: string;
  key_type: string;
  fingerprint: string;
  public_key: string;
  created_at: string;
}

export interface WebhookRecord {
  id: string;
  user_id: string;
  endpoint_url: string;
  events: string[];
  created_at: string;
}

export interface OrgProfileRecord {
  user_id: string;
  organization_name: string;
  legal_name: string;
  billing_address: string;
  country: string;
  tax_id: string;
  updated_at: string;
}

export interface AuditLogRecord {
  id: number | string;
  user_id: string;
  event_type: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  created_at: string;
}

export interface DepositRequestRecord {
  id: string;
  user_id: string;
  amount: number;
  currency: 'INR' | 'USD';
  payment_method: 'upi' | 'neft_rtgs' | 'wire_invoice';
  utr: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface StorageObjectRecord {
  key: string;
  bucket_id: string;
  size_bytes: number;
  content_type: string;
  uploaded_at: string;
  content_base64?: string;
}

interface FallbackState {
  profiles: Map<string, ProfileRecord>;
  wallets: Map<string, Wallet>;
  resources: Map<string, CloudResource & { user_id: string }>;
  transactions: (Transaction & { user_id: string; provider_payment_id?: string | null })[];
  apiKeys: Map<string, ApiKeyRecord>;
  sshKeys: Map<string, SshKeyRecord>;
  webhooks: Map<string, WebhookRecord>;
  orgProfiles: Map<string, OrgProfileRecord>;
  auditLogs: AuditLogRecord[];
  depositRequests: DepositRequestRecord[];
  storageObjects: Map<string, StorageObjectRecord>;
  auditSeq: number;
}

const globalForCws = globalThis as typeof globalThis & { __cwsFallbackState?: FallbackState };

function getMemoryStore(): FallbackState {
  if (!globalForCws.__cwsFallbackState) {
    globalForCws.__cwsFallbackState = {
      profiles: new Map(),
      wallets: new Map(),
      resources: new Map(),
      transactions: [],
      apiKeys: new Map(),
      sshKeys: new Map(),
      webhooks: new Map(),
      orgProfiles: new Map(),
      auditLogs: [],
      depositRequests: [],
      storageObjects: new Map(),
      auditSeq: 1,
    };
  }
  return globalForCws.__cwsFallbackState;
}

export function isClerkConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
}

export function getResilientSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch (error) {
    console.warn('Managed data client initialization warning:', error);
    return null;
  }
}

export function getMemoryWallet(userId: string): Wallet {
  const store = getMemoryStore();
  let wallet = store.wallets.get(userId);
  if (!wallet) {
    wallet = {
      id: 1,
      balance: 0,
      low_balance_threshold: 100,
      auto_paused: false,
      updated_at: new Date().toISOString(),
    };
    store.wallets.set(userId, wallet);
  }
  return wallet;
}

export function normalizeResource(row: Record<string, unknown>): CloudResource {
  const kind = String(row.kind || 'compute') as ResourceKind;
  return {
    id: String(row.id || randomUUID()),
    name: String(row.name || 'resource'),
    kind,
    region: String(row.region || 'ap-south-1'),
    size: String(row.size || 'standard'),
    hourly_rate: Number(row.hourly_rate ?? 0) || 0,
    status: (['running', 'paused', 'terminated'].includes(String(row.status)) ? String(row.status) : 'running') as ResourceStatus,
    status_detail: kind === 'secret' ? 'AES-256-GCM encrypted' : (row.status_detail ? String(row.status_detail) : null),
    external_id: kind === 'secret' ? null : (row.external_id ? String(row.external_id) : null),
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

function normalizeTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id || randomUUID()),
    type: row.type === 'deposit' ? 'deposit' : 'usage',
    status: row.status === 'pending' || row.status === 'rejected' ? row.status : 'completed',
    amount: Number(row.amount ?? 0) || 0,
    description: String(row.description || ''),
    balance_after: Number(row.balance_after ?? 0) || 0,
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

export async function ensureProfileAndWallet(
  supabase: SupabaseClient | null,
  userId: string,
  email: string,
  fullName: string
): Promise<{ profile: ProfileRecord; wallet: Wallet; usingFallback: boolean }> {
  const store = getMemoryStore();
  const now = new Date().toISOString();
  const memWallet = getMemoryWallet(userId);
  const safeName = fullName || 'CrunchWebServices Admin';
  const safeEmail = email || '';

  if (!supabase) {
    const profile: ProfileRecord = {
      id: userId,
      email: safeEmail,
      full_name: safeName,
      wallet_balance: memWallet.balance,
      updated_at: now,
    };
    store.profiles.set(userId, profile);
    return { profile, wallet: memWallet, usingFallback: true };
  }

  let usingFallback = false;
  let wallet: Wallet = memWallet;

  // Ensure wallet row
  try {
    await supabase.from('wallet').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
    const { data: walletRow, error: walletErr } = await supabase
      .from('wallet')
      .select('id, balance, low_balance_threshold, auto_paused, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (!walletErr && walletRow) {
      wallet = {
        id: Number(walletRow.id ?? 1),
        balance: Number(walletRow.balance ?? 0),
        low_balance_threshold: Number(walletRow.low_balance_threshold ?? 100),
        auto_paused: Boolean(walletRow.auto_paused ?? false),
        updated_at: String(walletRow.updated_at || now),
      };
      store.wallets.set(userId, wallet);
    } else {
      usingFallback = true;
    }
  } catch {
    usingFallback = true;
  }

  // Try RPC sync if available, then always ensure profiles upsert
  try {
    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('id, email, full_name, wallet_balance')
      .eq('id', userId)
      .maybeSingle();

    if (usingFallback && existingProfile && typeof existingProfile.wallet_balance === 'number') {
      wallet = { ...wallet, balance: Number(existingProfile.wallet_balance) };
      store.wallets.set(userId, wallet);
    }

    const upsertPayload = {
      id: userId,
      email: safeEmail || String(existingProfile?.email || ''),
      full_name: safeName || String(existingProfile?.full_name || 'CrunchWebServices Admin'),
      wallet_balance: wallet.balance,
      updated_at: now,
    };

    const { data: profileData, error: profileErr } = await supabase
      .from('profiles')
      .upsert(upsertPayload, { onConflict: 'id' })
      .select('id, email, full_name, wallet_balance')
      .maybeSingle();

    if (!profileErr && profileData) {
      const profile: ProfileRecord = {
        id: String(profileData.id),
        email: String(profileData.email || ''),
        full_name: String(profileData.full_name || safeName),
        wallet_balance: Number(profileData.wallet_balance ?? wallet.balance),
        updated_at: now,
      };
      store.profiles.set(userId, profile);
      return { profile, wallet, usingFallback: false };
    }
  } catch {
    usingFallback = true;
  }

  const fallbackProfile: ProfileRecord = {
    id: userId,
    email: safeEmail,
    full_name: safeName,
    wallet_balance: wallet.balance,
    updated_at: now,
  };
  store.profiles.set(userId, fallbackProfile);
  return { profile: fallbackProfile, wallet, usingFallback };
}

export async function listResourcesResilient(
  supabase: SupabaseClient | null,
  userId: string,
  options?: { kinds?: ResourceKind[]; includeRawSecret?: boolean }
): Promise<CloudResource[]> {
  const store = getMemoryStore();
  const collected = new Map<string, CloudResource>();

  // Always include memory-persisted resources for this user (may be overwritten by DB rows)
  for (const r of Array.from(store.resources.values())) {
    if (r.user_id !== userId || r.status === 'terminated') continue;
    if (options?.kinds && !options.kinds.includes(r.kind)) continue;
    collected.set(r.id, options?.includeRawSecret ? r : normalizeResource(r as unknown as Record<string, unknown>));
  }

  if (supabase) {
    for (const table of ['resources', 'cloud_resources'] as const) {
      try {
        let query = supabase
          .from(table)
          .select('*')
          .eq('user_id', userId)
          .neq('status', 'terminated')
          .order('created_at', { ascending: false })
          .limit(200);
        if (options?.kinds?.length) {
          query = query.in('kind', options.kinds);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const norm = normalizeResource(row as Record<string, unknown>);
            if (options?.includeRawSecret && row.kind === 'secret') {
              norm.external_id = row.external_id ? String(row.external_id) : null;
            }
            collected.set(norm.id, norm);
          }
        }
      } catch {
        // Ignore missing table / schema variation
      }
    }
  }

  return Array.from(collected.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function getResourceResilient(
  supabase: SupabaseClient | null,
  userId: string,
  id: string
): Promise<(CloudResource & { table?: 'resources' | 'cloud_resources' | 'memory' }) | null> {
  if (supabase) {
    for (const table of ['resources', 'cloud_resources'] as const) {
      try {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('id', id)
          .eq('user_id', userId)
          .neq('status', 'terminated')
          .maybeSingle();
        if (!error && data) {
          const norm = normalizeResource(data as Record<string, unknown>);
          if (data.kind === 'secret') {
            norm.external_id = data.external_id ? String(data.external_id) : null;
          }
          return { ...norm, table };
        }
      } catch {
        // Try next table
      }
    }
  }

  const mem = getMemoryStore().resources.get(id);
  if (mem && mem.user_id === userId && mem.status !== 'terminated') {
    return { ...mem, table: 'memory' };
  }
  return null;
}

export async function insertResourceResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: {
    name: string;
    kind: ResourceKind;
    region: string;
    size: string;
    hourly_rate: number;
    status?: ResourceStatus;
    status_detail?: string | null;
    external_id?: string | null;
  },
  options?: { requirePersistent?: boolean }
): Promise<CloudResource> {
  const row = {
    user_id: userId,
    name: input.name,
    kind: input.kind,
    region: input.region,
    size: input.size,
    hourly_rate: input.hourly_rate,
    status: input.status ?? 'running',
    status_detail: input.status_detail ?? null,
    external_id: input.external_id ?? null,
  };

  if (supabase) {
    const preferredOrder: ('resources' | 'cloud_resources')[] =
      input.kind === 'storage' || input.kind === 'cdn'
        ? ['resources', 'cloud_resources']
        : ['resources', 'cloud_resources'];
    for (const table of preferredOrder) {
      try {
        const { data, error } = await supabase.from(table).insert(row).select('*').single();
        if (!error && data) {
          const saved = normalizeResource(data as Record<string, unknown>);
          getMemoryStore().resources.set(saved.id, { ...saved, user_id: userId });
          await appendAuditLogResilient(supabase, userId, 'create', input.kind, saved.id, `Created ${input.kind}: ${input.name}`);
          return saved;
        }
      } catch {
        // Try next table
      }
    }
  }

  if (options?.requirePersistent) throw new Error('Resource persistence could not be confirmed');

  const fallback: CloudResource & { user_id: string } = {
    id: randomUUID(),
    user_id: userId,
    name: input.name,
    kind: input.kind,
    region: input.region,
    size: input.size,
    hourly_rate: input.hourly_rate,
    status: input.status ?? 'running',
    status_detail: input.status_detail ?? null,
    external_id: input.external_id ?? null,
    created_at: new Date().toISOString(),
  };
  getMemoryStore().resources.set(fallback.id, fallback);
  await appendAuditLogResilient(supabase, userId, 'create', input.kind, fallback.id, `Created ${input.kind}: ${input.name}`);
  return normalizeResource(fallback as unknown as Record<string, unknown>);
}

export async function updateResourceResilient(
  supabase: SupabaseClient | null,
  userId: string,
  id: string,
  patch: Partial<Pick<CloudResource, 'status' | 'status_detail' | 'external_id'>>
): Promise<boolean> {
  let updated = false;
  if (supabase) {
    for (const table of ['resources', 'cloud_resources'] as const) {
      try {
        const { data, error } = await supabase
          .from(table)
          .update(patch)
          .eq('id', id)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();
        if (!error && data) {
          updated = true;
          break;
        }
      } catch {
        // Try next table
      }
    }
  }

  const mem = getMemoryStore().resources.get(id);
  if (mem && mem.user_id === userId) {
    Object.assign(mem, patch);
    updated = true;
  }
  return updated;
}

export async function deleteResourceResilient(
  supabase: SupabaseClient | null,
  userId: string,
  id: string
): Promise<boolean> {
  let removed = false;
  if (supabase) {
    for (const table of ['resources', 'cloud_resources'] as const) {
      try {
        const { data, error } = await supabase
          .from(table)
          .delete()
          .eq('id', id)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();
        if (!error && data) removed = true;
      } catch {
        // Try next table
      }
    }
  }
  const store = getMemoryStore();
  const mem = store.resources.get(id);
  if (mem && mem.user_id === userId) {
    store.resources.delete(id);
    removed = true;
  }
  return removed;
}

export async function listTransactionsResilient(
  supabase: SupabaseClient | null,
  userId: string,
  limit = 50
): Promise<Transaction[]> {
  const store = getMemoryStore();
  const seen = new Map<string, Transaction>();

  for (const tx of store.transactions) {
    if (tx.user_id === userId) {
      seen.set(tx.id, normalizeTransaction(tx as unknown as Record<string, unknown>));
    }
  }

  if (supabase) {
    for (const table of ['transactions', 'wallet_transactions'] as const) {
      try {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const norm = normalizeTransaction(row as Record<string, unknown>);
            seen.set(norm.id, norm);
          }
          if (data.length > 0) break;
        }
      } catch {
        // Try next table
      }
    }
  }

  return Array.from(seen.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

export async function recordUsageResilient(
  supabase: SupabaseClient | null,
  userId: string,
  params: {
    amount: number;
    description: string;
    service: string;
    quantity?: number;
    unit?: string;
    resource_id?: string | null;
  }
): Promise<{ balance: number; auto_paused: boolean }> {
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('record_wallet_usage', {
        p_user_id: userId,
        p_amount: params.amount,
        p_description: params.description,
        p_service: params.service,
        p_quantity: params.quantity ?? 1,
        p_unit: params.unit ?? 'charge',
        p_resource_id: params.resource_id ?? null,
      });
      if (!error && data && typeof data.balance !== 'undefined') {
        const balance = Number(data.balance);
        const autoPaused = Boolean(data.auto_paused);
        const wallet = getMemoryWallet(userId);
        wallet.balance = balance;
        wallet.auto_paused = autoPaused;
        wallet.updated_at = new Date().toISOString();
        return { balance, auto_paused: autoPaused };
      }
    } catch {
      // Fallback to direct wallet update
    }

    try {
      const { data: w } = await supabase.from('wallet').select('balance').eq('user_id', userId).maybeSingle();
      if (w) {
        const nextBal = Math.max(0, Number((Number(w.balance) - params.amount).toFixed(4)));
        const paused = nextBal <= 0;
        await supabase.from('wallet').update({ balance: nextBal, auto_paused: paused, updated_at: new Date().toISOString() }).eq('user_id', userId);
        await supabase.from('profiles').update({ wallet_balance: nextBal, updated_at: new Date().toISOString() }).eq('id', userId);
        for (const table of ['transactions', 'wallet_transactions'] as const) {
          const { error: txErr } = await supabase.from(table).insert({
            user_id: userId,
            type: 'usage',
            amount: params.amount,
            description: params.description,
            balance_after: nextBal,
          });
          if (!txErr) break;
        }
        const memW = getMemoryWallet(userId);
        memW.balance = nextBal;
        memW.auto_paused = paused;
        return { balance: nextBal, auto_paused: paused };
      }
    } catch {
      // Fallback to memory
    }
  }

  const store = getMemoryStore();
  const wallet = getMemoryWallet(userId);
  const nextBal = Math.max(0, Number((wallet.balance - params.amount).toFixed(4)));
  const paused = nextBal <= 0;
  wallet.balance = nextBal;
  wallet.auto_paused = paused;
  wallet.updated_at = new Date().toISOString();
  store.transactions.unshift({
    id: randomUUID(),
    user_id: userId,
    type: 'usage',
    status: 'completed',
    amount: params.amount,
    description: params.description,
    balance_after: nextBal,
    created_at: wallet.updated_at,
  });
  return { balance: nextBal, auto_paused: paused };
}

export async function creditDepositResilient(
  supabase: SupabaseClient | null,
  userId: string,
  params: {
    amount: number;
    description: string;
    paymentId: string;
    fullName: string;
    email: string;
  }
): Promise<{ balance: number }> {
  if (supabase) {
    try {
      const { data: credit, error: creditError } = await supabase.rpc('deposit_wallet_for_user', {
        p_user_id: userId,
        p_amount: params.amount,
        p_description: params.description,
        p_payment_id: params.paymentId,
        p_full_name: params.fullName,
        p_email: params.email,
      });
      if (!creditError && credit && Number.isFinite(Number(credit.balance))) {
        const balance = Number(credit.balance);
        const w = getMemoryWallet(userId);
        w.balance = balance;
        w.auto_paused = false;
        return { balance };
      }
      if (creditError?.code === '23505') {
        const { data: existing } = await supabase.from('transactions')
          .select('balance_after').eq('provider_payment_id', params.paymentId).maybeSingle();
        if (existing && Number.isFinite(Number(existing.balance_after))) {
          return { balance: Number(existing.balance_after) };
        }
      }
    } catch {
      // Fallback below
    }

    try {
      await ensureProfileAndWallet(supabase, userId, params.email, params.fullName);
      const { data: w } = await supabase.from('wallet').select('balance').eq('user_id', userId).maybeSingle();
      const nextBal = Number((Number(w?.balance ?? 0) + params.amount).toFixed(2));
      await supabase.from('wallet').upsert({
        user_id: userId,
        balance: nextBal,
        auto_paused: false,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
      await supabase.from('profiles').upsert({
        id: userId,
        email: params.email,
        full_name: params.fullName,
        wallet_balance: nextBal,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });
      for (const table of ['transactions', 'wallet_transactions'] as const) {
        const { error: txErr } = await supabase.from(table).insert({
          user_id: userId,
          type: 'deposit',
          amount: params.amount,
          description: params.description,
          balance_after: nextBal,
        });
        if (!txErr) break;
      }
      const memW = getMemoryWallet(userId);
      memW.balance = nextBal;
      memW.auto_paused = false;
      return { balance: nextBal };
    } catch {
      // Fallback to memory
    }
  }

  const store = getMemoryStore();
  const existing = store.transactions.find((t) => t.provider_payment_id === params.paymentId && t.user_id === userId);
  if (existing) return { balance: existing.balance_after };
  const wallet = getMemoryWallet(userId);
  const nextBal = Number((wallet.balance + params.amount).toFixed(2));
  wallet.balance = nextBal;
  wallet.auto_paused = false;
  wallet.updated_at = new Date().toISOString();
  store.transactions.unshift({
    id: randomUUID(),
    user_id: userId,
    type: 'deposit',
    status: 'completed',
    amount: params.amount,
    description: params.description,
    balance_after: nextBal,
    provider_payment_id: params.paymentId,
    created_at: wallet.updated_at,
  });
  return { balance: nextBal };
}

export async function listApiKeysResilient(supabase: SupabaseClient | null, userId: string) {
  const seen = new Map<string, Omit<ApiKeyRecord, 'key_hash' | 'user_id'>>();
  for (const key of Array.from(getMemoryStore().apiKeys.values())) {
    if (key.user_id !== userId) continue;
    seen.set(key.id, {
      id: key.id,
      name: key.name,
      key_prefix: key.key_prefix,
      scopes: key.scopes,
      created_at: key.created_at,
      last_used_at: key.last_used_at,
      revoked_at: key.revoked_at,
    });
  }

  if (supabase) {
    try {
      let result = await supabase
        .from('console_api_keys')
        .select('id, name, key_prefix, scopes, created_at, last_used_at, revoked_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (result.error) {
        // Fallback if `scopes` column doesn't exist yet
        const fallbackRes = await supabase
          .from('console_api_keys')
          .select('id, name, key_prefix, created_at, last_used_at, revoked_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        if (!fallbackRes.error && fallbackRes.data) {
          for (const row of fallbackRes.data) {
            seen.set(row.id, { ...row, scopes: ['*'] });
          }
        }
      } else if (result.data) {
        for (const row of result.data) {
          seen.set(row.id, { ...row, scopes: Array.isArray(row.scopes) ? row.scopes : ['*'] });
        }
      }
    } catch {
      // Gracefully use memory store
    }
  }

  return Array.from(seen.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function createApiKeyResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: { name: string; scopes: string[]; keyPrefix: string; keyHash: string }
) {
  const now = new Date().toISOString();
  if (supabase) {
    try {
      let result = await supabase
        .from('console_api_keys')
        .insert({
          user_id: userId,
          name: input.name,
          scopes: input.scopes,
          key_prefix: input.keyPrefix,
          key_hash: input.keyHash,
        })
        .select('id, name, key_prefix, scopes, created_at')
        .single();

      if (result.error) {
        const retry = await supabase
          .from('console_api_keys')
          .insert({
            user_id: userId,
            name: input.name,
            key_prefix: input.keyPrefix,
            key_hash: input.keyHash,
          })
          .select('id, name, key_prefix, created_at')
          .single();
        if (!retry.error && retry.data) {
          const rec: ApiKeyRecord = {
            ...retry.data,
            user_id: userId,
            key_hash: input.keyHash,
            scopes: input.scopes,
            last_used_at: null,
            revoked_at: null,
          };
          getMemoryStore().apiKeys.set(rec.id, rec);
          await appendAuditLogResilient(supabase, userId, 'create', 'api_key', rec.id, `Created API key: ${rec.name}`);
          return { id: rec.id, name: rec.name, key_prefix: rec.key_prefix, scopes: rec.scopes, created_at: rec.created_at };
        }
      } else if (result.data) {
        const rec: ApiKeyRecord = {
          ...result.data,
          user_id: userId,
          key_hash: input.keyHash,
          scopes: Array.isArray(result.data.scopes) ? result.data.scopes : input.scopes,
          last_used_at: null,
          revoked_at: null,
        };
        getMemoryStore().apiKeys.set(rec.id, rec);
        await appendAuditLogResilient(supabase, userId, 'create', 'api_key', rec.id, `Created API key: ${rec.name}`);
        return result.data;
      }
    } catch {
      // Fallback to memory store
    }
  }

  const fallback: ApiKeyRecord = {
    id: randomUUID(),
    user_id: userId,
    name: input.name,
    key_prefix: input.keyPrefix,
    key_hash: input.keyHash,
    scopes: input.scopes,
    created_at: now,
    last_used_at: null,
    revoked_at: null,
  };
  getMemoryStore().apiKeys.set(fallback.id, fallback);
  await appendAuditLogResilient(supabase, userId, 'create', 'api_key', fallback.id, `Created API key: ${fallback.name}`);
  return { id: fallback.id, name: fallback.name, key_prefix: fallback.key_prefix, scopes: fallback.scopes, created_at: fallback.created_at };
}

export async function revokeApiKeyResilient(supabase: SupabaseClient | null, userId: string, id: string): Promise<boolean> {
  const now = new Date().toISOString();
  let revoked = false;
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('console_api_keys')
        .update({ revoked_at: now })
        .eq('id', id)
        .eq('user_id', userId)
        .is('revoked_at', null)
        .select('id')
        .maybeSingle();
      if (!error && data) revoked = true;
    } catch {
      // Ignore
    }
  }
  const mem = getMemoryStore().apiKeys.get(id);
  if (mem && mem.user_id === userId && !mem.revoked_at) {
    mem.revoked_at = now;
    revoked = true;
  }
  return revoked;
}

export async function findApiKeyByHashResilient(supabase: SupabaseClient | null, keyHash: string) {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('console_api_keys')
        .select('id, user_id, scopes')
        .eq('key_hash', keyHash)
        .is('revoked_at', null)
        .maybeSingle();
      if (!error && data) return data as { id: string; user_id: string; scopes: string[] };
    } catch {
      // Ignore
    }
  }
  for (const key of Array.from(getMemoryStore().apiKeys.values())) {
    if (key.key_hash === keyHash && !key.revoked_at) {
      key.last_used_at = new Date().toISOString();
      return { id: key.id, user_id: key.user_id, scopes: key.scopes };
    }
  }
  return null;
}

export async function listSshKeysResilient(supabase: SupabaseClient | null, userId: string) {
  const seen = new Map<string, Omit<SshKeyRecord, 'user_id' | 'public_key'>>();
  for (const key of Array.from(getMemoryStore().sshKeys.values())) {
    if (key.user_id === userId) {
      seen.set(key.id, { id: key.id, key_type: key.key_type, fingerprint: key.fingerprint, created_at: key.created_at });
    }
  }
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_ssh_keys')
        .select('id, key_type, fingerprint, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false });
      if (!error && data) {
        for (const row of data) seen.set(row.id, row);
      }
    } catch {
      // Ignore
    }
  }
  return Array.from(seen.values());
}

export async function createSshKeyResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: { key_type: string; fingerprint: string; public_key: string }
) {
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_ssh_keys')
        .insert({ user_id: userId, ...input })
        .select('id, key_type, fingerprint, created_at').single();
      if (error?.code === '23505') return { duplicate: true as const };
      if (!error && data) {
        getMemoryStore().sshKeys.set(data.id, { ...data, user_id: userId, public_key: input.public_key });
        return { key: data };
      }
    } catch {
      // Fallback
    }
  }
  for (const k of Array.from(getMemoryStore().sshKeys.values())) {
    if (k.user_id === userId && k.fingerprint === input.fingerprint) return { duplicate: true as const };
  }
  const rec: SshKeyRecord = {
    id: randomUUID(),
    user_id: userId,
    key_type: input.key_type,
    fingerprint: input.fingerprint,
    public_key: input.public_key,
    created_at: new Date().toISOString(),
  };
  getMemoryStore().sshKeys.set(rec.id, rec);
  return { key: { id: rec.id, key_type: rec.key_type, fingerprint: rec.fingerprint, created_at: rec.created_at } };
}

export async function deleteSshKeyResilient(supabase: SupabaseClient | null, userId: string, id: string): Promise<boolean> {
  let deleted = false;
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_ssh_keys')
        .delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
      if (!error && data) deleted = true;
    } catch {
      // Ignore
    }
  }
  const mem = getMemoryStore().sshKeys.get(id);
  if (mem && mem.user_id === userId) {
    getMemoryStore().sshKeys.delete(id);
    deleted = true;
  }
  return deleted;
}

export async function listWebhooksResilient(supabase: SupabaseClient | null, userId: string) {
  const seen = new Map<string, Omit<WebhookRecord, 'user_id'>>();
  for (const w of Array.from(getMemoryStore().webhooks.values())) {
    if (w.user_id === userId) {
      seen.set(w.id, { id: w.id, endpoint_url: w.endpoint_url, events: w.events, created_at: w.created_at });
    }
  }
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_webhooks')
        .select('id, endpoint_url, events, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false });
      if (!error && data) {
        for (const row of data) seen.set(row.id, row);
      }
    } catch {
      // Ignore
    }
  }
  return Array.from(seen.values());
}

export async function createWebhookResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: { endpoint_url: string; events: string[] }
) {
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_webhooks')
        .insert({ user_id: userId, ...input })
        .select('id, endpoint_url, events, created_at').single();
      if (!error && data) {
        getMemoryStore().webhooks.set(data.id, { ...data, user_id: userId });
        return data;
      }
    } catch {
      // Fallback
    }
  }
  const rec: WebhookRecord = {
    id: randomUUID(),
    user_id: userId,
    endpoint_url: input.endpoint_url,
    events: input.events,
    created_at: new Date().toISOString(),
  };
  getMemoryStore().webhooks.set(rec.id, rec);
  return { id: rec.id, endpoint_url: rec.endpoint_url, events: rec.events, created_at: rec.created_at };
}

export async function deleteWebhookResilient(supabase: SupabaseClient | null, userId: string, id: string): Promise<boolean> {
  let deleted = false;
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_webhooks')
        .delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
      if (!error && data) deleted = true;
    } catch {
      // Ignore
    }
  }
  const mem = getMemoryStore().webhooks.get(id);
  if (mem && mem.user_id === userId) {
    getMemoryStore().webhooks.delete(id);
    deleted = true;
  }
  return deleted;
}

export async function getOrgProfileResilient(supabase: SupabaseClient | null, userId: string) {
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_organization_profiles')
        .select('organization_name, legal_name, billing_address, country, tax_id, updated_at')
        .eq('user_id', userId).maybeSingle();
      if (!error && data) return data;
    } catch {
      // Fallback
    }
  }
  const mem = getMemoryStore().orgProfiles.get(userId);
  if (!mem) return null;
  const { user_id: _u, ...rest } = mem;
  return rest;
}

export async function upsertOrgProfileResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: Omit<OrgProfileRecord, 'user_id' | 'updated_at'>
) {
  const now = new Date().toISOString();
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_organization_profiles')
        .upsert({ user_id: userId, ...input, updated_at: now })
        .select('organization_name, legal_name, billing_address, country, tax_id, updated_at')
        .single();
      if (!error && data) {
        getMemoryStore().orgProfiles.set(userId, { user_id: userId, ...data });
        return data;
      }
    } catch {
      // Fallback
    }
  }
  const rec: OrgProfileRecord = { user_id: userId, ...input, updated_at: now };
  getMemoryStore().orgProfiles.set(userId, rec);
  const { user_id: _u, ...rest } = rec;
  return rest;
}

export async function listAuditLogsResilient(supabase: SupabaseClient | null, userId: string, limit = 100) {
  const items: AuditLogRecord[] = getMemoryStore().auditLogs.filter((e) => e.user_id === userId);
  if (supabase) {
    try {
      const { data, error } = await supabase.from('console_audit_logs')
        .select('id, event_type, target_type, target_id, summary, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(limit);
      if (!error && Array.isArray(data)) {
        const merged = new Map<string, AuditLogRecord>();
        for (const row of data) merged.set(String(row.id), { ...row, user_id: userId });
        for (const row of items) merged.set(String(row.id), row);
        return Array.from(merged.values())
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .slice(0, limit);
      }
    } catch {
      // Fallback
    }
  }
  return items.slice(0, limit);
}

export async function appendAuditLogResilient(
  supabase: SupabaseClient | null,
  userId: string,
  eventType: string,
  targetType: string,
  targetId: string | null,
  summary: string
) {
  const now = new Date().toISOString();
  if (supabase) {
    try {
      await supabase.from('console_audit_logs').insert({
        user_id: userId,
        event_type: eventType,
        target_type: targetType,
        target_id: targetId,
        summary,
      });
    } catch {
      // Ignore
    }
  }
  const store = getMemoryStore();
  store.auditLogs.unshift({
    id: `mem-${store.auditSeq++}`,
    user_id: userId,
    event_type: eventType,
    target_type: targetType,
    target_id: targetId,
    summary,
    created_at: now,
  });
  if (store.auditLogs.length > 500) store.auditLogs.length = 500;
}

export async function listDepositRequestsResilient(supabase: SupabaseClient | null, userId: string) {
  const seen = new Map<string, DepositRequestRecord>();
  for (const r of getMemoryStore().depositRequests) {
    if (r.user_id === userId) seen.set(r.id, r);
  }
  if (supabase) {
    try {
      const { data, error } = await supabase.from('wallet_deposit_requests')
        .select('id, amount, currency, payment_method, status, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(50);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          seen.set(row.id, {
            id: row.id,
            user_id: userId,
            amount: Number(row.amount),
            currency: row.currency === 'USD' ? 'USD' : 'INR',
            payment_method: row.payment_method,
            utr: null,
            status: row.status,
            created_at: row.created_at,
          });
        }
      }
    } catch {
      // Fallback
    }
  }
  return Array.from(seen.values());
}

export async function createDepositRequestResilient(
  supabase: SupabaseClient | null,
  userId: string,
  input: {
    amount: number;
    payment_method: 'upi' | 'neft_rtgs' | 'wire_invoice';
    utr: string | null;
    company_name?: string;
    billing_address?: string;
    tax_id?: string;
  }
) {
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('submit_wallet_deposit_request', {
        p_user_id: userId,
        p_amount: input.amount,
        p_payment_method: input.payment_method,
        p_utr: input.utr,
        p_company_name: input.company_name || '',
        p_billing_address: input.billing_address || '',
        p_tax_id: input.tax_id || '',
      });
      if (error?.code === '23505') return { duplicate: true as const };
      if (!error && data) return { request: data };
    } catch {
      // Fallback
    }
  }
  const rec: DepositRequestRecord = {
    id: randomUUID(),
    user_id: userId,
    amount: input.amount,
    currency: input.payment_method === 'wire_invoice' ? 'USD' : 'INR',
    payment_method: input.payment_method,
    utr: input.utr,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  getMemoryStore().depositRequests.unshift(rec);
  return { request: rec };
}

// Storage object helpers (in-memory metadata/blob backup when S3 creds aren't set)
export function listBucketObjects(bucketId: string): Omit<StorageObjectRecord, 'content_base64'>[] {
  const results: Omit<StorageObjectRecord, 'content_base64'>[] = [];
  for (const obj of Array.from(getMemoryStore().storageObjects.values())) {
    if (obj.bucket_id === bucketId) {
      results.push({
        key: obj.key,
        bucket_id: obj.bucket_id,
        size_bytes: obj.size_bytes,
        content_type: obj.content_type,
        uploaded_at: obj.uploaded_at,
      });
    }
  }
  return results;
}

export function putBucketObject(obj: StorageObjectRecord) {
  getMemoryStore().storageObjects.set(`${obj.bucket_id}:${obj.key}`, obj);
}

export function getBucketObject(bucketId: string, key: string): StorageObjectRecord | null {
  return getMemoryStore().storageObjects.get(`${bucketId}:${key}`) || null;
}

export function deleteBucketObject(bucketId: string, key: string): boolean {
  return getMemoryStore().storageObjects.delete(`${bucketId}:${key}`);
}
