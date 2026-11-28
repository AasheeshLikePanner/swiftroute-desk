export type CityId = 'DEL' | 'JPR' | 'LKO';
export type Lang = 'hi' | 'hinglish' | 'en';

export type RiderNoteType =
  | 'delay'
  | 'vehicle_issue'
  | 'road_blocked'
  | 'customer_unreachable'
  | 'address_not_found'
  | 'delivered'
  | 'other';

export type CustomerIntent =
  | 'where_is_my_order'
  | 'reschedule'
  | 'change_address'
  | 'confirm'
  | 'cancel'
  | 'refund'
  | 'damaged'
  | 'cod_dispute'
  | 'complaint_rider'
  | 'other';

export type Source = 'ai' | 'rules' | 'human';
export type MessageStatus = 'draft' | 'approved' | 'queued' | 'sent' | 'skipped' | 'failed';
export type ShipmentStatus = 'pending' | 'out_for_delivery' | 'delivered' | 'failed' | 'rescheduled';

export interface City {
  id: CityId;
  name: string;
}

export interface Rider {
  id: string;
  name: string;
  cityId: CityId;
  phone: string;
  areas: string[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  lang: Lang;
  cityId: CityId;
  address: string;
  landmark?: string;
  pin?: string;
  pastFailedAttempts: number;
  isNew: boolean;
}

export interface Shipment {
  id: string;
  customerId: string;
  riderId: string;
  cityId: CityId;
  area: string;
  codAmount: number;
  slotStart: string;
  slotEnd: string;
  eta: string;
  status: ShipmentStatus;
  attemptsToday: number;
  sellerName: string;
}

export interface ParsedNote {
  type: RiderNoteType;
  delayMin: number;
  area: string | null;
  areaCityId: CityId | null;
  mentionedArea: string | null;
  areaUnknown: boolean;
  shipmentIds: string[];
  reason: string;
  lang: Lang;
  defaultsUsed: string[];
  needsHuman: boolean;
  confidence: number;
  /** Present when the note carries a transcript source, e.g. cached transcript. */
  transcriptSource?: string;
}

export interface ParsedCustomer {
  intent: CustomerIntent;
  lang: Lang;
  shipmentIds: string[];
  phone: string | null;
  needsHuman: boolean;
  reasons: string[];
  sentiment: 'neutral' | 'angry';
  confidence: number;
  /** All intents found, highest risk first. */
  intents: CustomerIntent[];
}

export interface EventRecord {
  id: string;
  riderId: string;
  rawText: string;
  parsed: ParsedNote;
  source: Source;
  createdAt: string;
  affectedShipmentIds: string[];
  transcriptSource?: string;
  dedupeKey: string;
  kind?: 'rider_note' | 'confirmation';
}

export interface Message {
  id: string;
  direction: 'in' | 'out';
  customerId: string | null;
  shipmentIds: string[];
  text: string;
  gloss?: string;
  lang: Lang;
  intent: string;
  needsHuman: boolean;
  reason?: string;
  sentiment?: 'neutral' | 'angry';
  status: MessageStatus;
  source: Source;
  eventId?: string;
  replyToId?: string;
  createdAt: string;
  sentAt?: string;
  dedupeKey?: string;
  /** Guard / why-panel evidence. */
  why?: string[];
  guardResult?: string;
  edited?: boolean;
  offline?: boolean;
}

export interface Meta {
  key: string;
  value: unknown;
}

export interface TemplateSet {
  en: string;
  hi: string;
  hinglish: string;
}

export interface Window {
  start: Date;
  end: Date;
  label: string;
  tomorrow: boolean;
  startMin: number;
  endMin: number;
}

export interface GuardResult {
  ok: boolean;
  reasons: string[];
}

export interface RiskResult {
  score: number;
  band: 'high' | 'medium' | 'low';
  reasons: string[];
}
