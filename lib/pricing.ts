export const GST_RATE = 0.18;

export function calculateGst(baseInr: number): {
  base: number;
  gst: number;
  total: number;
} {
  const base = Number(baseInr.toFixed(2));
  const gst = Number((base * GST_RATE).toFixed(2));
  const total = Number((base + gst).toFixed(2));
  return { base, gst, total };
}

export function formatInrAmount(value: number, fractionDigits = 2): string {
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`;
}

export function formatPriceWithGst(baseInr: number, unit: string, fractionDigits = 2): string {
  const { base, total } = calculateGst(baseInr);
  if (fractionDigits > 2) {
    const baseStr = `₹${baseInr.toFixed(fractionDigits)}`;
    const totalStr = `₹${(baseInr * (1 + GST_RATE)).toFixed(fractionDigits)}`;
    return `${baseStr}/${unit} (+18% GST: ${totalStr})`;
  }
  return `${formatInrAmount(base, fractionDigits)}/${unit} (+18% GST: ${formatInrAmount(total, fractionDigits)})`;
}

// Customer-facing server-side billing rates (base INR, exclusive of 18% GST).
export const VM_HOURLY_RATES: Record<string, number> = {
  '1 vCPU / 2 GB': 10.37,
  '2 vCPU / 4 GB': 10.37,
  '4 vCPU / 8 GB': 12.32,
  '8 vCPU / 16 GB': 15.30,
  '16 vCPU / 32 GB': 20.66,
};

export const GPU_HOURLY_RATES: Record<string, number> = {
  'NVIDIA L4 24GB': 111.36,
  'NVIDIA H100 80GB Spot': 303.45,
  'NVIDIA H100 80GB On-Demand': 861.48,
  'H100 80GB': 861.48,
  'A100 80GB': 429.55,
  'L40S 48GB': 150.0,
  'RTX 4090 24GB': 111.36,
};

export const DATABASE_HOURLY_RATE = 12.0; // ₹12 / CU-hour (+18% GST: ₹14.16)
export const POSTGRES_STORAGE_GB_MONTH_RATE = 40.0; // ₹40 / GB-month (+18% GST: ₹47.20)
export const REDIS_COMMANDS_PER_100K_RATE = 25.0; // ₹25 / 100K commands (+18% GST: ₹29.50)
export const REDIS_PER_COMMAND_RATE = REDIS_COMMANDS_PER_100K_RATE / 100_000;
export const CACHE_HOURLY_RATE = 0; // Redis is billed per 100K commands, not hourly.
export const UPTIME_PROBE_RATE = 0.68;
