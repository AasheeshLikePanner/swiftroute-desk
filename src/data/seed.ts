import { appNow } from '../lib/clock';
import type {
  City,
  CityId,
  Customer,
  EventRecord,
  Lang,
  Message,
  ParsedNote,
  Rider,
  Shipment,
  ShipmentStatus,
} from './types';
import { CITY_DEFS, PINNED } from '../rules/lexicon';
import {
  atISTMinutes,
  addDaysIST,
  istMinutes,
  startOfISTDay,
} from '../lib/time';
import { computeWindow, renderTemplate, joinIds } from '../rules/templates';

export const SEED_VERSION = 'swiftroute-v1';

export interface SeedData {
  cities: City[];
  riders: Rider[];
  customers: Customer[];
  shipments: Shipment[];
  events: EventRecord[];
  messages: Message[];
  meta: { key: string; value: unknown }[];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function random(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Ananya', 'Diya', 'Ishita', 'Kabir', 'Rohan', 'Sneha', 'Priya',
  'Neha', 'Arjun', 'Rahul', 'Pooja', 'Karan', 'Simran', 'Farhan', 'Imran', 'Ayesha', 'Sara',
  'Nisha', 'Vikram', 'Meera', 'Ritu', 'Suresh', 'Mahesh', 'Deepak', 'Sunita', 'Kavita', 'Manoj',
  'Anjali', 'Sanjay', 'Rekha', 'Amit', 'Shruti', 'Nikhil', 'Tanya', 'Varun', 'Isha', 'Dev',
  'Riya', 'Kunal', 'Nandini', 'Gaurav', 'Shreya', 'Raj', 'Neelam', 'Farah', 'Zoya', 'Aditi',
  'Harsh', 'Pallavi', 'Siddharth', 'Trisha', 'Yash', 'Maya', 'Sameer', 'Roshni', 'Ayaan', 'Lakshmi',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Gupta', 'Singh', 'Khan', 'Ali', 'Mehta', 'Shah', 'Jain', 'Agarwal',
  'Yadav', 'Chauhan', 'Rathore', 'Nair', 'Iyer', 'Bose', 'Das', 'Kapoor', 'Malhotra', 'Bansal',
  'Saxena', 'Trivedi', 'Pandey', 'Mishra', 'Reddy', 'Rao', 'Joshi', 'Desai', 'Kulkarni', 'Sheikh',
];

const LANDMARKS = [
  'Shiv Mandir', 'SBI ATM', 'Reliance Fresh', 'Government School', 'Airtel Tower',
  'HDFC Bank', 'Bata showroom', 'Community Park', 'water tank', 'masjid',
  'petrol pump', 'post office', 'Mother Dairy', 'bus stand', 'gurudwara',
];

const SELLERS = ['Kiran Store', 'Meera Boutique', 'Urban Kirana', 'Sana Crafts', 'The Book Room', 'Nova Sports'];

const RIDER_SEED: { name: string; cityId: CityId; areas: string[] }[] = [
  { name: 'Arjun Mehta', cityId: 'DEL', areas: ['Malviya Nagar', 'Saket', 'Lajpat Nagar'] },
  { name: 'Meera Nair', cityId: 'DEL', areas: ['Dwarka', 'Rohini', 'Karol Bagh'] },
  { name: 'Vikram Singh', cityId: 'DEL', areas: ['Saket', 'Malviya Nagar'] },
  { name: 'Sunita Yadav', cityId: 'DEL', areas: ['Lajpat Nagar', 'Karol Bagh', 'Rohini'] },
  { name: 'Farhan Khan', cityId: 'DEL', areas: ['Dwarka', 'Rohini'] },
  { name: 'Ravi Sharma', cityId: 'JPR', areas: ['Malviya Nagar', 'Raja Park'] },
  { name: 'Imran Ali', cityId: 'JPR', areas: ['Vaishali Nagar', 'Mansarovar'] },
  { name: 'Sara Qureshi', cityId: 'JPR', areas: ['C-Scheme', 'Raja Park'] },
  { name: 'Neha Rathore', cityId: 'JPR', areas: ['Mansarovar', 'Vaishali Nagar'] },
  { name: 'Deepak Verma', cityId: 'LKO', areas: ['Gomti Nagar', 'Hazratganj'] },
  { name: 'Priya Mishra', cityId: 'LKO', areas: ['Aliganj', 'Indira Nagar'] },
  { name: 'Rahul Pandey', cityId: 'LKO', areas: ['Hazratganj', 'Gomti Nagar', 'Aliganj'] },
];

const SLOTS: [number, number][] = [
  [9, 11], [11, 13], [13, 15], [15, 17], [17, 19], [19, 21],
];

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function langFor(rng: () => number): Lang {
  const r = rng();
  if (r < 0.45) return 'hinglish';
  if (r < 0.75) return 'hi';
  return 'en';
}

function pinFor(cityId: CityId, rng: () => number): string {
  const base = cityId === 'DEL' ? 1100 : cityId === 'JPR' ? 3020 : 2260;
  return `${base}${pad(Math.floor(rng() * 40) + 1, 2)}`;
}

function slotDate(day: Date, index: number, start: boolean): Date {
  return atISTMinutes(day, SLOTS[index][start ? 0 : 1] * 60);
}

export function buildSeed(now: Date = appNow()): SeedData {
  const rng = mulberry32(0x5eed1234);
  const cities: City[] = (Object.keys(CITY_DEFS) as CityId[]).map((id) => ({ id, name: CITY_DEFS[id].name }));

  const riders: Rider[] = RIDER_SEED.map((r, i) => ({
    id: `R${pad(i + 1, 2)}`,
    name: r.name,
    cityId: r.cityId,
    phone: `+91 90000 1${pad(i + 1, 4)}`,
    areas: r.areas,
  }));

  const nowMin = istMinutes(now);
  const runDay = nowMin >= 21 * 60 ? addDaysIST(startOfISTDay(now), 1) : startOfISTDay(now);

  const customers: Customer[] = [];
  const shipments: Shipment[] = [];
  const cityCounts: Record<CityId, number> = { DEL: 200, JPR: 170, LKO: 130 };
  // Jaipur's IDs start at 0300 so the pinned SR-JPR-0412 exists inside ~170 stops.
  const idOffset: Record<CityId, number> = { DEL: 0, JPR: 300, LKO: 0 };
  let customerIndex = 0;

  const citiesToBuild: CityId[] = ['DEL', 'JPR', 'LKO'];

  for (const cityId of citiesToBuild) {
    const cityRiders = riders.filter((r) => r.cityId === cityId);
    const areas = CITY_DEFS[cityId].areas;
    const count = cityCounts[cityId];

    for (let i = 0; i < count; i++) {
      const area = areas[i % areas.length];
      customerIndex++;
      const lang = langFor(rng);
      const name = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
      const addressMode = rng();
      let address: string;
      let landmark: string | undefined;
      let pin: string | undefined;
      if (addressMode < 0.6) {
        landmark = pick(rng, LANDMARKS);
        address = `House ${Math.floor(rng() * 120) + 1}, Gali ${Math.floor(rng() * 12) + 1}, near ${landmark}`;
        pin = pinFor(cityId, rng);
      } else if (addressMode < 0.85) {
        pin = pinFor(cityId, rng);
        address = `Flat ${Math.floor(rng() * 90) + 1}, ${area}, PIN ${pin}`;
      } else {
        address = `House ${Math.floor(rng() * 120) + 1}, ${area}`;
      }

      const customer: Customer = {
        id: `C${pad(customerIndex, 4)}`,
        name,
        phone: `+91 90000 0${pad(customerIndex, 4)}`,
        lang,
        cityId,
        address,
        landmark,
        pin,
        pastFailedAttempts: rng() < 0.1 ? (rng() < 0.35 ? 2 : 1) : 0,
        isNew: rng() < 0.12,
      };
      customers.push(customer);

      const slotIndex = Math.floor(rng() * SLOTS.length);
      const start = slotDate(runDay, slotIndex, true);
      const end = slotDate(runDay, slotIndex, false);
      const eta = new Date(start.getTime() + (30 + Math.floor(rng() * 60)) * 60_000);

      let rider: Rider;
      if (cityId === 'JPR' && area === 'Malviya Nagar') {
        rider = riders.find((r) => r.id === PINNED.ravi)!;
      } else if (cityId === 'JPR' && area === 'Raja Park' && rng() < 0.35) {
        rider = riders.find((r) => r.id === PINNED.ravi)!;
      } else {
        const eligible = cityRiders.filter((r) => r.areas.includes(area));
        rider = pick(rng, eligible.length ? eligible : cityRiders);
      }

      const isPast = end.getTime() < now.getTime();
      const isCurrent = start.getTime() <= now.getTime() && end.getTime() >= now.getTime();
      let status: ShipmentStatus = 'pending';
      if (runDay.getTime() === startOfISTDay(now).getTime()) {
        if (isPast) {
          const r = rng();
          status = r < 0.85 ? 'delivered' : r < 0.95 ? 'failed' : 'pending';
        } else if (isCurrent) {
          const r = rng();
          status = r < 0.2 ? 'delivered' : r < 0.3 ? 'failed' : r < 0.9 ? 'out_for_delivery' : 'pending';
        }
      }

      const codAmount = rng() < 0.55 ? (Math.floor(rng() * 48) + 2) * 100 + 99 : 0;
      const attemptsToday = status === 'failed' ? (rng() < 0.3 ? 2 : 1) : status === 'delivered' ? 1 : 0;

      shipments.push({
        id: `SR-${cityId}-${pad(i + 1 + idOffset[cityId], 4)}`,
        customerId: customer.id,
        riderId: rider.id,
        cityId,
        area,
        codAmount,
        slotStart: start.toISOString(),
        slotEnd: end.toISOString(),
        eta: eta.toISOString(),
        status,
        attemptsToday,
        sellerName: pick(rng, SELLERS),
      });
    }
  }

  // Pinned tour records.
  const byId = (id: string) => shipments.find((s) => s.id === id);
  const jpr = byId(PINNED.jaipurWismo);
  if (jpr) {
    jpr.riderId = PINNED.ravi;
    jpr.area = 'Malviya Nagar';
    jpr.status = 'pending';
    jpr.codAmount = 2450;
    jpr.attemptsToday = 0;
    const start = slotDate(runDay, 5, true);
    const end = slotDate(runDay, 5, false);
    jpr.slotStart = start.toISOString();
    jpr.slotEnd = end.toISOString();
    jpr.eta = new Date(start.getTime() + 45 * 60_000).toISOString();
    const c = customers.find((x) => x.id === jpr.customerId);
    if (c) c.lang = 'hinglish';
  }
  const del = byId(PINNED.delhiDelivered);
  if (del) {
    del.status = 'delivered';
    del.attemptsToday = 1;
    del.codAmount = 0;
  }
  const lko = byId(PINNED.lucknowFailed);
  if (lko) {
    lko.status = 'failed';
    lko.attemptsToday = 1;
    const c = customers.find((x) => x.id === lko.customerId);
    if (c) c.pastFailedAttempts = Math.max(1, c.pastFailedAttempts);
  }

  // Guarantee Ravi has ~14 pending Malviya Nagar stops for the hero loop.
  const raviMalviya = shipments.filter(
    (s) => s.riderId === PINNED.ravi && s.area === 'Malviya Nagar' && s.cityId === 'JPR',
  );
  raviMalviya.slice(0, 14).forEach((s) => {
    s.status = 'pending';
    s.attemptsToday = 0;
    const start = slotDate(runDay, 5, true);
    const end = slotDate(runDay, 5, false);
    s.slotStart = start.toISOString();
    s.slotEnd = end.toISOString();
    s.eta = new Date(start.getTime() + 45 * 60_000).toISOString();
  });

  // Ensure pinned JPR-0412 is in that set (it is: R06 + Malviya Nagar).
  if (jpr && !raviMalviya.slice(0, 14).some((s) => s.id === jpr.id)) {
    const swap = raviMalviya[0];
    if (swap) {
      swap.riderId = jpr.riderId;
      jpr.riderId = PINNED.ravi;
    }
  }

  const { events, messages } = buildSeedInbox(now, shipments, customers, riders);

  const meta = [
    { key: 'seedVersion', value: SEED_VERSION },
    { key: 'tourDismissed', value: false },
    { key: 'simulatedOutage', value: false },
    { key: 'seededAt', value: now.toISOString() },
    { key: 'runDay', value: runDay.toISOString() },
  ];

  return { cities, riders, customers, shipments, events, messages, meta };
}

function buildSeedInbox(
  now: Date,
  shipments: Shipment[],
  customers: Customer[],
  riders: Rider[],
): { events: EventRecord[]; messages: Message[] } {
  const messages: Message[] = [];
  const events: EventRecord[] = [];

  const findShipment = (id: string) => shipments.find((s) => s.id === id);
  const customerOf = (id: string) => {
    const s = findShipment(id);
    return s ? customers.find((c) => c.id === s.customerId) : undefined;
  };

  const pushInbox = (
    shipmentId: string,
    text: string,
    intent: string,
    lang: Lang,
    needsHuman: boolean,
    reason: string | undefined,
    minutesAgo: number,
  ) => {
    const shipment = findShipment(shipmentId);
    const customer = customerOf(shipmentId);
    if (!shipment || !customer) return;
    const createdAt = new Date(now.getTime() - minutesAgo * 60_000).toISOString();
    const inbound: Message = {
      id: `M-IN-${messages.length + 1}`,
      direction: 'in',
      customerId: customer.id,
      shipmentIds: [shipment.id],
      text,
      lang,
      intent,
      needsHuman,
      reason,
      status: 'sent',
      source: 'rules',
      createdAt,
      dedupeKey: `seed-in-${messages.length + 1}`,
    };
    messages.push(inbound);

    const window = computeWindow(shipment, 60, now, lang, 'wismo');
    const key = needsHuman ? 'needs_human' : intent === 'reschedule' ? 'reschedule' : 'wismo_out_for_delivery';
    const facts = { name: customer.name.split(' ')[0], id: shipment.id, window: window.label };
    const reply: Message = {
      id: `M-OUT-${messages.length + 1}`,
      direction: 'out',
      customerId: customer.id,
      shipmentIds: [shipment.id],
      text: renderTemplate(key, lang, facts),
      gloss: lang === 'en' ? undefined : renderTemplate(key, 'en', facts),
      lang,
      intent,
      needsHuman,
      reason,
      status: 'draft',
      source: 'rules',
      replyToId: inbound.id,
      createdAt,
      why: [`Intent: ${intent}`, `Shipment: ${shipment.id}`, `Window: ${window.label}`],
    };
    messages.push(reply);
  };

  pushInbox(
    PINNED.jaipurWismo,
    'SR-JPR-0412 kab aayega? 3 baar call kiya',
    'where_is_my_order',
    'hinglish',
    false,
    undefined,
    8,
  );
  const delDelivered = findShipment(PINNED.delhiDelivered);
  if (delDelivered) {
    pushInbox(delDelivered.id, 'Can I get this delivered tomorrow instead?', 'reschedule', 'en', false, undefined, 14);
  }
  pushInbox(PINNED.lucknowFailed, 'I want a refund, the parcel is damaged', 'refund', 'en', true, 'Refund + damage always go to a human', 21);
  const hiShipment = shipments.find((s) => {
    const c = customers.find((x) => x.id === s.customerId);
    return c?.lang === 'hi' && s.status !== 'delivered';
  });
  if (hiShipment) {
    pushInbox(hiShipment.id, 'मेरा पार्सल कब आएगा?', 'where_is_my_order', 'hi', false, undefined, 33);
  }
  const codShipment = shipments.find((s) => s.codAmount > 0 && s.status !== 'delivered');
  if (codShipment) {
    pushInbox(codShipment.id, 'COD mein zyada paise lag gaye, extra charge kyun?', 'cod_dispute', 'hinglish', true, 'COD dispute always goes to a human', 47);
  }

  // One live exception so the Desk is not empty before the tour starts.
  const sara = riders.find((r) => r.name.startsWith('Sara'));
  if (sara) {
    const affected = shipments
      .filter((s) => s.riderId === sara.id && s.area === 'Raja Park' && s.status === 'pending')
      .slice(0, 5);
    if (affected.length) {
      const eventId = 'E-SEED-1';
      const parsed: ParsedNote = {
        type: 'customer_unreachable',
        delayMin: 60,
        area: 'Raja Park',
        areaCityId: 'JPR',
        mentionedArea: 'Raja Park',
        areaUnknown: false,
        shipmentIds: [],
        reason: 'Customer unreachable',
        lang: 'en',
        defaultsUsed: [],
        needsHuman: false,
        confidence: 0.9,
      };
      events.push({
        id: eventId,
        riderId: sara.id,
        rawText: 'Raja Park mein do customer phone nahi utha rahe, switch off',
        parsed,
        source: 'rules',
        createdAt: new Date(now.getTime() - 26 * 60_000).toISOString(),
        affectedShipmentIds: affected.map((s) => s.id),
        dedupeKey: `${sara.id}|customer_unreachable|Raja Park|seed`,
      });
      for (const shipment of affected) {
        const customer = customers.find((c) => c.id === shipment.customerId);
        if (!customer) continue;
        const window = computeWindow(shipment, 60, now, customer.lang, 'delay');
        const facts = { name: customer.name.split(' ')[0], id: shipment.id, window: window.label };
        const text = renderTemplate('customer_unreachable', customer.lang, facts);
        messages.push({
          id: `M-SEED-${messages.length + 1}`,
          direction: 'out',
          customerId: customer.id,
          shipmentIds: [shipment.id],
          text,
          gloss: customer.lang === 'en' ? undefined : renderTemplate('customer_unreachable', 'en', facts),
          lang: customer.lang,
          intent: 'customer_unreachable',
          needsHuman: false,
          status: 'draft',
          source: 'rules',
          eventId,
          createdAt: new Date(now.getTime() - 26 * 60_000).toISOString(),
          dedupeKey: `${eventId}:${customer.id}`,
          why: [
            `Event: customer unreachable`,
            `Area: Raja Park (Jaipur)`,
            `Shipments: ${joinIds([shipment.id])}`,
            `Window: ${window.label}`,
          ],
        });
      }
    }
  }

  return { events, messages };
}
