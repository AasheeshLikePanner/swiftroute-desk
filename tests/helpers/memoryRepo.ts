import type {
  Customer,
  EventRecord,
  Message,
  Rider,
  Shipment,
} from '../../src/data/types';
import type { Repo } from '../../src/engine/types';

/**
 * A tiny in-memory Repo for engine tests. It mirrors the semantics of
 * DexieRepo without touching IndexedDB, so tests stay fast and deterministic.
 */
export class MemoryRepo implements Repo {
  riders = new Map<string, Rider>();
  customers = new Map<string, Customer>();
  shipments = new Map<string, Shipment>();
  events = new Map<string, EventRecord>();
  messages = new Map<string, Message>();
  meta = new Map<string, unknown>();

  getRider(id: string): Promise<Rider | undefined> {
    return Promise.resolve(this.riders.get(id));
  }

  listRiders(): Promise<Rider[]> {
    return Promise.resolve([...this.riders.values()]);
  }

  listPendingShipmentsForRider(riderId: string): Promise<Shipment[]> {
    return Promise.resolve(
      [...this.shipments.values()]
        .filter(
          (s) =>
            s.riderId === riderId &&
            (s.status === 'pending' || s.status === 'out_for_delivery' || s.status === 'rescheduled'),
        )
        .sort((a, b) => a.slotStart.localeCompare(b.slotStart)),
    );
  }

  listShipmentsByIds(ids: string[]): Promise<Shipment[]> {
    return Promise.resolve(ids.map((id) => this.shipments.get(id)).filter((s): s is Shipment => Boolean(s)));
  }

  getShipment(id: string): Promise<Shipment | undefined> {
    return Promise.resolve(this.shipments.get(id));
  }

  updateShipment(shipment: Shipment): Promise<void> {
    this.shipments.set(shipment.id, shipment);
    return Promise.resolve();
  }

  getCustomer(id: string): Promise<Customer | undefined> {
    return Promise.resolve(this.customers.get(id));
  }

  findCustomerByPhone(phone: string): Promise<Customer | undefined> {
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!digits) return Promise.resolve(undefined);
    return Promise.resolve(
      [...this.customers.values()].find((c) => c.phone.replace(/\D/g, '').slice(-10) === digits),
    );
  }

  listShipmentsForCustomer(customerId: string): Promise<Shipment[]> {
    return Promise.resolve([...this.shipments.values()].filter((s) => s.customerId === customerId));
  }

  listAllShipments(): Promise<Shipment[]> {
    return Promise.resolve([...this.shipments.values()]);
  }

  getEvent(id: string): Promise<EventRecord | undefined> {
    return Promise.resolve(this.events.get(id));
  }

  listEvents(): Promise<EventRecord[]> {
    return Promise.resolve([...this.events.values()]);
  }

  findRecentEvent(
    riderId: string,
    type: string,
    area: string | null,
    withinMs: number,
    now: Date,
  ): Promise<EventRecord | undefined> {
    const cutoff = now.getTime() - withinMs;
    return Promise.resolve(
      [...this.events.values()]
        .filter(
          (e) =>
            e.riderId === riderId &&
            e.parsed.type === type &&
            (e.parsed.area || null) === area &&
            new Date(e.createdAt).getTime() >= cutoff,
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0],
    );
  }

  saveEvent(event: EventRecord): Promise<void> {
    this.events.set(event.id, event);
    return Promise.resolve();
  }

  updateEvent(event: EventRecord): Promise<void> {
    this.events.set(event.id, event);
    return Promise.resolve();
  }

  getMessageByDedupeKey(key: string): Promise<Message | undefined> {
    return Promise.resolve([...this.messages.values()].find((m) => m.dedupeKey === key));
  }

  listMessages(): Promise<Message[]> {
    return Promise.resolve([...this.messages.values()]);
  }

  saveMessages(messages: Message[]): Promise<void> {
    for (const message of messages) this.messages.set(message.id, message);
    return Promise.resolve();
  }

  updateMessage(id: string, patch: Partial<Message>): Promise<void> {
    const existing = this.messages.get(id);
    if (existing) this.messages.set(id, { ...existing, ...patch });
    return Promise.resolve();
  }

  getMeta<T = unknown>(key: string): Promise<T | undefined> {
    return Promise.resolve(this.meta.get(key) as T | undefined);
  }

  setMeta(key: string, value: unknown): Promise<void> {
    this.meta.set(key, value);
    return Promise.resolve();
  }
}

export const TEST_NOW = new Date('2026-11-26T10:00:00.000Z'); // 15:30 IST

export function makeRider(overrides: Partial<Rider> = {}): Rider {
  return {
    id: 'R06',
    name: 'Ravi Sharma',
    cityId: 'JPR',
    phone: '+91 90000 10006',
    areas: ['Malviya Nagar', 'Raja Park'],
    ...overrides,
  };
}

export function makeCustomer(id: string, overrides: Partial<Customer> = {}): Customer {
  return {
    id,
    name: 'Aarav Sharma',
    phone: `+91 90000 0${id.replace(/\D/g, '').padStart(4, '0')}`,
    lang: 'hinglish',
    cityId: 'JPR',
    address: 'House 4, Malviya Nagar',
    landmark: 'Shiv Mandir',
    pin: '302017',
    pastFailedAttempts: 0,
    isNew: false,
    ...overrides,
  };
}

export function makeShipment(
  id: string,
  customerId: string,
  riderId: string,
  overrides: Partial<Shipment> = {},
): Shipment {
  const start = new Date('2026-11-26T11:00:00.000Z'); // 16:30 IST
  const end = new Date('2026-11-26T13:00:00.000Z'); // 18:30 IST
  return {
    id,
    customerId,
    riderId,
    cityId: 'JPR',
    area: 'Malviya Nagar',
    codAmount: 0,
    slotStart: start.toISOString(),
    slotEnd: end.toISOString(),
    eta: new Date(start.getTime() + 45 * 60_000).toISOString(),
    status: 'pending',
    attemptsToday: 0,
    sellerName: 'Kiran Store',
    ...overrides,
  };
}
