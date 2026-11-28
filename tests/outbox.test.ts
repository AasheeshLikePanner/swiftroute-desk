import { describe, expect, it } from 'vitest';
import type { Message } from '../src/data/types';
import {
  copyAllText,
  flushQueue,
  markApproved,
  restoreMessages,
  sendApproved,
  skipMessages,
  snapshotMessages,
  updateMessageText,
} from '../src/offline/outbox';
import { MemoryRepo, TEST_NOW, makeCustomer, makeShipment } from './helpers/memoryRepo';

function makeMessage(
  id: string,
  customerId: string | null,
  shipmentIds: string[],
  overrides: Partial<Message> = {},
): Message {
  return {
    id,
    direction: 'out',
    customerId,
    shipmentIds,
    text: `Message ${id}`,
    lang: 'en',
    intent: 'delay',
    needsHuman: false,
    status: 'draft',
    source: 'rules',
    createdAt: TEST_NOW.toISOString(),
    ...overrides,
  };
}

function setup() {
  const repo = new MemoryRepo();
  const customer = makeCustomer('C0001');
  repo.customers.set(customer.id, customer);
  const shipment = makeShipment('SR-JPR-0001', customer.id, 'R06');
  repo.shipments.set(shipment.id, shipment);
  const message = makeMessage('M1', customer.id, [shipment.id]);
  repo.messages.set(message.id, message);
  return { repo, customer, shipment, message };
}

describe('outbox', () => {
  it('sends an approved message online and records sentAt', async () => {
    const { repo } = setup();
    await markApproved(repo, ['M1']);
    const result = await sendApproved(repo, ['M1'], { offline: false, now: TEST_NOW });
    expect(result).toEqual({ sent: 1, queued: 0, skipped: 0, alreadyDelivered: [] });
    const sent = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(sent?.status).toBe('sent');
    expect(sent?.sentAt).toBe(TEST_NOW.toISOString());
  });

  it('queues while offline and flushes idempotently (O4, O5)', async () => {
    const { repo } = setup();
    await markApproved(repo, ['M1']);
    const queued = await sendApproved(repo, ['M1'], { offline: true, now: TEST_NOW });
    expect(queued.queued).toBe(1);
    expect(queued.sent).toBe(0);

    expect(await flushQueue(repo, { offline: true })).toBe(0);
    expect(await flushQueue(repo, { offline: false, now: TEST_NOW })).toBe(1);
    expect(await flushQueue(repo, { offline: false, now: TEST_NOW })).toBe(0);

    const sent = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(sent?.status).toBe('sent');
  });

  it('M4: drops a draft at send time when every shipment is already delivered', async () => {
    const { repo, shipment } = setup();
    await repo.updateShipment({ ...shipment, status: 'delivered' });
    await markApproved(repo, ['M1']);
    const result = await sendApproved(repo, ['M1'], { offline: false, now: TEST_NOW });
    expect(result.skipped).toBe(1);
    expect(result.sent).toBe(0);
    expect(result.alreadyDelivered).toEqual(['SR-JPR-0001']);
    const message = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(message?.status).toBe('skipped');
    expect(message?.reason).toMatch(/already delivered/i);
  });

  it('M7: snapshots restore an approval for undo', async () => {
    const { repo } = setup();
    const snapshots = await snapshotMessages(repo, ['M1']);
    await markApproved(repo, ['M1']);
    await sendApproved(repo, ['M1'], { offline: false, now: TEST_NOW });
    expect((await repo.listMessages()).find((m) => m.id === 'M1')?.status).toBe('sent');

    await restoreMessages(repo, snapshots);
    const restored = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(restored?.status).toBe('draft');
    expect(restored?.sentAt).toBeUndefined();
  });

  it('skips selected drafts with a reason', async () => {
    const { repo } = setup();
    await skipMessages(repo, ['M1'], 'customer asked us not to send');
    const message = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(message?.status).toBe('skipped');
    expect(message?.reason).toBe('customer asked us not to send');
  });

  it('M6: editing a draft marks it as human-authored and drops the gloss', async () => {
    const { repo } = setup();
    await repo.updateMessage('M1', { gloss: 'English gloss' });
    await updateMessageText(repo, 'M1', 'Edited by staff');
    const message = (await repo.listMessages()).find((m) => m.id === 'M1');
    expect(message?.text).toBe('Edited by staff');
    expect(message?.edited).toBe(true);
    expect(message?.source).toBe('human');
    expect(message?.gloss).toBeUndefined();
  });

  it('copies all queued messages with phone numbers', () => {
    const messages = [
      makeMessage('M1', 'C0001', ['SR-JPR-0001'], { text: 'Late by 1 hour' }),
      makeMessage('M2', null, [], { text: 'General note' }),
    ];
    const text = copyAllText(messages, [{ id: 'C0001', phone: '+91 90000 00001' }]);
    expect(text).toBe('+91 90000 00001: Late by 1 hour\n+91 90000 00000: General note');
  });
});
