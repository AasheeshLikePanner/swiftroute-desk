import { appNow } from '../lib/clock';
import { useMemo, useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '../data/db';
import { DexieRepo } from '../data/repo';
import { aiLayer } from '../ai/client';
import { isOfflineNow } from '../offline/status';
import type { EngineDeps } from '../engine/types';
import type { Customer, EventRecord, Message, Rider, Shipment } from '../data/types';

export function useRepo(): DexieRepo {
  const db = getDb();
  return useMemo(() => new DexieRepo(db), [db]);
}

export function useEngine(): EngineDeps {
  const repo = useRepo();
  return useMemo(
    () => ({
      repo,
      ai: aiLayer,
      now: () => appNow(),
      isOffline: isOfflineNow,
    }),
    [repo],
  );
}

export function useRiders(): Rider[] {
  const repo = useRepo();
  return useLiveQuery(() => repo.listRiders(), [], []);
}

export function useShipments(): Shipment[] {
  const repo = useRepo();
  return useLiveQuery(() => repo.listAllShipments(), [], []);
}

export function useCustomers(): Customer[] {
  const db = getDb();
  return useLiveQuery(() => db.customers.toArray(), [], []);
}

export function useEvents(): EventRecord[] {
  const repo = useRepo();
  return useLiveQuery(() => repo.listEvents(), [], []);
}

export function useMessages(): Message[] {
  const repo = useRepo();
  return useLiveQuery(() => repo.listMessages(), [], []);
}

export function useMeta<T>(key: string, fallback: T): T {
  const db = getDb();
  return useLiveQuery(
    async () => {
      const row = await db.meta.get(key);
      return (row?.value as T | undefined) ?? fallback;
    },
    [key],
    fallback,
  );
}

export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => appNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(appNow()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export interface Stats {
  total: number;
  delivered: number;
  delayed: number;
  proactive: number;
  waitingHuman: number;
  queued: number;
}

export function useStats(): Stats {
  const shipments = useShipments();
  const messages = useMessages();
  return useMemo(() => {
    const delivered = shipments.filter((s) => s.status === 'delivered').length;
    const delayed = shipments.filter(
      (s) =>
        s.status === 'failed' ||
        (s.status === 'out_for_delivery' && new Date(s.eta).getTime() > new Date(s.slotEnd).getTime()),
    ).length;
    const outbound = messages.filter((m) => m.direction === 'out');
    return {
      total: shipments.length,
      delivered,
      delayed,
      proactive: outbound.filter((m) => m.status === 'sent').length,
      waitingHuman: outbound.filter((m) => m.needsHuman && m.status === 'draft').length,
      queued: outbound.filter((m) => m.status === 'queued').length,
    };
  }, [shipments, messages]);
}

export function useMaps() {
  const customers = useCustomers();
  const riders = useRiders();
  return useMemo(
    () => ({
      customerById: new Map(customers.map((c) => [c.id, c])),
      riderById: new Map(riders.map((r) => [r.id, r])),
    }),
    [customers, riders],
  );
}
