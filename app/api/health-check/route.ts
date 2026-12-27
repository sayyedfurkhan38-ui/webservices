import { NextResponse } from 'next/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { getR2Credentials, requestR2 } from '@/lib/r2';

export const dynamic = 'force-dynamic';
type CheckStatus = 'operational' | 'unavailable' | 'not_configured';
interface ServiceCheck { id: string; name: string; status: CheckStatus; detail?: string; }
async function probe(id:string,name:string,configured:boolean,run:()=>Promise<Response|{ok:boolean}>):Promise<ServiceCheck>{
  if(!configured)return{id,name,status:'not_configured',detail:'Credentials/config not set'};
  try{const result=await run();const ok=result instanceof Response?result.ok:result.ok;return{id,name,status:ok?'operational':'unavailable',detail:result instanceof Response?'Provider HTTP '+result.status:undefined};}
  catch{return{id,name,status:'unavailable',detail:'Provider request failed or timed out'};}
}
async function get(url:string,headers:HeadersInit){return fetch(url,{headers,cache:'no-store',signal:AbortSignal.timeout(7000)});}
export async function GET(){
 const e2e=process.env.E2E_API_TOKEN,cfAccount=process.env.CLOUDFLARE_ACCOUNT_ID,cfToken=process.env.CLOUDFLARE_API_TOKEN;
 const r2=getR2Credentials(),bunny=process.env.BUNNY_API_KEY,openrouter=process.env.OPENROUTER_API_KEY;
 const neon=process.env.NEON_API_KEY,upstash=process.env.UPSTASH_API_KEY,upstashEmail=process.env.UPSTASH_EMAIL;
 const razorKey=process.env.RAZORPAY_KEY_ID||process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,razorSecret=process.env.RAZORPAY_KEY_SECRET;
 const resend=process.env.RESEND_API_KEY;
 const checks=await Promise.all([
 probe('compute','CWS Compute & GPU Fabric',!!e2e,()=>get('https://api.cloud.e2enetworks.com/v1/instances',{Authorization:'Bearer '+e2e!})),
 probe('storage','CWS S3 Object Storage Core',!!cfAccount&&(!!r2||!!cfToken),async()=>{if(r2)return requestR2(cfAccount!,r2,'GET');return get('https://api.cloudflare.com/client/v4/accounts/'+cfAccount+'/r2/buckets',{Authorization:'Bearer '+cfToken!});}),
 probe('cdn','CWS Global Edge CDN',!!bunny,()=>get('https://api.bunny.net/pullzone?page=1&perPage=1',{AccessKey:bunny!})),
 probe('ai','CWS AI Inference Engine',!!openrouter,()=>get('https://openrouter.ai/api/v1/key',{Authorization:'Bearer '+openrouter!})),
 probe('managed-sql','CWS Managed SQL Engine',!!neon,()=>get('https://console.neon.tech/api/v2/projects?limit=1',{Authorization:'Bearer '+neon!})),
 probe('managed-cache','CWS Managed Cache Engine',!!upstash&&!!upstashEmail,()=>get('https://api.upstash.com/v2/redis/databases',{Authorization:'Basic '+Buffer.from(upstashEmail+':'+upstash).toString('base64')})),
 probe('messaging','CWS Enterprise Messaging',!!resend,()=>get('https://api.resend.com/domains',{Authorization:'Bearer '+resend!})),
 probe('payments','CWS Wallet Payments',!!razorKey&&!!razorSecret,()=>get('https://api.razorpay.com/v1/orders?count=1',{Authorization:'Basic '+Buffer.from(razorKey+':'+razorSecret).toString('base64')})),
 probe('control-plane','CWS Control Plane & DB',!!process.env.NEXT_PUBLIC_SUPABASE_URL&&!!process.env.SUPABASE_SERVICE_ROLE_KEY,async()=>{const db=getResilientSupabaseClient();if(!db)return{ok:false};const{error}=await db.from('profiles').select('id').limit(1);return{ok:!error};})
 ]);
 return NextResponse.json({checks,checked_at:new Date().toISOString()},{headers:{'Cache-Control':'no-store'}});
}
