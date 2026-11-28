import { z } from 'zod';
import type { Customer, Lang, ParsedCustomer, ParsedNote, Rider, Shipment, TemplateSet } from '../data/types';
import type { AiLayer } from '../engine/types';

const LANG = z.enum(['hi', 'hinglish', 'en']);
const RIDER_TYPES = z.enum([
  'delay',
  'vehicle_issue',
  'road_blocked',
  'customer_unreachable',
  'address_not_found',
  'delivered',
  'other',
]);
const CUSTOMER_INTENTS = z.enum([
  'where_is_my_order',
  'reschedule',
  'change_address',
  'confirm',
  'cancel',
  'refund',
  'damaged',
  'cod_dispute',
  'complaint_rider',
  'other',
]);

const noteSchema = z.object({
  type: RIDER_TYPES,
  delayMin: z.number().optional(),
  area: z.string().nullable().optional(),
  shipmentIds: z.array(z.string()).optional(),
  reason: z.string().optional(),
  lang: LANG.optional(),
  needsHuman: z.boolean().optional(),
  confidence: z.number().min(0).max(1).optional(),
});

const customerSchema = z.object({
  intent: CUSTOMER_INTENTS,
  lang: LANG.optional(),
  shipmentIds: z.array(z.string()).optional(),
  phone: z.string().nullable().optional(),
  needsHuman: z.boolean().optional(),
  reasons: z.array(z.string()).optional(),
  sentiment: z.enum(['neutral', 'angry']).optional(),
  confidence: z.number().min(0).max(1).optional(),
  intents: z.array(CUSTOMER_INTENTS).optional(),
});

const templateSchema = z.object({
  en: z.string().min(1),
  hi: z.string().min(1),
  hinglish: z.string().min(1),
});

const replySchema = z.object({
  text: z.string().min(1),
  gloss_en: z.string().optional(),
});

const transcriptSchema = z.object({
  text: z.string(),
  language: z.string().optional(),
});

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

async function callAi<T>(
  task: string,
  payload: Record<string, unknown>,
  schema: z.ZodType<T>,
  timeoutMs = 6000,
): Promise<T> {
  if (typeof fetch === 'undefined') throw new AiUnavailableError('fetch unavailable');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task, ...payload }),
      signal: controller.signal,
    });
    if (response.status === 503) {
      throw new AiUnavailableError('AI key not configured');
    }
    if (!response.ok) {
      const errJson = (await response.json().catch(() => null)) as { error?: string } | null;
      let msg = errJson?.error || `AI returned ${response.status}`;
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error?.message) msg = parsed.error.message;
      } catch {
        // use msg as is
      }
      throw new AiUnavailableError(msg);
    }
    const json = (await response.json()) as { ok?: boolean; data?: unknown; error?: string };
    if (!json.ok || !json.data) throw new AiUnavailableError(json.error || 'AI returned no data');
    const parsed = schema.safeParse(json.data);
    if (!parsed.success) throw new AiUnavailableError('AI returned an invalid shape');
    return parsed.data;
  } catch (error) {
    if (error instanceof AiUnavailableError) throw error;
    throw new AiUnavailableError(error instanceof Error ? error.message : 'AI call failed');
  } finally {
    clearTimeout(timer);
  }
}

export const aiLayer: AiLayer = {
  async parseNote(text, ctx: { rider: Rider; pendingShipments: Shipment[] }): Promise<ParsedNote> {
    const data = await callAi('parse_note', {
      text,
      context: {
        rider: { id: ctx.rider.id, name: ctx.rider.name, cityId: ctx.rider.cityId, areas: ctx.rider.areas },
        pendingShipmentIds: ctx.pendingShipments.map((s) => s.id).slice(0, 80),
      },
    }, noteSchema);
    const type = data.type;
    return {
      type,
      delayMin: type === 'delivered' || type === 'other' ? 0 : (data.delayMin ?? 60),
      area: data.area ?? null,
      areaCityId: null,
      mentionedArea: data.area ?? null,
      areaUnknown: false,
      shipmentIds: data.shipmentIds ?? [],
      reason: data.reason || 'AI parsed note',
      lang: data.lang || 'hinglish',
      defaultsUsed: ['Understood by AI'],
      needsHuman: Boolean(data.needsHuman),
      confidence: data.confidence ?? 0.8,
    };
  },

  async parseCustomer(
    text,
    ctx: { customer: Customer; shipments: Shipment[]; confirmationPending: boolean },
  ): Promise<ParsedCustomer> {
    const data = await callAi('parse_customer', {
      text,
      context: {
        customer: { id: ctx.customer.id, name: ctx.customer.name, lang: ctx.customer.lang },
        shipments: ctx.shipments.map((s) => ({ id: s.id, status: s.status, area: s.area })).slice(0, 20),
        confirmationPending: ctx.confirmationPending,
      },
    }, customerSchema);
    const intents = data.intents?.length ? data.intents : [data.intent];
    return {
      intent: data.intent,
      lang: data.lang || ctx.customer.lang,
      shipmentIds: data.shipmentIds ?? [],
      phone: data.phone ?? null,
      needsHuman: Boolean(data.needsHuman),
      reasons: data.reasons ?? [],
      sentiment: data.sentiment || 'neutral',
      confidence: data.confidence ?? 0.8,
      intents,
    };
  },

  async draftTemplates(input): Promise<TemplateSet> {
    return callAi('draft_templates', {
      context: {
        eventType: input.eventType,
        reasonSummary: input.reasonSummary,
        tone: input.tone || 'warm, short, factual',
      },
    }, templateSchema);
  },

  async draftReply(input): Promise<{ text: string; gloss_en?: string }> {
    return callAi('draft_reply', {
      context: { facts: input.facts, intent: input.intent },
    }, replySchema);
  },

  async transcribe(audio): Promise<{ text: string; language?: string }> {
    return callAi(
      'transcribe',
      { audio: audio.base64, mime: audio.mime },
      transcriptSchema,
      12_000,
    );
  },
};

export const ALLOWED_AUDIO = [
  'audio/ogg',
  'audio/opus',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/webm',
];

export function audioMimeFor(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith('.opus') || name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.webm')) return 'audio/webm';
  return file.type;
}

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the audio file'));
    reader.readAsDataURL(file);
  });
}

export async function transcribeFile(file: File): Promise<{ text: string; language?: string }> {
  if (file.size > 1_000_000) throw new Error('Audio must be under 1 MB.');
  const mime = audioMimeFor(file);
  if (!ALLOWED_AUDIO.includes(mime)) {
    throw new Error('Unsupported audio type. Use .ogg, .opus, .m4a, .mp3, .wav or .webm.');
  }
  const base64 = await fileToBase64(file);
  return callAi('transcribe', { audio: base64, mime }, transcriptSchema, 12_000);
}
