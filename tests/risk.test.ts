import { describe, expect, it } from 'vitest';
import { riskLabel, scoreRisk } from '../src/rules/risk';
import { makeCustomer, makeShipment } from './helpers/memoryRepo';

describe('risk scoring', () => {
  it('flags a high-risk COD delivery with failed attempts and a weak address', () => {
    const shipment = makeShipment('SR-JPR-0001', 'C1', 'R06', { codAmount: 3500, attemptsToday: 1 });
    const customer = makeCustomer('C1', {
      landmark: undefined,
      pin: undefined,
      pastFailedAttempts: 2,
      isNew: true,
    });
    const risk = scoreRisk({ shipment, customer, riderPendingStops: 50 });
    expect(risk.band).toBe('high');
    expect(risk.score).toBeGreaterThanOrEqual(50);
    expect(risk.reasons).toContain('COD ₹3,500');
    expect(risk.reasons).toContain('no landmark or PIN');
    expect(risk.reasons).toContain('failed 2× before');
    expect(risk.reasons).toContain('attempted today');
    expect(risk.reasons).toContain('rider has 45+ stops');
  });

  it('marks a clean prepaid delivery as low risk', () => {
    const risk = scoreRisk({
      shipment: makeShipment('SR-JPR-0002', 'C2', 'R06', { codAmount: 0 }),
      customer: makeCustomer('C2'),
      riderPendingStops: 10,
    });
    expect(risk.band).toBe('low');
    expect(risk.score).toBe(0);
    expect(risk.reasons).toEqual([]);
  });

  it('puts an ordinary COD stop in the medium band', () => {
    const risk = scoreRisk({
      shipment: makeShipment('SR-JPR-0003', 'C3', 'R06', { codAmount: 499 }),
      customer: makeCustomer('C3'),
      riderPendingStops: 10,
    });
    expect(risk.band).toBe('medium');
    expect(risk.score).toBe(25);
  });

  it('caps failed-attempt points at 30', () => {
    const risk = scoreRisk({
      shipment: makeShipment('SR-JPR-0004', 'C4', 'R06', { codAmount: 0 }),
      customer: makeCustomer('C4', { pastFailedAttempts: 9 }),
      riderPendingStops: 10,
    });
    expect(risk.score).toBe(30);
    expect(risk.reasons).toContain('failed 9× before');
  });

  it('labels bands', () => {
    expect(riskLabel('high')).toBe('High');
    expect(riskLabel('medium')).toBe('Medium');
    expect(riskLabel('low')).toBe('Low');
  });
});
