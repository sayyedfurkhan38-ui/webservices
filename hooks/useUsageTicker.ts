'use client';

import { useCallback } from 'react';
import { withTimeout } from '@/lib/withTimeout';

type UsageDetails = {
  service: 'compute' | 'gpu' | 'database' | 'cache' | 'storage' | 'cdn' | 'ai' | 'runtime' | 'monitoring' | 'other';
  quantity: number;
  unit: 'hour' | 'resource_hour' | 'gb' | 'token' | 'probe' | 'invocation' | 'charge';
  resource_id?: string;
};

export function useUsageTicker() {
  // Deduct one billing tick for a resource via the atomic wallet function.
  const tick = useCallback(async (amount: number, description: string, usage: UsageDetails) => {
    const response = await withTimeout(fetch('/api/wallet/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, description, ...usage }),
    }), 'Recording usage');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not record wallet usage.');
    return result as { balance: number; auto_paused: boolean };
  }, []);

  return tick;
}
