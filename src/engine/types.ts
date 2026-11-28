import type {
  Customer,
  EventRecord,
  Message,
  ParsedCustomer,
  ParsedNote,
  Rider,
  Shipment,
  TemplateSet,
} from '../data/types';

export interface Repo {
  getRider(id: string): Promise<Rider | undefined>;
  listRiders(): Promise<Rider[]>;
  listPendingShipmentsForRider(riderId: string): Promise<Shipment[]>;
  listShipmentsByIds(ids: string[]): Promise<Shipment[]>;
  getShipment(id: string): Promise<Shipment | undefined>;
  updateShipment(shipment: Shipment): Promise<void>;
  getCustomer(id: string): Promise<Customer | undefined>;
  findCustomerByPhone(phone: string): Promise<Customer | undefined>;
  listShipmentsForCustomer(customerId: string): Promise<Shipment[]>;
  listAllShipments(): Promise<Shipment[]>;
  getEvent(id: string): Promise<EventRecord | undefined>;
  listEvents(): Promise<EventRecord[]>;
  findRecentEvent(
    riderId: string,
    type: string,
    area: string | null,
    withinMs: number,
    now: Date,
  ): Promise<EventRecord | undefined>;
  saveEvent(event: EventRecord): Promise<void>;
  updateEvent(event: EventRecord): Promise<void>;
  getMessageByDedupeKey(key: string): Promise<Message | undefined>;
  listMessages(): Promise<Message[]>;
  saveMessages(messages: Message[]): Promise<void>;
  updateMessage(id: string, patch: Partial<Message>): Promise<void>;
  getMeta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
}

export interface DraftTemplateInput {
  eventType: string;
  reasonSummary: string;
  tone?: string;
}

export interface DraftReplyInput {
  facts: {
    customerName: string;
    shipmentIds: string[];
    status: string;
    windowStartMin?: number;
    windowEndMin?: number;
    lang: string;
    windowLabel?: string;
  };
  intent: string;
}

export interface AiLayer {
  parseNote(text: string, ctx: { rider: Rider; pendingShipments: Shipment[] }): Promise<ParsedNote>;
  parseCustomer(
    text: string,
    ctx: { customer: Customer; shipments: Shipment[]; confirmationPending: boolean },
  ): Promise<ParsedCustomer>;
  draftTemplates(input: DraftTemplateInput): Promise<TemplateSet>;
  draftReply(input: DraftReplyInput): Promise<{ text: string; gloss_en?: string }>;
  transcribe?(audio: { base64: string; mime: string }): Promise<{ text: string; language?: string }>;
}

export interface EngineDeps {
  repo: Repo;
  ai?: AiLayer;
  now: () => Date;
  isOffline: () => boolean;
}
