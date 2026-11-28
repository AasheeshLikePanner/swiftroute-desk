import { describe, expect, it } from 'vitest';
import { parseCsv, parseShipmentsCsv, exportOutboxCsv, SAMPLE_SHIPMENTS_CSV } from '../src/lib/csv';
import type { Customer, Message } from '../src/data/types';
import { makeCustomer } from './helpers/memoryRepo';

describe('CSV import and export (P1)', () => {
  it('parses valid CSV with quotes and commas', () => {
    const text = `col1,col2,"col3, with comma"\nval1,"val2 with ""quotes""",val3`;
    const rows = parseCsv(text);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['col1', 'col2', 'col3, with comma']);
    expect(rows[1]).toEqual(['val1', 'val2 with "quotes"', 'val3']);
  });

  it('parses the sample shipments CSV cleanly', () => {
    const res = parseShipmentsCsv(SAMPLE_SHIPMENTS_CSV);
    expect(res.errors).toHaveLength(0);
    expect(res.validRows.length).toBeGreaterThanOrEqual(6);

    const first = res.validRows[0];
    expect(first.shipmentId).toBe('SR-JPR-9001');
    expect(first.customerName).toBe('Amit Verma');
    expect(first.cityId).toBe('JPR');
    expect(first.area).toBe('Malviya Nagar');
    expect(first.codAmount).toBe(1450);
    expect(first.landmark).toBe('near Gaurav Tower');
    expect(first.pin).toBe('302017');
  });

  it('flags rows with invalid shipment IDs', () => {
    const invalidCsv = `Shipment ID,Customer Name,Phone\nINVALID-123,Test,9000000000\nSR-DEL-0001,Valid,9000000001`;
    const res = parseShipmentsCsv(invalidCsv);
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0].shipmentId).toBe('SR-DEL-0001');
  });

  it('exports outbox messages with customer details', () => {
    const customer = makeCustomer('C0001', { name: 'Aarav Sharma', phone: '+91 90000 00001' });
    const customerMap = new Map<string, Customer>([[customer.id, customer]]);

    const messages: Message[] = [
      {
        id: 'M001',
        direction: 'out',
        customerId: customer.id,
        shipmentIds: ['SR-JPR-0412'],
        text: 'Hi Aarav, your parcel is arriving 4–6 PM.',
        lang: 'en',
        intent: 'delay',
        needsHuman: false,
        status: 'queued',
        source: 'rules',
        createdAt: '2026-11-26T16:00:00.000Z',
      },
    ];

    const csv = exportOutboxCsv(messages, customerMap);
    expect(csv).toContain('Message ID,Recipient Phone,Customer Name');
    expect(csv).toContain('M001,+91 90000 00001,Aarav Sharma,SR-JPR-0412');
    expect(csv).toContain('Hi Aarav, your parcel is arriving 4–6 PM.');
    expect(csv).toContain('queued');
  });
});
