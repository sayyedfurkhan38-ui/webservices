import { NextResponse } from 'next/server';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { insertResourceResilient, recordUsageResilient } from '@/lib/consoleDb';
import { getServiceRoleClient } from '@/lib/apiWallet';

interface LaunchBody { name?: string; type?: 'vm' | 'gpu'; size?: string; region?: string; test_mode?: boolean; }
const GPU_HOURLY: Record<string, number> = { 'NVIDIA H100 80GB On-Demand': 499, 'NVIDIA H100 80GB Spot': 149, 'NVIDIA L4 24GB': 85, 'H100 80GB': 499, 'A100 80GB': 28, 'L40S 48GB': 12, 'RTX 4090 24GB': 5.5 };
const VM_HOURLY: Record<string, number> = { '1 vCPU / 2 GB': 0.6, '2 vCPU / 4 GB': 1.2, '4 vCPU / 8 GB': 6.5, '8 vCPU / 16 GB': 9.6, '16 vCPU / 32 GB': 19.2 };

export async function POST(req: Request) {
  let body: LaunchBody;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (body.test_mode) return NextResponse.json({ error: 'Sandbox launch is not a real VM/GPU. Provider-backed launch required.' }, { status: 400 });
  const authGate = await requirePositiveWallet(req, 'compute:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim();
  const type = body.type === 'gpu' ? 'gpu' : 'vm';
  const region = (body.region || 'ap-south-1').trim();
  const size = (body.size || (type === 'gpu' ? 'NVIDIA L4 24GB' : '4 vCPU / 8 GB')).trim();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) return NextResponse.json({ error: 'Name must be 3-40 chars: letters, numbers, dots, dashes.' }, { status: 400 });
  const hourly = (type === 'gpu' ? GPU_HOURLY : VM_HOURLY)[size];
  if (!hourly) return NextResponse.json({ error: 'Unsupported compute plan. No resource was created.' }, { status: 400 });
  if (authGate.wallet.auto_paused || authGate.wallet.balance < hourly) return NextResponse.json({ error: `Insufficient prepaid balance (needs ₹${hourly.toFixed(2)}/hr).` }, { status: 402 });
  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Resource database unavailable; no instance was launched.' }, { status: 503 });
  const e2eToken = process.env.E2E_API_TOKEN;
  if (!e2eToken) return NextResponse.json({ error: 'E2E provider credentials are not configured. No VM/GPU was created.' }, { status: 503 });

  let providerResponse: Response;
  try {
    providerResponse = await fetch('https://api.cloud.e2enetworks.com/v1/instances', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${e2eToken}` },
      body: JSON.stringify({ name, plan: size, region, image: 'Ubuntu 24.04 LTS', resource_type: type }),
      cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
  } catch { return NextResponse.json({ error: 'E2E provisioning request failed. No local resource was recorded.' }, { status: 502 }); }
  const provider = await providerResponse.json().catch(() => ({}));
  const providerId = provider?.id || provider?.instance_id || provider?.data?.id || provider?.data?.instance_id;
  if (!providerResponse.ok || !providerId) return NextResponse.json({ error: 'E2E provider did not confirm provisioning.', provider_status: providerResponse.status, provider_error: provider?.message || provider?.error || undefined }, { status: 502 });

  let resource;
  try {
    resource = await insertResourceResilient(supabase, authGate.userId, {
      name, kind: type === 'gpu' ? 'gpu' : 'compute', region, size, hourly_rate: hourly,
      status: 'provisioning', status_detail: 'Provider accepted create request; instance state awaiting provider status sync.',
      external_id: String(providerId),
    });
  } catch { return NextResponse.json({ error: 'E2E created a resource but local save failed. Reconcile provider instance.', provider_resource_id: providerId }, { status: 503 }); }
  await recordUsageResilient(supabase, authGate.userId, { amount: 0, description: `Instance ${name} provision request; hourly billing starts after provider status is active.`, service: type, quantity: 0, unit: 'hour', resource_id: resource.id });
  return NextResponse.json({ resource, provider_resource_id: providerId, provider_status: provider.status || 'create_accepted' }, { status: 201 });
}


export async function GET(req: Request) {
  const authGate = await requirePositiveWallet(req, 'compute:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Resource database unavailable.' }, { status: 503 });
  const { data, error } = await supabase.from('resources')
    .select('id,name,kind,region,size,hourly_rate,status,status_detail,external_id,created_at')
    .eq('user_id', authGate.userId).in('kind', ['compute','gpu']).order('created_at',{ascending:false});
  if (error) return NextResponse.json({ error: 'Could not list compute instances.' }, { status: 503 });
  return NextResponse.json({ instances: data || [] });
}

export async function DELETE(req: Request) {
  const authGate = await requirePositiveWallet(req, 'compute:delete');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Resource database unavailable.' }, { status: 503 });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing resource id.' }, { status: 400 });
  const { data: resource, error } = await supabase.from('resources').select('id,user_id,kind,external_id')
    .eq('id',id).eq('user_id',authGate.userId).maybeSingle();
  if (error || !resource || !['compute','gpu'].includes(resource.kind)) return NextResponse.json({ error: 'Compute resource not found.' }, { status: 404 });
  if (!resource.external_id) return NextResponse.json({ error: 'No provider instance ID; refusing local-only deletion.' }, { status: 409 });
  const token = process.env.E2E_API_TOKEN;
  if (!token) return NextResponse.json({ error: 'E2E provider credentials missing; resource was not deleted.' }, { status: 503 });
  let response: Response;
  try {
    response = await fetch(`https://api.cloud.e2enetworks.com/v1/instances/${encodeURIComponent(resource.external_id)}`, {
      method:'DELETE',headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(15000)
    });
  } catch { return NextResponse.json({ error: 'E2E deletion request failed; local record retained.' }, { status: 502 }); }
  if (!response.ok && response.status !== 404) return NextResponse.json({ error: 'E2E rejected deletion; local record retained.',provider_status:response.status }, { status: 502 });
  const { error: deleteError } = await supabase.from('resources').delete().eq('id',id).eq('user_id',authGate.userId);
  if (deleteError) return NextResponse.json({ error: 'Provider deleted instance but local record cleanup failed.',provider_deleted:true }, { status: 503 });
  return NextResponse.json({ success:true,provider_deleted:true });
}


export async function PATCH(req: Request) {
  const authGate = await requirePositiveWallet(req, 'compute:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Resource database unavailable.' }, { status: 503 });
  let body: { id?: string; action?: 'start' | 'stop' };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }); }
  if (!body.id || !['start','stop'].includes(body.action || '')) return NextResponse.json({ error: 'Resource id and start/stop action required.' }, { status: 400 });
  const { data: resource, error } = await supabase.from('resources').select('id,user_id,kind,external_id,status')
    .eq('id',body.id).eq('user_id',authGate.userId).maybeSingle();
  if (error || !resource || !['compute','gpu'].includes(resource.kind)) return NextResponse.json({ error: 'Compute instance not found.' }, { status: 404 });
  if (!resource.external_id) return NextResponse.json({ error: 'Provider instance ID missing; lifecycle action refused.' }, { status: 409 });
  const token=process.env.E2E_API_TOKEN;
  if (!token) return NextResponse.json({ error: 'E2E credentials missing.' }, { status: 503 });
  const action=body.action==='start'?'start':'stop';
  let response: Response;
  try { response=await fetch(`https://api.cloud.e2enetworks.com/v1/instances/${encodeURIComponent(resource.external_id)}/${action}`,{method:'POST',headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(15000)}); }
  catch { return NextResponse.json({error:`E2E ${action} request failed.`},{status:502}); }
  const provider=await response.json().catch(()=>({}));
  if (!response.ok) return NextResponse.json({error:`E2E provider rejected ${action}.`,provider_status:response.status,provider_error:provider?.message},{status:502});
  const {error:updateError}=await supabase.from('resources').update({status:action==='stop'?'paused':'provisioning',status_detail:`Provider accepted ${action}; waiting for status confirmation.`}).eq('id',resource.id).eq('user_id',authGate.userId);
  if(updateError) return NextResponse.json({error:'Provider accepted lifecycle action but local status sync failed.',provider_accepted:true},{status:503});
  return NextResponse.json({success:true,provider_accepted:true,status:action==='stop'?'paused':'provisioning'});
}
