import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/data/seed';
import { PINNED } from '../src/rules/lexicon';
import { TEST_NOW } from './helpers/memoryRepo';

const seed = buildSeed(TEST_NOW);

describe('synthetic seed', () => {
  it('builds 500 shipments, 500 customers and 12 riders', () => {
    expect(seed.shipments).toHaveLength(500);
    expect(seed.customers).toHaveLength(500);
    expect(seed.riders).toHaveLength(12);
    expect(new Set(seed.shipments.map((s) => s.id)).size).toBe(500);
  });

  it('is deterministic for the same clock', () => {
    const again = buildSeed(TEST_NOW);
    expect(again.shipments).toEqual(seed.shipments);
    expect(again.customers).toEqual(seed.customers);
    expect(again.riders).toEqual(seed.riders);
  });

  it('pins the hero Jaipur WISMO shipment', () => {
    const shipment = seed.shipments.find((s) => s.id === PINNED.jaipurWismo);
    expect(shipment).toBeDefined();
    expect(shipment?.riderId).toBe(PINNED.ravi);
    expect(shipment?.area).toBe('Malviya Nagar');
    expect(shipment?.status).toBe('pending');
    expect(shipment?.codAmount).toBe(2450);
    const customer = seed.customers.find((c) => c.id === shipment?.customerId);
    expect(customer?.lang).toBe('hinglish');
  });

  it('pins the delivered and failed demo shipments', () => {
    expect(seed.shipments.find((s) => s.id === PINNED.delhiDelivered)?.status).toBe('delivered');
    expect(seed.shipments.find((s) => s.id === PINNED.lucknowFailed)?.status).toBe('failed');
  });

  it('guarantees ~14 pending Malviya Nagar stops for Ravi', () => {
    const stops = seed.shipments.filter(
      (s) => s.riderId === PINNED.ravi && s.area === 'Malviya Nagar' && s.cityId === 'JPR',
    );
    expect(stops.length).toBeGreaterThanOrEqual(14);
    expect(stops.slice(0, 14).every((s) => s.status === 'pending')).toBe(true);
  });

  it('seeds a live inbox with drafts and one exception', () => {
    expect(seed.messages.length).toBeGreaterThanOrEqual(8);
    expect(seed.messages.some((m) => m.direction === 'in')).toBe(true);
    expect(seed.messages.some((m) => m.direction === 'out' && m.status === 'draft')).toBe(true);
    expect(seed.events.some((e) => e.id === 'E-SEED-1')).toBe(true);
  });

  it('uses synthetic phone numbers only', () => {
    expect(seed.customers.every((c) => c.phone.startsWith('+91 90000'))).toBe(true);
    expect(seed.riders.every((r) => r.phone.startsWith('+91 90000'))).toBe(true);
  });
});
