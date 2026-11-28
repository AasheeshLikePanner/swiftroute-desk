import { describe, expect, it } from 'vitest';
import type { AiLayer } from '../src/engine/types';
import type { Customer, ParsedNote, Rider, Shipment, TemplateSet } from '../src/data/types';
import {
  createConfirmationDrafts,
  processCustomerMessage,
  processRiderNote,
} from '../src/engine/process';
import { flushQueue, markApproved, sendApproved } from '../src/offline/outbox';
import { MemoryRepo, TEST_NOW, makeCustomer, makeRider, makeShipment } from './helpers/memoryRepo';

interface Fixture {
  repo: MemoryRepo;
  ravi: Rider;
  delhiRider: Rider;
  customers: Customer[];
  shipments: Shipment[];
}

function setup(count = 14): Fixture {
  const repo = new MemoryRepo();
  const ravi = makeRider();
  const delhiRider = makeRider({ id: 'R01', name: 'Arjun Mehta', cityId: 'DEL', areas: ['Saket'] });
  repo.riders.set(ravi.id, ravi);
  repo.riders.set(delhiRider.id, delhiRider);

  const customers: Customer[] = [];
  const shipments: Shipment[] = [];
  for (let i = 1; i <= count; i++) {
    const customer = makeCustomer(`C${String(i).padStart(4, '0')}`, {
      name: i === 1 ? 'Aarav Sharma' : `Customer ${i}`,
      lang: i % 3 === 0 ? 'hi' : i % 3 === 1 ? 'hinglish' : 'en',
    });
    customers.push(customer);
    repo.customers.set(customer.id, customer);
    const shipment = makeShipment(`SR-JPR-${String(i).padStart(4, '0')}`, customer.id, ravi.id);
    shipments.push(shipment);
    repo.shipments.set(shipment.id, shipment);
  }

  // C1 has a second affected shipment (M3).
  const second = makeShipment('SR-JPR-0500', customers[0].id, ravi.id);
  repo.shipments.set(second.id, second);
  shipments.push(second);

  const delhiCustomer = makeCustomer('C9001', { name: 'Delhi Customer', cityId: 'DEL', phone: '+91 90000 09001' });
  repo.customers.set(delhiCustomer.id, delhiCustomer);
  const delhiShipment = makeShipment('SR-DEL-0107', delhiCustomer.id, delhiRider.id, {
    cityId: 'DEL',
    area: 'Saket',
    status: 'delivered',
  });
  repo.shipments.set(delhiShipment.id, delhiShipment);

  return { repo, ravi, delhiRider, customers, shipments };
}

function deps(repo: MemoryRepo, opts: { offline?: () => boolean; ai?: AiLayer } = {}) {
  return {
    repo,
    ai: opts.ai,
    now: () => TEST_NOW,
    isOffline: opts.offline || (() => false),
  };
}

function fakeAi(counter: { parse: number; templates: number; replies: number }): AiLayer {
  const set: TemplateSet = {
    en: 'Hi {name}, your parcel {id} arrives {window}. Reply 2 to reschedule.',
    hi: 'नमस्ते {name}, आपका पार्सल {id} {window} पर पहुँचेगा। दोबारा समय के लिए 2 लिखें।',
    hinglish: 'Namaste {name}, aapka parcel {id} {window} tak pahunchega. Reply 2 to reschedule.',
  };
  return {
    async parseNote(text: string, ctx: { rider: Rider; pendingShipments: Shipment[] }): Promise<ParsedNote> {
      counter.parse += 1;
      return {
        type: 'delay',
        delayMin: 60,
        area: 'Malviya Nagar',
        areaCityId: ctx.rider.cityId,
        mentionedArea: 'Malviya Nagar',
        areaUnknown: false,
        shipmentIds: [],
        reason: `AI: ${text.slice(0, 20)}`,
        lang: 'hinglish',
        defaultsUsed: ['Understood by AI'],
        needsHuman: false,
        confidence: 0.9,
      };
    },
    async parseCustomer(text) {
      counter.parse += 1;
      return {
        intent: 'where_is_my_order',
        lang: 'hinglish',
        shipmentIds: [],
        phone: null,
        needsHuman: false,
        reasons: [],
        sentiment: 'neutral',
        confidence: 0.9,
        intents: ['where_is_my_order'],
      };
    },
    async draftTemplates() {
      counter.templates += 1;
      return set;
    },
    async draftReply(input) {
      counter.replies += 1;
      return {
        text: `Hi ${input.facts.customerName}, your parcel ${input.facts.shipmentIds[0]} arrives ${input.facts.windowLabel}.`,
      };
    },
  };
}

describe('rider note engine', () => {
  it('E10: creates drafts for every affected customer and combines multiple shipments', async () => {
    const { repo, ravi } = setup();
    const result = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar 1 ghanta late',
      forceRules: true,
      now: TEST_NOW,
    });
    expect(result.ignored).toBe(false);
    expect(result.affectedShipments).toHaveLength(15);
    expect(result.drafts).toHaveLength(14);
    const first = result.drafts.find((d) => d.customerId === 'C0001');
    expect(first?.shipmentIds.sort()).toEqual(['SR-JPR-0001', 'SR-JPR-0500']);
    expect(first?.text).toContain('SR-JPR-0001');
    expect(first?.text).toContain('SR-JPR-0500');
    expect(first?.source).toBe('rules');
  });

  it('A8: one template call per event, cached on re-processing', async () => {
    const { repo, ravi } = setup();
    const counter = { parse: 0, templates: 0, replies: 0 };
    const ai = fakeAi(counter);
    const first = await processRiderNote(deps(repo, { ai }), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar traffic 1 ghanta late',
      now: TEST_NOW,
    });
    expect(first.drafts).toHaveLength(14);
    expect(counter.templates).toBe(1);
    expect(counter.parse).toBe(1);

    const second = await processRiderNote(deps(repo, { ai }), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar traffic 1 ghanta late',
      now: new Date(TEST_NOW.getTime() + 2 * 60_000),
    });
    expect(second.merged).toBe(true);
    expect(second.drafts).toHaveLength(0);
    expect(counter.templates).toBe(1);
  });

  it('M1: a repeated note within 10 minutes merges into one event and one message per customer', async () => {
    const { repo, ravi } = setup(3);
    await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar 1 ghanta late',
      forceRules: true,
      now: TEST_NOW,
    });
    const second = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar abhi bhi late',
      forceRules: true,
      now: new Date(TEST_NOW.getTime() + 3 * 60_000),
    });
    expect(second.merged).toBe(true);
    expect(second.drafts).toHaveLength(0);
    expect(await repo.listEvents()).toHaveLength(1);
    expect((await repo.listMessages()).filter((m) => m.direction === 'out')).toHaveLength(3);
  });

  it('M2: a second delay for an already-notified customer says "Update:"', async () => {
    const { repo, ravi } = setup(2);
    const first = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar 1 ghanta late',
      forceRules: true,
      now: TEST_NOW,
    });
    const sent = first.drafts.find((d) => d.customerId === 'C0001')!;
    await repo.updateMessage(sent.id, { status: 'sent' });

    const second = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'bike puncture Malviya Nagar',
      forceRules: true,
      now: new Date(TEST_NOW.getTime() + 5 * 60_000),
    });
    const update = second.drafts.find((d) => d.customerId === 'C0001');
    expect(update?.text.startsWith('Update:')).toBe(true);
  });

  it('O6b/O6c: offline drafts stay local, queue, then flush once on reconnect', async () => {
    const { repo, ravi } = setup(2);
    let offline = true;
    const result = await processRiderNote(deps(repo, { offline: () => offline }), {
      riderId: ravi.id,
      rawText: 'Malviya Nagar 1 ghanta late',
      forceRules: true,
      now: TEST_NOW,
    });
    expect(result.drafts).toHaveLength(2);
    expect(result.drafts.every((d) => d.offline)).toBe(true);
    expect(result.drafts.every((d) => d.source === 'rules')).toBe(true);

    await markApproved(repo, result.drafts.map((d) => d.id));
    const send = await sendApproved(repo, result.drafts.map((d) => d.id), { offline: true, now: TEST_NOW });
    expect(send.queued).toBe(2);
    expect(send.sent).toBe(0);

    offline = false;
    expect(await flushQueue(repo, { offline: false, now: TEST_NOW })).toBe(2);
    expect(await flushQueue(repo, { offline: false, now: TEST_NOW })).toBe(0);
    const messages = (await repo.listMessages()).filter((m) => m.direction === 'out');
    expect(messages.every((m) => m.status === 'sent')).toBe(true);
  });

  it('ignores a note it cannot understand', async () => {
    const { repo, ravi } = setup(2);
    const result = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: '🎉🎉',
      forceRules: true,
      now: TEST_NOW,
    });
    expect(result.ignored).toBe(true);
    expect(result.event).toBeNull();
  });

  it('E6: an area outside the rider city produces no drafts and asks for review', async () => {
    const { repo, ravi } = setup(2);
    const result = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'Saket mein 2 ghante late',
      forceRules: true,
      now: TEST_NOW,
    });
    expect(result.affectedShipments).toHaveLength(0);
    expect(result.drafts).toHaveLength(0);
    expect(result.event?.parsed.areaUnknown).toBe(true);
    expect(result.event?.parsed.needsHuman).toBe(true);
  });

  it('marks a delivered note and skips those shipments afterwards', async () => {
    const { repo, ravi } = setup(2);
    const result = await processRiderNote(deps(repo), {
      riderId: ravi.id,
      rawText: 'SR-JPR-0001 delivered ho gaya',
      forceRules: true,
      now: TEST_NOW,
    });
    expect(result.affectedShipments).toHaveLength(1);
    expect((await repo.getShipment('SR-JPR-0001'))?.status).toBe('delivered');
    // C0001 still has a second pending parcel, so one delivery note is drafted for them.
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0].intent).toBe('delivered');
  });
});

describe('customer message engine', () => {
  it('E10: finds a customer by phone and lists all active shipments', async () => {
    const { repo, customers } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      text: `mera parcel kab aayega ${customers[0].phone}`,
      now: TEST_NOW,
    });
    expect(result.inbound?.customerId).toBe('C0001');
    expect(result.reply?.shipmentIds.sort()).toEqual(['SR-JPR-0001', 'SR-JPR-0500']);
    expect(result.parsed?.intent).toBe('where_is_my_order');
  });

  it('E11: an unknown shipment ID for a known customer asks them to check', async () => {
    const { repo } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      customerId: 'C0001',
      text: 'SR-JPR-9999 kab aayega?',
      now: TEST_NOW,
    });
    expect(result.reply?.needsHuman).toBe(true);
    expect(result.reply?.text).toMatch(/couldn’t find SR-JPR-9999/i);
  });

  it('E12: does not reveal another customer’s shipment details', async () => {
    const { repo } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      customerId: 'C0001',
      text: 'SR-DEL-0107 status?',
      now: TEST_NOW,
    });
    expect(result.reply?.needsHuman).toBe(true);
    expect(result.reply?.text).toMatch(/confirm the phone number and shipment ID/i);
    expect(result.reply?.text).not.toContain('Saket');
  });

  it('E14: a refund request gets the human handoff template', async () => {
    const { repo } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      customerId: 'C0001',
      text: 'kab aayega aur refund bhi chahiye',
      now: TEST_NOW,
    });
    expect(result.parsed?.intent).toBe('refund');
    expect(result.reply?.needsHuman).toBe(true);
    expect(result.reply?.intent).toBe('refund');
    expect(result.reply?.status).toBe('draft');
  });

  it('records a message with no matching customer and asks for an ID', async () => {
    const { repo } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      text: 'hello where is my order',
      now: TEST_NOW,
    });
    expect(result.inbound?.needsHuman).toBe(true);
    expect(result.reply).toBeNull();
    expect(result.message).toMatch(/No matching customer/i);
  });

  it('E13: delivered-but-not-received is a human complaint', async () => {
    const { repo } = setup(2);
    const result = await processCustomerMessage(deps(repo), {
      customerId: 'C9001',
      text: 'SR-DEL-0107 shows delivered but I did not receive it',
      now: TEST_NOW,
    });
    expect(result.parsed?.intent).toBe('complaint_rider');
    expect(result.reply?.needsHuman).toBe(true);
  });

  it('uses AI replies only when the guard accepts them', async () => {
    const { repo } = setup(2);
    const counter = { parse: 0, templates: 0, replies: 0 };
    const result = await processCustomerMessage(deps(repo, { ai: fakeAi(counter) }), {
      customerId: 'C0001',
      text: 'SR-JPR-0001 kab aayega?',
      now: TEST_NOW,
    });
    expect(counter.replies).toBe(1);
    expect(result.reply?.source).toBe('ai');
    expect(result.reply?.guardResult).toMatch(/accepted \(AI\)/i);
  });

  it('falls back to a template when the AI reply invents a time', async () => {
    const { repo } = setup(2);
    const ai = fakeAi({ parse: 0, templates: 0, replies: 0 });
    ai.draftReply = async () => ({ text: 'Your parcel SR-JPR-0001 arrives at 9 PM.' });
    const result = await processCustomerMessage(deps(repo, { ai }), {
      customerId: 'C0001',
      text: 'SR-JPR-0001 kab aayega?',
      now: TEST_NOW,
    });
    expect(result.reply?.source).toBe('rules');
    expect(result.reply?.guardResult).toMatch(/AI reply rejected/i);
    expect(result.reply?.guardResult).toMatch(/outside our window/i);
  });
});

describe('pre-delivery confirmations', () => {
  it('creates one combined draft for a customer with two shipments', async () => {
    const { repo } = setup(2);
    const result = await createConfirmationDrafts(deps(repo), ['SR-JPR-0001', 'SR-JPR-0500'], TEST_NOW);
    expect(result.event.kind).toBe('confirmation');
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0].text).toContain('SR-JPR-0001');
    expect(result.drafts[0].text).toContain('SR-JPR-0500');
  });

  it('refuses to confirm only delivered shipments', async () => {
    const { repo } = setup(2);
    await expect(createConfirmationDrafts(deps(repo), ['SR-DEL-0107'], TEST_NOW)).rejects.toThrow(
      /No deliverable shipments/i,
    );
  });
});
