import { appNow } from '../lib/clock';
export interface PendingRiderNote {
  id: string;
  riderId: string;
  text: string;
  transcriptSource?: string;
  createdAt: string;
}

const PENDING_KEY = 'sr_pending_rider_notes';
const HUB_SMS_KEY = 'sr_hub_sms';
const SMS_EVENT = 'sr-sms-to-hub';

function read<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or blocked; the in-memory UI still works.
  }
}

export function savePendingNote(note: Omit<PendingRiderNote, 'id' | 'createdAt'>): PendingRiderNote {
  const full: PendingRiderNote = {
    ...note,
    id: `P-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: appNow().toISOString(),
  };
  const all = read<PendingRiderNote[]>(PENDING_KEY, []);
  all.push(full);
  write(PENDING_KEY, all);
  return full;
}

export function listPendingNotes(): PendingRiderNote[] {
  return read<PendingRiderNote[]>(PENDING_KEY, []);
}

export function removePendingNote(id: string): void {
  write(
    PENDING_KEY,
    read<PendingRiderNote[]>(PENDING_KEY, []).filter((n) => n.id !== id),
  );
}

export function clearPendingNotes(): void {
  write(PENDING_KEY, []);
}

/** The SMS bridge is a simulation of the hub phone receiving an SMS. */
export function sendSmsToHub(text: string): void {
  write(HUB_SMS_KEY, { text, at: appNow().toISOString() });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SMS_EVENT, { detail: text }));
  }
}

export function readHubSms(): string | null {
  const row = read<{ text?: string } | null>(HUB_SMS_KEY, null);
  return row?.text || null;
}

export function clearHubSms(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(HUB_SMS_KEY);
  } catch {
    // Ignore.
  }
}

export function subscribeHubSms(callback: (text: string) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const custom = (event: Event) => callback((event as CustomEvent<string>).detail);
  const storage = (event: StorageEvent) => {
    if (event.key === HUB_SMS_KEY && event.newValue) {
      try {
        const parsed = JSON.parse(event.newValue) as { text?: string };
        if (parsed.text) callback(parsed.text);
      } catch {
        // Ignore malformed storage.
      }
    }
  };
  window.addEventListener(SMS_EVENT, custom);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(SMS_EVENT, custom);
    window.removeEventListener('storage', storage);
  };
}
