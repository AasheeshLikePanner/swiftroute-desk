import { appNow } from '../lib/clock';
import type { Message } from '../data/types';
import type { Repo } from '../engine/types';

let flushing = false;

export function resetFlushGuard(): void {
  flushing = false;
}

export async function markApproved(repo: Repo, ids: string[]): Promise<void> {
  for (const id of ids) {
    await repo.updateMessage(id, { status: 'approved' });
  }
}

export interface SendResult {
  sent: number;
  queued: number;
  skipped: number;
  alreadyDelivered: string[];
}

export async function sendApproved(
  repo: Repo,
  ids: string[],
  opts: { offline: boolean; now?: Date },
): Promise<SendResult> {
  const now = opts.now || appNow();
  const all = await repo.listMessages();
  const byId = new Map(all.map((m) => [m.id, m]));
  const result: SendResult = { sent: 0, queued: 0, skipped: 0, alreadyDelivered: [] };

  for (const id of ids) {
    const message = byId.get(id);
    if (!message || message.status !== 'approved') continue;
    const shipments = await repo.listShipmentsByIds(message.shipmentIds);
    if (shipments.length && shipments.every((s) => s.status === 'delivered')) {
      await repo.updateMessage(id, {
        status: 'skipped',
        reason: 'skipped: already delivered',
      });
      result.skipped += 1;
      result.alreadyDelivered.push(...shipments.map((s) => s.id));
      continue;
    }
    if (opts.offline) {
      await repo.updateMessage(id, { status: 'queued' });
      result.queued += 1;
    } else {
      await repo.updateMessage(id, { status: 'sent', sentAt: now.toISOString() });
      result.sent += 1;
    }
  }
  return result;
}

export async function flushQueue(
  repo: Repo,
  opts: { offline: boolean; now?: Date },
): Promise<number> {
  if (opts.offline) return 0;
  if (flushing) return 0;
  flushing = true;
  try {
    const now = opts.now || appNow();
    const all = await repo.listMessages();
    const queued = all
      .filter((m) => m.status === 'queued')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const message of queued) {
      await repo.updateMessage(message.id, { status: 'sent', sentAt: now.toISOString() });
    }
    return queued.length;
  } finally {
    flushing = false;
  }
}

export async function skipMessages(repo: Repo, ids: string[], reason = 'skipped by staff'): Promise<void> {
  for (const id of ids) {
    await repo.updateMessage(id, { status: 'skipped', reason });
  }
}

export async function updateMessageText(repo: Repo, id: string, text: string): Promise<void> {
  await repo.updateMessage(id, {
    text,
    edited: true,
    source: 'human',
    gloss: undefined,
  });
}

export interface MessageSnapshot {
  id: string;
  status: Message['status'];
  sentAt?: string;
  reason?: string;
}

export async function snapshotMessages(repo: Repo, ids: string[]): Promise<MessageSnapshot[]> {
  const all = await repo.listMessages();
  return all
    .filter((m) => ids.includes(m.id))
    .map((m) => ({ id: m.id, status: m.status, sentAt: m.sentAt, reason: m.reason }));
}

export async function restoreMessages(repo: Repo, snapshots: MessageSnapshot[]): Promise<void> {
  for (const snapshot of snapshots) {
    await repo.updateMessage(snapshot.id, {
      status: snapshot.status,
      sentAt: snapshot.sentAt,
      reason: snapshot.reason,
    });
  }
}

export async function queuedMessages(repo: Repo): Promise<Message[]> {
  const all = await repo.listMessages();
  return all.filter((m) => m.status === 'queued').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function copyAllText(messages: Message[], customers: { id: string; phone: string }[]): string {
  const byCustomer = new Map(customers.map((c) => [c.id, c]));
  return messages
    .map((m) => {
      const customer = m.customerId ? byCustomer.get(m.customerId) : undefined;
      const phone = customer?.phone || '+91 90000 00000';
      return `${phone}: ${m.text}`;
    })
    .join('\n');
}
