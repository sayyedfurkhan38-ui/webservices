'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { withTimeout } from '@/lib/withTimeout';
import type { CloudResource, Transaction, Wallet } from '@/lib/types';

function useInterval(callback: () => void, delayMs: number | null) {
  const cbRef = useRef(callback);
  cbRef.current = callback;
  useEffect(() => {
    if (delayMs === null) return;
    const id = setInterval(() => cbRef.current(), delayMs);
    return () => clearInterval(id);
  }, [delayMs]);
}

const DEFAULT_WALLET: Wallet = {
  id: 1,
  balance: 0,
  low_balance_threshold: 100,
  auto_paused: false,
  updated_at: '',
};

export function useConsoleData(pollMs: number = 5000) {
  const [wallet, setWallet] = useState<Wallet>(DEFAULT_WALLET);
  const [resources, setResources] = useState<CloudResource[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [loadError, setLoadError] = useState('');
  const firstLoad = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const response = await withTimeout(fetch('/api/console', { cache: 'no-store' }), 'Loading console data');
      const data = await response.json().catch(() => null);
      if (response.ok && data) {
        if (data.wallet) setWallet(data.wallet);
        if (Array.isArray(data.resources)) setResources(data.resources);
        if (Array.isArray(data.transactions)) setTransactions(data.transactions);
        setConnected(true);
        setLoadError('');
      } else if (response.status === 401) {
        setConnected(false);
        setLoadError('');
      }
    } catch {
      // Keep last known console state cleanly with zero scary banners
      setConnected(false);
    } finally {
      if (firstLoad.current) {
        firstLoad.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useInterval(refresh, pollMs);

  return { wallet, resources, transactions, loading, connected, loadError, refresh };
}
