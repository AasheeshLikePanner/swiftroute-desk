import { appNow, resetClock } from "../lib/clock";
import Dexie, { type Table } from 'dexie';
import type {
  City,
  Customer,
  EventRecord,
  Message,
  Meta,
  Rider,
  Shipment,
} from './types';
import { buildSeed, SEED_VERSION } from './seed';

export class SwiftRouteDB extends Dexie {
  cities!: Table<City, string>;
  riders!: Table<Rider, string>;
  customers!: Table<Customer, string>;
  shipments!: Table<Shipment, string>;
  events!: Table<EventRecord, string>;
  messages!: Table<Message, string>;
  meta!: Table<Meta, string>;

  constructor(name = 'swiftroute-desk') {
    super(name);
    this.version(1).stores({
      cities: 'id',
      riders: 'id, cityId',
      customers: 'id, cityId, phone, lang',
      shipments: 'id, customerId, riderId, cityId, area, status, slotStart',
      events: 'id, riderId, createdAt, dedupeKey',
      messages: 'id, direction, customerId, eventId, status, dedupeKey, replyToId, createdAt',
      meta: 'key',
    });
  }
}

let dbInstance: SwiftRouteDB | null = null;
let memoryFallback = false;

export function isMemoryFallback(): boolean {
  return memoryFallback;
}

export function getDb(): SwiftRouteDB {
  if (!dbInstance) throw new Error('Database not initialised. Call initDb() first.');
  return dbInstance;
}

async function openWithFallback(): Promise<SwiftRouteDB> {
  if (!globalThis.indexedDB) {
    await import('fake-indexeddb/auto');
    memoryFallback = true;
  }
  let db = new SwiftRouteDB(memoryFallback ? 'swiftroute-desk-memory' : 'swiftroute-desk');
  try {
    await db.open();
    return db;
  } catch {
    // Strict private mode or a broken IndexedDB: keep the app alive in memory.
    await import('fake-indexeddb/auto');
    memoryFallback = true;
    db = new SwiftRouteDB('swiftroute-desk-memory');
    await db.open();
    return db;
  }
}

export async function initDb(): Promise<{ db: SwiftRouteDB; memory: boolean }> {
  if (dbInstance) return { db: dbInstance, memory: memoryFallback };
  const db = await openWithFallback();
  await ensureSeed(db);
  dbInstance = db;
  try {
    if (typeof navigator !== 'undefined') await navigator.storage?.persist?.();
  } catch {
    // Best effort only.
  }
  return { db, memory: memoryFallback };
}

export async function ensureSeed(db: SwiftRouteDB): Promise<void> {
  const version = await db.meta.get('seedVersion');
  const shipmentCount = await db.shipments.count();
  if (version?.value !== SEED_VERSION || shipmentCount === 0) {
    await resetDb(db, { keepTour: true });
  }
}

export async function resetDb(
  db: SwiftRouteDB,
  opts: { keepTour?: boolean } = {},
): Promise<void> {
  const tour = await db.meta.get('tourDismissed');
  const keepTour = opts.keepTour !== false && Boolean(tour?.value);
  resetClock();
  const data = buildSeed(appNow());

  await db.transaction(
    'rw',
    [db.cities, db.riders, db.customers, db.shipments, db.events, db.messages, db.meta],
    async () => {
      await Promise.all([
        db.cities.clear(),
        db.riders.clear(),
        db.customers.clear(),
        db.shipments.clear(),
        db.events.clear(),
        db.messages.clear(),
        db.meta.clear(),
      ]);
      await db.cities.bulkAdd(data.cities);
      await db.riders.bulkAdd(data.riders);
      await db.customers.bulkAdd(data.customers);
      await db.shipments.bulkAdd(data.shipments);
      if (data.events.length) await db.events.bulkAdd(data.events);
      if (data.messages.length) await db.messages.bulkAdd(data.messages);
      await db.meta.bulkAdd(data.meta);
      await db.meta.put({ key: 'tourDismissed', value: keepTour });
      await db.meta.put({ key: 'simulatedOutage', value: false });
    },
  );
}

export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  const row = await getDb().meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await getDb().meta.put({ key, value });
}
