#!/usr/bin/env node

import process from 'node:process';

const BASE_URL = (process.env.CWS_API_BASE_URL || 'https://api.crunchwebservices.com/v1').replace(/\/+$/, '');
const [area, command, ...args] = process.argv.slice(2);

function option(name, fallback) {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
}

function usage() {
  console.log(`CrunchWebServices CLI

Usage:
  cws-cli auth login
  cws-cli billing balance
  cws-cli compute instances list
  cws-cli compute instances create --name NAME --size SIZE [--region REGION]
  cws-cli storage buckets list
  cws-cli storage buckets create --name NAME [--tier standard|archive]

Set CWS_API_KEY before running commands. Optional: CWS_API_BASE_URL.`);
}

async function request(path, method = 'GET', body) {
  const apiKey = process.env.CWS_API_KEY;
  if (!apiKey) throw new Error('Set CWS_API_KEY to a generated CrunchWebServices API key.');
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `API request failed (${response.status}).`);
  return result;
}

async function main() {
  if (area === 'help' || area === '--help' || area === '-h' || !area) {
    usage();
    return;
  }
  if (area === 'auth' && command === 'login') {
    const result = await request('/console/data');
    console.log(`Authenticated with CrunchWebServices API · wallet balance ₹${Number(result.wallet?.balance ?? 0).toFixed(2)}`);
    return;
  }
  if (area === 'billing' && command === 'balance') {
    const result = await request('/console/data');
    console.log(JSON.stringify({ balance_inr: result.wallet?.balance ?? 0, auto_paused: result.wallet?.auto_paused ?? false }, null, 2));
    return;
  }
  if (area === 'compute' && command === 'instances' && args[0] === 'list') {
    const result = await request('/console/data');
    console.log(JSON.stringify((result.resources || []).filter((resource) => ['compute', 'gpu'].includes(resource.kind)), null, 2));
    return;
  }
  if (area === 'compute' && command === 'instances' && args[0] === 'create') {
    const result = await request('/compute', 'POST', {
      name: option('--name'),
      size: option('--size', '2 vCPU / 4 GB'),
      region: option('--region', 'ap-south-1'),
      type: option('--type', 'vm'),
    });
    console.log(JSON.stringify(result.resource, null, 2));
    return;
  }
  if (area === 'storage' && command === 'buckets' && args[0] === 'list') {
    const result = await request('/console/data');
    console.log(JSON.stringify((result.resources || []).filter((resource) => resource.kind === 'storage'), null, 2));
    return;
  }
  if (area === 'storage' && command === 'buckets' && args[0] === 'create') {
    const result = await request('/storage', 'POST', {
      name: option('--name'),
      tier: option('--tier', 'standard'),
    });
    console.log(JSON.stringify(result.resource, null, 2));
    return;
  }
  usage();
  process.exitCode = 2;
}

main().catch((error) => {
  console.error(`cws-cli: ${error instanceof Error ? error.message : 'Request failed.'}`);
  process.exitCode = 1;
});
