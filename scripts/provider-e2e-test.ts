#!/usr/bin/env node
/**
 * Provider smoke/E2E runner for CrunchWebServices.
 *
 * Default mode is credential/config validation only (no paid resources).
 * Set CWS_E2E_ALLOW_RESOURCE_CREATE=true to allow real provider resource
 * creation/deletion. Compute/database may incur provider charges.
 *
 * Run with: npx tsx scripts/provider-e2e-test.ts
 * Report:   provider-e2e-report.json
 */
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

type Check = { provider: string; step: string; status: 'PASS' | 'FAIL' | 'SKIP'; detail: string; resourceId?: string };
const checks: Check[] = [];
const allowCreate = process.env.CWS_E2E_ALLOW_RESOURCE_CREATE === 'true';
const timeout = (ms = 20_000) => AbortSignal.timeout(ms);
const add = (c: Check) => { checks.push(c); console.log(`[${c.status}] ${c.provider} / ${c.step}: ${c.detail}`); };
const env = (key: string) => Boolean(process.env[key]?.trim());
async function jsonOrEmpty(r: Response) { return r.json().catch(() => ({} as any)); }

async function cloudflareR2() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) { add({provider:'Cloudflare R2',step:'credentials',status:'SKIP',detail:'Need CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN'}); return; }
  add({provider:'Cloudflare R2',step:'credentials',status:'PASS',detail:'Required environment variables are present (secret values not printed)'});
  if (!allowCreate) { add({provider:'Cloudflare R2',step:'create/delete',status:'SKIP',detail:'Set CWS_E2E_ALLOW_RESOURCE_CREATE=true to create and clean up a temporary bucket'}); return; }
  const name = `cws-e2e-${randomUUID().slice(0,18)}`;
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets`;
  let created = false;
  try {
    const r = await fetch(base,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({name,storageClass:'Standard'}),signal:timeout()});
    const j = await jsonOrEmpty(r);
    created = r.ok && j.success === true;
    add({provider:'Cloudflare R2',step:'create',status:created?'PASS':'FAIL',detail:created?'Temporary bucket created':`HTTP ${r.status}; provider did not confirm success`,resourceId:name});
  } catch(e) { add({provider:'Cloudflare R2',step:'create',status:'FAIL',detail:String(e)}); }
  if (created) {
    try {
      const r=await fetch(`${base}/${encodeURIComponent(name)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`},signal:timeout()});
      const j=await jsonOrEmpty(r);
      add({provider:'Cloudflare R2',step:'delete/cleanup',status:r.ok&&j.success===true?'PASS':'FAIL',detail:r.ok&&j.success===true?'Temporary bucket deleted':`HTTP ${r.status}; manual cleanup may be needed`,resourceId:name});
    } catch(e) { add({provider:'Cloudflare R2',step:'delete/cleanup',status:'FAIL',detail:`Cleanup request failed: ${String(e)}; manual cleanup needed`,resourceId:name}); }
  }
}

async function bunny() {
  const key=process.env.BUNNY_API_KEY, origin=process.env.CWS_E2E_BUNNY_ORIGIN;
  if (!key) { add({provider:'Bunny CDN',step:'credentials',status:'SKIP',detail:'Need BUNNY_API_KEY'}); return; }
  add({provider:'Bunny CDN',step:'credentials',status:'PASS',detail:'BUNNY_API_KEY present (secret not printed)'});
  if (!allowCreate) { add({provider:'Bunny CDN',step:'create/delete',status:'SKIP',detail:'Set CWS_E2E_ALLOW_RESOURCE_CREATE=true; also provide CWS_E2E_BUNNY_ORIGIN'}); return; }
  if (!origin) { add({provider:'Bunny CDN',step:'create/delete',status:'SKIP',detail:'Set CWS_E2E_BUNNY_ORIGIN to a valid test origin hostname'}); return; }
  const name=`cws-e2e-${randomUUID().slice(0,12)}`;
  let id:string|number|undefined;
  try {
    const r=await fetch('https://api.bunny.net/pullzone',{method:'POST',headers:{'Content-Type':'application/json',AccessKey:key},body:JSON.stringify({Name:name,OriginUrl:origin.startsWith('http')?origin:`https://${origin}`}),signal:timeout()});
    const j=await jsonOrEmpty(r); id=j.Id;
    add({provider:'Bunny CDN',step:'create',status:r.ok&&id?'PASS':'FAIL',detail:r.ok&&id?'Temporary pull zone created':`HTTP ${r.status}; no provider ID`,resourceId:id?String(id):undefined});
  } catch(e) { add({provider:'Bunny CDN',step:'create',status:'FAIL',detail:String(e)}); }
  if(id) {
    try {
      const r=await fetch(`https://api.bunny.net/pullzone/${id}`,{method:'DELETE',headers:{AccessKey:key},signal:timeout()});
      add({provider:'Bunny CDN',step:'delete/cleanup',status:r.ok?'PASS':'FAIL',detail:r.ok?'Temporary pull zone deleted':`HTTP ${r.status}; manual cleanup may be needed`,resourceId:String(id)});
    } catch(e) { add({provider:'Bunny CDN',step:'delete/cleanup',status:'FAIL',detail:`Cleanup request failed: ${String(e)}; manual cleanup needed`,resourceId:String(id)}); }
  }
}

async function main() {
  add({provider:'E2E Networks',step:'credentials',status:env('E2E_API_TOKEN')?'PASS':'SKIP',detail:env('E2E_API_TOKEN')?'E2E_API_TOKEN present; no VM/GPU launched':'E2E_API_TOKEN missing; live compute test skipped'});
  add({provider:'Neon',step:'credentials',status:env('NEON_API_KEY')?'PASS':'SKIP',detail:env('NEON_API_KEY')?'NEON_API_KEY present; no database created':'NEON_API_KEY missing; live database test skipped'});
  add({provider:'OpenRouter',step:'credentials',status:env('OPENROUTER_API_KEY')?'PASS':'SKIP',detail:env('OPENROUTER_API_KEY')?'OPENROUTER_API_KEY present; no paid inference sent':'OPENROUTER_API_KEY missing; live inference test skipped'});
  add({provider:'Supabase',step:'credentials',status:env('NEXT_PUBLIC_SUPABASE_URL')&&env('SUPABASE_SERVICE_ROLE_KEY')?'PASS':'SKIP',detail:env('NEXT_PUBLIC_SUPABASE_URL')&&env('SUPABASE_SERVICE_ROLE_KEY')?'URL and service-role key present; key never printed':'Supabase URL/service role key missing; DB ownership/RLS verification not performed'});
  await cloudflareR2(); await bunny();
  const report={generatedAt:new Date().toISOString(),mode:allowCreate?'provider resource create/delete':'safe credential preflight (no resources)',summary:{pass:checks.filter(x=>x.status==='PASS').length,fail:checks.filter(x=>x.status==='FAIL').length,skip:checks.filter(x=>x.status==='SKIP').length},checks};
  await writeFile('provider-e2e-report.json',JSON.stringify(report,null,2));
  console.log('\nReport written to provider-e2e-report.json');
  if(checks.some(x=>x.status==='FAIL')) process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});
