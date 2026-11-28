import type { SwiftRouteDB } from './db';
import type { Customer, EventRecord, Message, Rider, Shipment } from './types';
import type { Repo } from '../engine/types';

function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export class DexieRepo implements Repo {
  constructor(private db: SwiftRouteDB) {}

  getRider(id: string): Promise<Rider | undefined> {
    return this.db.riders.get(id);
  }

  listRiders(): Promise<Rider[]> {
    return this.db.riders.toArray();
  }

  async listPendingShipmentsForRider(riderId: string): Promise<Shipment[]> {
    const rows = await this.db.shipments.where('riderId').equals(riderId).toArray();
    return rows
      .filter((s) => s.status === 'pending' || s.status === 'out_for_delivery' || s.status === 'rescheduled')
      .sort((a, b) => a.slotStart.localeCompare(b.slotStart));
  }

  async listShipmentsByIds(ids: string[]): Promise<Shipment[]> {
    if (!ids.length) return [];
    const rows = await this.db.shipments.bulkGet(ids);
    return rows.filter((s): s is Shipment => Boolean(s));
  }

  getShipment(id: string): Promise<Shipment | undefined> {
    return this.db.shipments.get(id);
  }

  async updateShipment(shipment: Shipment): Promise<void> {
    await this.db.shipments.put(shipment);
  }

  getCustomer(id: string): Promise<Customer | undefined> {
    return this.db.customers.get(id);
  }

  async findCustomerByPhone(phone: string): Promise<Customer | undefined> {
    const digits = phoneDigits(phone);
    if (!digits) return undefined;
    const rows = await this.db.customers.toArray();
    return rows.find((c) => phoneDigits(c.phone) === digits);
  }

  listShipmentsForCustomer(customerId: string): Promise<Shipment[]> {
    return this.db.shipments.where('customerId').equals(customerId).toArray();
  }

  listAllShipments(): Promise<Shipment[]> {
    return this.db.shipments.toArray();
  }

  getEvent(id: string): Promise<EventRecord | undefined> {
    return this.db.events.get(id);
  }

  listEvents(): Promise<EventRecord[]> {
    return this.db.events.toArray();
  }

  async findRecentEvent(
    riderId: string,
    type: string,
    area: string | null,
    withinMs: number,
    now: Date,
  ): Promise<EventRecord | undefined> {
    const rows = await this.db.events.where('riderId').equals(riderId).toArray();
    const cutoff = now.getTime() - withinMs;
    return rows
      .filter(
        (e) =>
          e.parsed.type === type &&
          (e.parsed.area || null) === area &&
          new Date(e.createdAt).getTime() >= cutoff,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }

  async saveEvent(event: EventRecord): Promise<void> {
    await this.db.events.put(event);
  }

  async updateEvent(event: EventRecord): Promise<void> {
    await this.db.events.put(event);
  }

  async getMessageByDedupeKey(key: string): Promise<Message | undefined> {
    return this.db.messages.where('dedupeKey').equals(key).first();
  }

  listMessages(): Promise<Message[]> {
    return this.db.messages.toArray();
  }

  async saveMessages(messages: Message[]): Promise<void> {
    if (messages.length) await this.db.messages.bulkPut(messages);
  }

  async updateMessage(id: string, patch: Partial<Message>): Promise<void> {
    await this.db.messages.update(id, patch);
  }

  async getMeta<T = unknown>(key: string): Promise<T | undefined> {
    const row = await this.db.meta.get(key);
    return row?.value as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.meta.put({ key, value });
  }
}
