import { useSyncExternalStore } from 'react';
import { getMeta, setMeta } from '../data/db';

let simulatedOutage = false;
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function browserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isSimulatedOutage(): boolean {
  return simulatedOutage;
}

export function isOfflineNow(): boolean {
  return !browserOnline() || simulatedOutage;
}

export function setSimulatedOutageInMemory(value: boolean): void {
  simulatedOutage = value;
  notify();
}

export async function setSimulatedOutage(value: boolean): Promise<void> {
  simulatedOutage = value;
  notify();
  try {
    await setMeta('simulatedOutage', value);
  } catch {
    // The in-memory flag still works.
  }
}

export async function hydrateOutage(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  try {
    const stored = await getMeta<boolean>('simulatedOutage');
    simulatedOutage = Boolean(stored);
    notify();
  } catch {
    // Ignore.
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', notify);
    window.addEventListener('offline', notify);
  }
}

export interface OfflineState {
  offline: boolean;
  simulated: boolean;
  browserOffline: boolean;
  setSimulated: (value: boolean) => void;
  label: string;
  tone: 'ok' | 'warn' | 'danger';
}

function getSnapshot(): string {
  return `${browserOnline() ? 1 : 0}:${simulatedOutage ? 1 : 0}`;
}

export function useOfflineStatus(): OfflineState {
  useSyncExternalStore(subscribeStatus, getSnapshot, () => '1:0');
  const online = browserOnline();
  const offline = !online || simulatedOutage;
  return {
    offline,
    simulated: simulatedOutage,
    browserOffline: !online,
    setSimulated: (value: boolean) => {
      void setSimulatedOutage(value);
    },
    label: simulatedOutage ? 'Outage (simulated)' : !online ? 'Offline' : 'Online',
    tone: simulatedOutage ? 'warn' : !online ? 'danger' : 'ok',
  };
}
