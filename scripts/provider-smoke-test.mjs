#!/usr/bin/env node
/**
 * Zero-cost provider smoke checks.
 * Read-only GET requests only. No resource creation, mutations, or inference.
 */
const timeoutMs = 10000;
const env = process.env;

function present(name) {
  return Boolean(env[name] && env[name].trim());
}
function report(name, status, detail) {
  console.log(name.padEnd(14), status.padEnd(12), detail);
}
async function get(name, url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      redirect: "error",
    });
    const ok = response.status >= 200 && response.status < 300;
    report(name, ok ? "PASS" : "FAIL", "HTTP " + response.status);
    await response.body?.cancel();
    return ok;
  } catch (error) {
    report(name, "INCONCLUSIVE", error.name === "AbortError" ? "timeout" : error.message);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
function missing(name, vars) {
  const absent = vars.filter((key) => !present(key));
  if (absent.length) {
    report(name, "MISSING", absent.join(", "));
    return true;
  }
  return false;
}
function basic(value) {
  return "Basic " + Buffer.from(value).toString("base64");
}

async function main() {
  console.log("CrunchWebServices provider smoke test (GET-only; no paid actions)\n");
  let attempted = 0;
  let passed = 0;

  if (!missing("Cloudflare", ["CLOUDFLARE_API_TOKEN"])) {
    attempted++;
    if (await get("Cloudflare", "https://api.cloudflare.com/client/v4/user/tokens/verify", {
      Authorization: "Bearer " + env.CLOUDFLARE_API_TOKEN,
    })) passed++;
  }

  if (!missing("Bunny", ["BUNNY_API_KEY"])) {
    attempted++;
    if (await get("Bunny", "https://api.bunny.net/pullzone", {
      AccessKey: env.BUNNY_API_KEY,
    })) passed++;
  }

  if (!missing("OpenRouter", ["OPENROUTER_API_KEY"])) {
    attempted++;
    if (await get("OpenRouter", "https://openrouter.ai/api/v1/models", {
      Authorization: "Bearer " + env.OPENROUTER_API_KEY,
    })) passed++;
  }

  if (!missing("Neon", ["NEON_API_KEY"])) {
    attempted++;
    if (await get("Neon", "https://console.neon.tech/api/v2/projects", {
      Authorization: "Bearer " + env.NEON_API_KEY,
    })) passed++;
  }

  if (!missing("Upstash", ["UPSTASH_EMAIL", "UPSTASH_API_KEY"])) {
    attempted++;
    if (await get("Upstash", "https://api.upstash.com/v2/redis/databases", {
      Authorization: basic(env.UPSTASH_EMAIL + ":" + env.UPSTASH_API_KEY),
    })) passed++;
  }

  if (!missing("E2E", ["E2E_API_TOKEN"])) {
    report("E2E", "NOT TESTED", "confirm official read-only API endpoint before probing");
  }

  console.log("\nRead-only checks passed: " + passed + "/" + attempted);
  console.log("E2E endpoint intentionally not guessed. No resources were changed.");
  if (passed !== attempted) process.exitCode = 1;
}
main().catch((error) => {
  console.error("Smoke test failed safely:", error.message);
  process.exitCode = 1;
});
