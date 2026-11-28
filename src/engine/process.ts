import type {
  Customer,
  EventRecord,
  Lang,
  Message,
  ParsedCustomer,
  ParsedNote,
  Rider,
  Shipment,
  Source,
  TemplateSet,
} from '../data/types';
import type { AiLayer, EngineDeps } from './types';
import { clampDelay, parseCustomerMessage, parseRiderNote, extractShipmentIds } from '../rules/parse';
import { guardReply, guardTemplateSet } from '../rules/guard';
import {
  TEMPLATES,
  computeWindow,
  fillTemplate,
  joinIds,
  templateKeyForCustomer,
  type TemplateKey,
} from '../rules/templates';
import { CITY_DEFS, INTENT_PRIORITY, RISKY_INTENTS } from '../rules/lexicon';
import { istDateKey } from '../lib/time';

let counter = 0;
function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

function firstWord(name: string): string {
  return name.split(' ')[0] || name;
}

function union<T>(a: T[], b: T[]): T[] {
  return [...new Set([...a, ...b])];
}

function isRiderType(value: unknown): value is ParsedNote['type'] {
  return (
    typeof value === 'string' &&
    ['delay', 'vehicle_issue', 'road_blocked', 'customer_unreachable', 'address_not_found', 'delivered', 'other'].includes(
      value,
    )
  );
}

function mergeParsedNote(
  ai: ParsedNote,
  rules: ParsedNote,
  rider: Rider,
  pending: Shipment[],
): ParsedNote {
  const type = isRiderType(ai.type) && ai.type !== 'other' ? ai.type : rules.type;
  const cityAreas = CITY_DEFS[rider.cityId].areas;
  const aiArea = ai.area && cityAreas.includes(ai.area) ? ai.area : null;
  const area = aiArea || rules.area;
  const areaUnknown = !area && (ai.areaUnknown || rules.areaUnknown);
  const validIds = new Set(pending.map((s) => s.id));
  const ids = ai.shipmentIds.filter((id) => validIds.has(id));
  const delay = clampDelay(ai.delayMin || rules.delayMin);
  return {
    type,
    delayMin: type === 'delivered' || type === 'other' ? 0 : delay.minutes,
    area,
    areaCityId: area ? rider.cityId : null,
    mentionedArea: ai.mentionedArea || rules.mentionedArea,
    areaUnknown,
    shipmentIds: ids.length ? ids : rules.shipmentIds,
    reason: ai.reason || rules.reason,
    lang: ai.lang || rules.lang,
    defaultsUsed: union(rules.defaultsUsed, ai.defaultsUsed || []),
    needsHuman: Boolean(ai.needsHuman || rules.needsHuman || delay.clamped),
    confidence: Math.max(ai.confidence || 0, rules.confidence || 0),
  };
}

export interface RiderNoteInput {
  riderId: string;
  rawText: string;
  transcriptSource?: string;
  forceRules?: boolean;
  areaOverride?: string;
  dedupeWindowMs?: number;
  now?: Date;
}

export interface RiderNoteResult {
  event: EventRecord | null;
  drafts: Message[];
  affectedShipments: Shipment[];
  usedAi: boolean;
  guardReasons: string[];
  merged: boolean;
  ignored: boolean;
  message?: string;
}

interface BuildMessagesOptions {
  templateKey: TemplateKey;
  windowMode: 'delay' | 'confirmation' | 'delivery';
  forceRules?: boolean;
  riderName?: string;
}

async function buildEventMessages(
  deps: EngineDeps,
  event: EventRecord,
  shipments: Shipment[],
  now: Date,
  opts: BuildMessagesOptions,
): Promise<{ drafts: Message[]; usedAi: boolean; guardReasons: string[] }> {
  if (!shipments.length) return { drafts: [], usedAi: false, guardReasons: [] };

  const byCustomer = new Map<string, Shipment[]>();
  for (const shipment of shipments) {
    const list = byCustomer.get(shipment.customerId) || [];
    list.push(shipment);
    byCustomer.set(shipment.customerId, list);
  }

  const offline = deps.isOffline();
  const cacheKey = `templateCache:${event.id}`;
  let templateSet: TemplateSet | null = null;
  let templateSource: Source = 'rules';
  let usedAi = false;
  const guardReasons: string[] = [];

  const cached = await deps.repo.getMeta<{ set: TemplateSet; source: Source }>(cacheKey);
  if (cached?.set) {
    templateSet = cached.set;
    templateSource = cached.source;
    usedAi = cached.source === 'ai';
  } else if (!offline && deps.ai && !opts.forceRules) {
    try {
      const aiSet = await deps.ai.draftTemplates({
        eventType: opts.templateKey,
        reasonSummary: opts.templateKey.replace(/_/g, " "), // event type only: never free text from a note
        tone: 'warm, short, factual',
      });
      const guarded = guardTemplateSet(aiSet, {
        requireWindow: !['needs_human', 'other'].includes(opts.templateKey),
      });
      if (guarded.ok) {
        templateSet = aiSet;
        templateSource = 'ai';
        usedAi = true;
        await deps.repo.setMeta(cacheKey, { set: aiSet, source: 'ai' });
      } else {
        guardReasons.push(`AI draft rejected: ${guarded.reasons.join('; ')}. Used template.`);
      }
    } catch {
      guardReasons.push('AI unavailable, used rules');
    }
  }

  if (!templateSet) {
    templateSet = TEMPLATES[opts.templateKey] || TEMPLATES.other;
    templateSource = 'rules';
    await deps.repo.setMeta(cacheKey, { set: templateSet, source: 'rules' });
  }

  const priorMessages = await deps.repo.listMessages();
  const drafts: Message[] = [];

  for (const [customerId, customerShipments] of byCustomer) {
    const customer = await deps.repo.getCustomer(customerId);
    if (!customer) continue;
    if (customerShipments.every((s) => s.status === 'delivered')) continue;

    const dedupeKey = `${event.id}:${customerId}`;
    const already = await deps.repo.getMessageByDedupeKey(dedupeKey);
    if (already) continue;

    const primary = customerShipments[0];
    const window = computeWindow(primary, event.parsed.delayMin || 60, now, customer.lang, opts.windowMode);
    const facts = {
      name: firstWord(customer.name),
      id: joinIds(customerShipments.map((s) => s.id)),
      window: window.label,
    };
    let text = fillTemplate(templateSet[customer.lang], facts);
    let gloss = customer.lang === 'en' ? undefined : fillTemplate(templateSet.en, facts);

    // M2: a second delay for the same customer is an update, not a repeat.
    if (['delay', 'vehicle_issue', 'road_blocked'].includes(opts.templateKey)) {
      const recent = priorMessages.find(
        (m) =>
          m.direction === 'out' &&
          m.customerId === customerId &&
          ['delay', 'vehicle_issue', 'road_blocked'].includes(m.intent) &&
          ['sent', 'queued', 'approved'].includes(m.status) &&
          now.getTime() - new Date(m.createdAt).getTime() < 6 * 60 * 60_000,
      );
      if (recent) {
        text = `Update: ${text}`;
        if (gloss) gloss = `Update: ${gloss}`;
      }
    }

    const why = [
      `Event: ${opts.templateKey.replace(/_/g, ' ')}`,
      opts.riderName ? `Rider: ${opts.riderName}` : `Event: pre-delivery confirmation`,
      `Area: ${event.parsed.area || 'all pending stops'}`,
      `Shipments: ${joinIds(customerShipments.map((s) => s.id))}`,
      `Window: ${window.label}`,
      `Written by: ${templateSource === 'ai' ? 'AI' : 'built-in template'}${offline ? ' (offline)' : ''}`,
      ...event.parsed.defaultsUsed,
    ];
    if (guardReasons.length) why.push(...guardReasons);

    drafts.push({
      id: newId('M'),
      direction: 'out',
      customerId,
      shipmentIds: customerShipments.map((s) => s.id),
      text,
      gloss,
      lang: customer.lang,
      intent: opts.templateKey,
      needsHuman: event.parsed.needsHuman,
      reason: event.parsed.reason,
      status: 'draft',
      source: templateSource,
      eventId: event.id,
      createdAt: now.toISOString(),
      dedupeKey,
      why,
      guardResult: guardReasons.length ? guardReasons.join(' ') : `Guard: accepted (${templateSource})`,
      offline,
    });
  }

  return { drafts, usedAi, guardReasons };
}

export async function processRiderNote(
  deps: EngineDeps,
  input: RiderNoteInput,
): Promise<RiderNoteResult> {
  const now = input.now || deps.now();
  const rider = await deps.repo.getRider(input.riderId);
  if (!rider) throw new Error(`Unknown rider ${input.riderId}`);

  const pending = await deps.repo.listPendingShipmentsForRider(rider.id);
  const rulesParsed = parseRiderNote(input.rawText, {
    rider,
    riderShipmentIds: pending.map((s) => s.id),
  });

  let parsed = rulesParsed;
  let eventSource: Source = 'rules';
  let usedAi = false;
  let guardReasons: string[] = [];

  if (!deps.isOffline() && deps.ai && !input.forceRules) {
    try {
      const aiParsed = await deps.ai.parseNote(input.rawText, { rider, pendingShipments: pending });
      parsed = mergeParsedNote(aiParsed, rulesParsed, rider, pending);
      eventSource = 'ai';
      usedAi = true;
    } catch {
      parsed = rulesParsed;
      eventSource = 'rules';
    }
  }

  if (input.areaOverride) {
    const valid = CITY_DEFS[rider.cityId].areas.includes(input.areaOverride);
    if (valid) {
      parsed = {
        ...parsed,
        area: input.areaOverride,
        areaCityId: rider.cityId,
        mentionedArea: input.areaOverride,
        areaUnknown: false,
        needsHuman: false,
      };
    }
  }

  if (parsed.type === 'other' && parsed.shipmentIds.length === 0) {
    return {
      event: null,
      drafts: [],
      affectedShipments: [],
      usedAi,
      guardReasons: [],
      merged: false,
      ignored: true,
      message: 'Couldn’t understand that note. Tap a chip or type an area and a delay.',
    };
  }

  const clamped = clampDelay(parsed.delayMin);
  if (parsed.type !== 'delivered' && parsed.type !== 'other') {
    parsed.delayMin = clamped.minutes;
    if (clamped.clamped) parsed.needsHuman = true;
  }

  let affected: Shipment[] = [];
  if (parsed.type === 'delivered') {
    const byIds = await deps.repo.listShipmentsByIds(parsed.shipmentIds);
    affected = byIds.filter((s) => s.riderId === rider.id && s.status !== 'delivered');
    if (!affected.length) {
      parsed.needsHuman = true;
      parsed.defaultsUsed.push('delivered note needs a shipment ID');
    }
  } else if (parsed.areaUnknown) {
    affected = [];
    parsed.needsHuman = true;
    parsed.defaultsUsed.push('area is outside this rider’s city — pick an area');
  } else {
    let pool = pending;
    if (parsed.shipmentIds.length) {
      const ids = new Set(parsed.shipmentIds);
      const byIds = pool.filter((s) => ids.has(s.id));
      affected = byIds.length ? byIds : pool;
      if (!byIds.length) parsed.defaultsUsed.push('shipment ID not in this rider’s pending stops');
    } else if (parsed.area) {
      affected = pool.filter((s) => s.area === parsed.area);
    } else {
      affected = pool;
    }
  }

  if (!affected.length && parsed.type !== 'other' && !parsed.areaUnknown && parsed.type !== 'delivered') {
    parsed.needsHuman = true;
    parsed.defaultsUsed.push('no pending stops matched');
  }

  const dedupeWindow = input.dedupeWindowMs ?? 10 * 60_000;
  let event: EventRecord;
  let merged = false;
  const existing =
    parsed.type === 'delivered'
      ? undefined
      : await deps.repo.findRecentEvent(rider.id, parsed.type, parsed.area, dedupeWindow, now);

  if (existing) {
    event = {
      ...existing,
      affectedShipmentIds: union(existing.affectedShipmentIds, affected.map((s) => s.id)),
      rawText: `${existing.rawText}\n${input.rawText}`.slice(0, 1000),
      parsed: {
        ...parsed,
        area: existing.parsed.area,
        areaCityId: existing.parsed.areaCityId,
        mentionedArea: existing.parsed.mentionedArea,
      },
      transcriptSource: existing.transcriptSource || input.transcriptSource,
    };
    await deps.repo.updateEvent(event);
    merged = true;
  } else {
    event = {
      id: newId('E'),
      riderId: rider.id,
      rawText: input.rawText.slice(0, 1000),
      parsed,
      source: eventSource,
      createdAt: now.toISOString(),
      affectedShipmentIds: affected.map((s) => s.id),
      transcriptSource: input.transcriptSource,
      dedupeKey: `${rider.id}|${parsed.type}|${parsed.area || 'all'}`,
      kind: 'rider_note',
    };
    await deps.repo.saveEvent(event);
  }

  // Shipment side effects.
  for (const shipment of affected) {
    const updated = { ...shipment };
    if (parsed.type === 'delivered') {
      updated.status = 'delivered';
      updated.attemptsToday += 1;
      updated.eta = now.toISOString();
    } else if (parsed.type === 'customer_unreachable' || parsed.type === 'address_not_found') {
      updated.attemptsToday += 1;
      if (updated.status === 'pending') updated.status = 'out_for_delivery';
    } else if (parsed.type === 'delay' || parsed.type === 'vehicle_issue' || parsed.type === 'road_blocked') {
      const customer = await deps.repo.getCustomer(shipment.customerId);
      const window = computeWindow(shipment, parsed.delayMin, now, customer?.lang || 'en', 'delay');
      updated.eta = window.end.toISOString();
      if (updated.status === 'pending') updated.status = 'out_for_delivery';
    }
    await deps.repo.updateShipment(updated);
  }

  const built = await buildEventMessages(deps, event, affected, now, {
    templateKey: parsed.type === 'other' ? 'other' : parsed.type,
    windowMode: parsed.type === 'delivered' ? 'delivery' : 'delay',
    forceRules: input.forceRules,
    riderName: rider.name,
  });

  if (built.drafts.length) await deps.repo.saveMessages(built.drafts);
  usedAi = usedAi || built.usedAi;
  guardReasons = built.guardReasons;

  return {
    event,
    drafts: built.drafts,
    affectedShipments: affected,
    usedAi,
    guardReasons,
    merged,
    ignored: false,
  };
}

export interface CustomerMessageInput {
  text: string;
  customerId?: string;
  phone?: string;
  now?: Date;
  forceRules?: boolean;
}

export interface CustomerMessageResult {
  inbound: Message | null;
  reply: Message | null;
  parsed: ParsedCustomer | null;
  ignored: boolean;
  message?: string;
}

function chooseIntent(a: ParsedCustomer['intent'], b: ParsedCustomer['intent']): ParsedCustomer['intent'] {
  const ai = INTENT_PRIORITY.indexOf(a);
  const bi = INTENT_PRIORITY.indexOf(b);
  return ai <= bi ? a : b;
}

export async function processCustomerMessage(
  deps: EngineDeps,
  input: CustomerMessageInput,
): Promise<CustomerMessageResult> {
  const now = input.now || deps.now();
  const text = input.text.trim().slice(0, 1000);
  if (!text) {
    return { inbound: null, reply: null, parsed: null, ignored: true, message: 'Type a message first.' };
  }

  let customer: Customer | undefined;
  if (input.customerId) customer = await deps.repo.getCustomer(input.customerId);
  if (!customer && input.phone) customer = await deps.repo.findCustomerByPhone(input.phone);

  let allShipments: Shipment[] = [];
  if (!customer) {
    const ids = extractShipmentIds(text);
    if (ids.length) {
      const found = await deps.repo.listShipmentsByIds(ids);
      if (found[0]) customer = await deps.repo.getCustomer(found[0].customerId);
    }
  }
  if (customer) allShipments = await deps.repo.listShipmentsForCustomer(customer.id);

  let rulesParsed = parseCustomerMessage(text, {
    customer: customer || null,
    shipments: allShipments,
    confirmationPending: false,
  });

  // E10: a phone number in the message is enough to find the customer.
  if (!customer && rulesParsed.phone) {
    const byPhone = await deps.repo.findCustomerByPhone(rulesParsed.phone);
    if (byPhone) {
      customer = byPhone;
      allShipments = await deps.repo.listShipmentsForCustomer(customer.id);
      rulesParsed = parseCustomerMessage(text, {
        customer,
        shipments: allShipments,
        confirmationPending: false,
      });
    }
  }

  if (!customer) {
    const inbound: Message = {
      id: newId('M-IN'),
      direction: 'in',
      customerId: null,
      shipmentIds: rulesParsed.shipmentIds,
      text,
      lang: rulesParsed.lang,
      intent: rulesParsed.intent,
      needsHuman: true,
      sentiment: rulesParsed.sentiment,
      reason: 'No matching customer, phone or shipment ID',
      status: 'sent',
      source: 'rules',
      createdAt: now.toISOString(),
      dedupeKey: `in:${now.getTime()}:${text.slice(0, 24)}`,
      why: ['No customer matched the message', ...rulesParsed.reasons],
    };
    await deps.repo.saveMessages([inbound]);
    return {
      inbound,
      reply: null,
      parsed: rulesParsed,
      ignored: false,
      message: 'No customer matched. Include a shipment ID (like SR-JPR-0412) or the customer\'s phone number.',
    };
  }

  const priorMessages = await deps.repo.listMessages();
  const confirmationPending = priorMessages.some(
    (m) =>
      m.direction === 'out' &&
      m.customerId === customer!.id &&
      m.intent === 'confirmation' &&
      ['sent', 'queued', 'approved'].includes(m.status) &&
      now.getTime() - new Date(m.createdAt).getTime() < 24 * 60 * 60_000,
  );

  const rulesWithContext = parseCustomerMessage(text, {
    customer,
    shipments: allShipments,
    confirmationPending,
  });
  let parsed = rulesWithContext;

  if (!deps.isOffline() && deps.ai && !input.forceRules) {
    try {
      const aiParsed = await deps.ai.parseCustomer(text, {
        customer,
        shipments: allShipments,
        confirmationPending,
      });
      parsed = {
        intent: chooseIntent(aiParsed.intent, rulesWithContext.intent),
        lang: rulesWithContext.lang,
        shipmentIds: union(aiParsed.shipmentIds || [], rulesWithContext.shipmentIds),
        phone: rulesWithContext.phone,
        needsHuman: Boolean(aiParsed.needsHuman || rulesWithContext.needsHuman),
        reasons: union(rulesWithContext.reasons, aiParsed.reasons || []),
        sentiment: rulesWithContext.sentiment === 'angry' || aiParsed.sentiment === 'angry' ? 'angry' : 'neutral',
        confidence: Math.max(aiParsed.confidence || 0, rulesWithContext.confidence || 0),
        intents: union(rulesWithContext.intents, aiParsed.intents || []),
      };
    } catch {
      parsed = rulesWithContext;
    }
  }

  // Ownership / privacy checks.
  const ownIds = new Set(allShipments.map((s) => s.id));
  const requestedIds = parsed.shipmentIds;
  let privacyIssue: string | null = null;
  if (requestedIds.length) {
    const found = await deps.repo.listShipmentsByIds(requestedIds);
    const unknown = requestedIds.filter((id) => !found.some((s) => s.id === id));
    const foreign = found.filter((s) => !ownIds.has(s.id));
    if (unknown.length) {
      privacyIssue = `Couldn’t find ${unknown[0]}. Please check the shipment ID.`;
      parsed.needsHuman = true;
      parsed.reasons.push(`Unknown shipment ID ${unknown[0]}`);
    } else if (foreign.length) {
      privacyIssue = 'Please confirm the phone number and shipment ID. A team member will help.';
      parsed.needsHuman = true;
      parsed.reasons.push('Shipment ID belongs to a different customer');
    }
  }

  const validShipments = allShipments.filter((s) => requestedIds.includes(s.id));
  const active = allShipments.filter((s) => s.status !== 'delivered');
  const factsShipments = validShipments.length
    ? validShipments
    : active.length
      ? active
      : allShipments.slice(-1);

  const primary = factsShipments[0];
  if (!primary) parsed.needsHuman = true;
  // Reply in the language the customer just wrote in; fall back to their saved language.
  const lang: Lang = parsed.lang || customer.lang;
  const windowMode =
    parsed.intent === 'where_is_my_order'
      ? 'wismo'
      : parsed.intent === 'reschedule' || parsed.intent === 'confirm'
        ? 'confirmation'
        : 'delay';
  const window = primary
    ? computeWindow(primary, 60, now, lang, windowMode)
    : computeWindow(
        {
          slotStart: now.toISOString(),
          slotEnd: new Date(now.getTime() + 2 * 60 * 60_000).toISOString(),
          eta: new Date(now.getTime() + 60 * 60_000).toISOString(),
        },
        60,
        now,
        lang,
        'wismo',
      );

  const facts = {
    customerName: firstWord(customer.name),
    shipmentIds: factsShipments.map((s) => s.id),
    status: primary?.status || 'pending',
    windowStartMin: window.startMin,
    windowEndMin: window.endMin,
    lang,
    windowLabel: window.label,
  };

  const needsHuman = parsed.needsHuman || RISKY_INTENTS.includes(parsed.intent) || Boolean(privacyIssue);
  let replyText = '';
  let gloss: string | undefined;
  let replySource: Source = 'rules';
  let guardResult = 'Guard: rules template';
  const why: string[] = [
    `Intent: ${parsed.intent}`,
    `Language: ${lang}`,
    `Shipments: ${joinIds(facts.shipmentIds) || 'none'}`,
    `Window: ${window.label}`,
    ...parsed.reasons,
  ];

  if (privacyIssue) {
    replyText = privacyIssue;
    replySource = 'rules';
    guardResult = 'Guard: privacy fallback';
  } else if (needsHuman) {
    const key: TemplateKey = 'needs_human';
    const set = TEMPLATES[key];
    const templateFacts = {
      name: facts.customerName,
      id: facts.shipmentIds.length ? joinIds(facts.shipmentIds) : 'your parcel',
      window: window.label,
    };
    replyText = fillTemplate(set[lang], templateFacts);
    gloss = lang === 'en' ? undefined : fillTemplate(set.en, templateFacts);
    guardResult = 'Guard: human handoff template';
    why.push('Needs human: no auto-send');
  } else {
    const key = templateKeyForCustomer(parsed.intent, primary?.status);
    const set = TEMPLATES[key];
    const templateFacts = {
      name: facts.customerName,
      id: joinIds(facts.shipmentIds),
      window: window.label,
    };
    replyText = fillTemplate(set[lang], templateFacts);
    gloss = lang === 'en' ? undefined : fillTemplate(set.en, templateFacts);

    if (!deps.isOffline() && deps.ai && !input.forceRules) {
      try {
        const aiReply = await deps.ai.draftReply({ facts, intent: parsed.intent });
        const guarded = guardReply(aiReply.text, {
          shipmentIds: facts.shipmentIds,
          windowStartMin: facts.windowStartMin,
          windowEndMin: facts.windowEndMin,
          lang,
        });
        if (guarded.ok) {
          replyText = aiReply.text;
          gloss = aiReply.gloss_en || gloss;
          replySource = 'ai';
          guardResult = 'Guard: accepted (AI)';
        } else {
          guardResult = `AI reply rejected: ${guarded.reasons.join('; ')}. Used template.`;
          why.push(guardResult);
        }
      } catch {
        guardResult = 'AI unavailable, used rules';
        why.push(guardResult);
      }
    }
  }

  const inbound: Message = {
    id: newId('M-IN'),
    direction: 'in',
    customerId: customer.id,
    shipmentIds: facts.shipmentIds,
    text,
    lang,
    intent: parsed.intent,
    needsHuman,
    sentiment: parsed.sentiment,
    reason: parsed.reasons.join('; ') || undefined,
    status: 'sent',
    source: 'rules',
    createdAt: now.toISOString(),
    dedupeKey: `in:${now.getTime()}:${customer.id}`,
    why,
  };
  const reply: Message = {
    id: newId('M-OUT'),
    direction: 'out',
    customerId: customer.id,
    shipmentIds: facts.shipmentIds,
    text: replyText,
    gloss,
    lang,
    intent: parsed.intent,
    needsHuman,
    sentiment: parsed.sentiment,
    reason: parsed.reasons.join('; ') || undefined,
    status: 'draft',
    source: replySource,
    replyToId: inbound.id,
    createdAt: now.toISOString(),
    dedupeKey: `reply:${inbound.id}`,
    why,
    guardResult,
  };

  await deps.repo.saveMessages([inbound, reply]);
  return { inbound, reply, parsed, ignored: false };
}

export interface ConfirmationResult {
  event: EventRecord;
  drafts: Message[];
  usedAi: boolean;
  guardReasons: string[];
}

export async function createConfirmationDrafts(
  deps: EngineDeps,
  shipmentIds: string[],
  now: Date = deps.now(),
): Promise<ConfirmationResult> {
  const shipments = (await deps.repo.listShipmentsByIds(shipmentIds)).filter((s) => s.status !== 'delivered');
  if (!shipments.length) {
    throw new Error('No deliverable shipments selected');
  }

  const event: EventRecord = {
    id: newId('E-CONF'),
    riderId: 'DESK',
    rawText: `Pre-delivery confirmation · ${shipments.length} shipment${shipments.length === 1 ? '' : 's'}`,
    parsed: {
      type: 'delay',
      delayMin: 0,
      area: null,
      areaCityId: null,
      mentionedArea: null,
      areaUnknown: false,
      shipmentIds: shipments.map((s) => s.id),
      reason: 'Pre-delivery confirmation',
      lang: 'en',
      defaultsUsed: [],
      needsHuman: false,
      confidence: 1,
    },
    source: 'rules',
    createdAt: now.toISOString(),
    affectedShipmentIds: shipments.map((s) => s.id),
    dedupeKey: `confirmation|${istDateKey(now)}|${shipments.map((s) => s.id).sort().join(',')}`,
    kind: 'confirmation',
  };
  await deps.repo.saveEvent(event);

  const built = await buildEventMessages(deps, event, shipments, now, {
    templateKey: 'confirmation',
    windowMode: 'confirmation',
  });
  if (built.drafts.length) await deps.repo.saveMessages(built.drafts);
  return { event, drafts: built.drafts, usedAi: built.usedAi, guardReasons: built.guardReasons };
}

/** Used by tests and the rider SMS path. */
export function buildRulesAi(): AiLayer | undefined {
  return undefined;
}
