import type { CustomerIntent, Lang, RiderNoteType, Shipment, TemplateSet, Window } from '../data/types';
import {
  addDaysIST,
  atISTMinutes,
  formatTime,
  formatWindow,
  istDateKey,
  istMinutes,
  startOfISTDay,
} from '../lib/time';

export type TemplateKey =
  | RiderNoteType
  | 'confirmation'
  | 'needs_human'
  | 'wismo_out_for_delivery'
  | 'wismo_delivered'
  | 'wismo_failed'
  | 'reschedule'
  | 'confirm';

export const TEMPLATES: Record<TemplateKey, TemplateSet> = {
  delay: {
    en: 'Hi {name}, SwiftRoute here. Your parcel {id} is running late. New delivery window: {window}. Sorry for the wait. Reply 2 to reschedule.',
    hi: 'नमस्ते {name}, आपका पार्सल {id} थोड़ी देर से पहुँचेगा — नया समय {window}। असुविधा के लिए खेद है। दोबारा समय तय करने के लिए 2 लिखें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Aapka parcel {id} thoda late hai — ab {window} tak pahunchega. Asuvidha ke liye maafi. Reply 2 to reschedule.',
  },
  vehicle_issue: {
    en: 'Hi {name}, SwiftRoute here. A vehicle issue is delaying your parcel {id}. New delivery window: {window}. Sorry for the wait. Reply 2 to reschedule.',
    hi: 'नमस्ते {name}, गाड़ी में खराबी के कारण आपका पार्सल {id} थोड़ी देर से पहुँचेगा — नया समय {window}। असुविधा के लिए खेद है। दोबारा समय तय करने के लिए 2 लिखें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Gaadi mein dikkat hai, isliye parcel {id} thoda late hai — ab {window} tak. Maafi. Reply 2 to reschedule.',
  },
  road_blocked: {
    en: 'Hi {name}, SwiftRoute here. A road block is delaying your parcel {id}. New delivery window: {window}. Sorry for the wait. Reply 2 to reschedule.',
    hi: 'नमस्ते {name}, रास्ता बंद होने के कारण आपका पार्सल {id} थोड़ी देर से पहुँचेगा — नया समय {window}। असुविधा के लिए खेद है। दोबारा समय तय करने के लिए 2 लिखें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Rasta band hai, isliye parcel {id} thoda late hai — ab {window} tak. Maafi. Reply 2 to reschedule.',
  },
  customer_unreachable: {
    en: "Hi {name}, SwiftRoute here. We couldn't reach you for parcel {id}. New attempt: {window}. Reply 1 for tomorrow, or send a nearby landmark.",
    hi: 'नमस्ते {name}, हम पार्सल {id} के लिए आपसे संपर्क नहीं कर पाए। नया प्रयास: {window}। कल के लिए 1 लिखें, या पास का लैंडमार्क भेजें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Parcel {id} ke liye aap se contact nahi ho paya. Naya attempt: {window}. Kal ke liye 1 likhein, ya paas ka landmark bhejein.',
  },
  address_not_found: {
    en: "Hi {name}, SwiftRoute here. Our rider couldn't find the address for parcel {id}. New attempt: {window}. Please send a nearby landmark, or reply 1 for tomorrow.",
    hi: 'नमस्ते {name}, हमारे राइडर को पार्सल {id} का पता नहीं मिला। नया प्रयास: {window}। पास का लैंडमार्क भेजें, या कल के लिए 1 लिखें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Rider ko parcel {id} ka address nahi mila. Naya attempt: {window}. Paas ka landmark bhejein, ya kal ke liye 1 likhein.',
  },
  delivered: {
    en: 'Hi {name}, SwiftRoute here. Your parcel {id} was delivered at {window}. Not received? Reply HELP.',
    hi: 'नमस्ते {name}, आपका पार्सल {id} {window} पर डिलीवर हो गया। नहीं मिला? HELP लिखें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Aapka parcel {id} {window} par deliver ho gaya. Nahi mila? HELP likhein.',
  },
  other: {
    en: 'Hi {name}, thanks for writing about {id}. A team member will reply shortly.',
    hi: 'नमस्ते {name}, {id} के बारे में लिखने के लिए धन्यवाद। हमारी टीम जल्द जवाब देगी।',
    hinglish: 'Namaste {name}, {id} ke baare mein likhne ke liye thanks. Hamari team jald reply karegi.',
  },
  confirmation: {
    en: 'Hi {name}, SwiftRoute here. Your parcel {id} is arriving {window}. Reply 1 to confirm, 2 to reschedule, or send a nearby landmark.',
    hi: 'नमस्ते {name}, आपका पार्सल {id} {window} पर आ रहा है। पुष्टि के लिए 1 लिखें, समय बदलने के लिए 2, या पास का लैंडमार्क भेजें।',
    hinglish:
      'Namaste {name}, SwiftRoute se. Aapka parcel {id} {window} par aa raha hai. Confirm karne ke liye 1 likhein, reschedule ke liye 2, ya paas ka landmark bhejein.',
  },
  needs_human: {
    en: 'Thanks {name}, a team member will contact you about {id} soon.',
    hi: 'धन्यवाद {name}, हमारी टीम का सदस्य {id} के बारे में जल्द ही आपसे संपर्क करेगा।',
    hinglish: 'Thanks {name}, hamari team ka member {id} ke baare mein jaldi aapse sampark karega.',
  },
  wismo_out_for_delivery: {
    en: 'Hi {name}, your parcel {id} is out for delivery. Expected window: {window}.',
    hi: 'नमस्ते {name}, आपका पार्सल {id} डिलीवरी के लिए निकल चुका है। संभावित समय: {window}।',
    hinglish: 'Namaste {name}, aapka parcel {id} delivery ke liye nikal chuka hai. Expected window: {window}.',
  },
  wismo_delivered: {
    en: "Hi {name}, your parcel {id} was delivered at {window}. If you didn't receive it, reply HELP.",
    hi: 'नमस्ते {name}, आपका पार्सल {id} {window} पर डिलीवर हो गया। अगर नहीं मिला, तो HELP लिखें।',
    hinglish: 'Namaste {name}, aapka parcel {id} {window} par deliver ho gaya. Agar nahi mila, HELP likhein.',
  },
  wismo_failed: {
    en: "Hi {name}, we couldn't reach you for parcel {id}. Reply 1 for tomorrow, or send a nearby landmark.",
    hi: 'नमस्ते {name}, हम पार्सल {id} के लिए आपसे संपर्क नहीं कर पाए। कल के लिए 1 लिखें, या पास का लैंडमार्क भेजें।',
    hinglish:
      'Namaste {name}, parcel {id} ke liye aap se contact nahi ho paya. Kal ke liye 1 likhein, ya paas ka landmark bhejein.',
  },
  reschedule: {
    en: 'Hi {name}, we can reschedule parcel {id}. Reply 1 for tomorrow, or send a new time window.',
    hi: 'नमस्ते {name}, हम पार्सल {id} का समय बदल सकते हैं। कल के लिए 1 लिखें, या नया समय भेजें।',
    hinglish: 'Namaste {name}, hum parcel {id} reschedule kar sakte hain. Kal ke liye 1 likhein, ya naya time bhejein.',
  },
  confirm: {
    en: 'Thanks {name}, your delivery for {id} is confirmed for {window}.',
    hi: 'धन्यवाद {name}, {id} की डिलीवरी {window} के लिए पुष्टि हो गई।',
    hinglish: 'Thanks {name}, {id} ki delivery {window} ke liye confirm ho gayi.',
  },
};

export function templateKeyForRider(type: RiderNoteType): TemplateKey {
  return type;
}

export function templateKeyForCustomer(intent: CustomerIntent, status?: Shipment['status']): TemplateKey {
  switch (intent) {
    case 'where_is_my_order':
      if (status === 'delivered') return 'wismo_delivered';
      if (status === 'failed') return 'wismo_failed';
      return 'wismo_out_for_delivery';
    case 'reschedule':
      return 'reschedule';
    case 'confirm':
      return 'confirm';
    case 'refund':
    case 'damaged':
    case 'cod_dispute':
    case 'complaint_rider':
    case 'cancel':
    case 'change_address':
      return 'needs_human';
    default:
      return 'other';
  }
}

export interface TemplateFacts {
  name: string;
  id: string;
  window: string;
}

export function fillTemplate(template: string, facts: TemplateFacts): string {
  return template
    .replace(/\{name\}/g, facts.name)
    .replace(/\{id\}/g, facts.id)
    .replace(/\{window\}/g, facts.window)
    .trim();
}

export function renderTemplate(key: TemplateKey, lang: Lang, facts: TemplateFacts): string {
  return fillTemplate(TEMPLATES[key][lang], facts);
}

export function templateSetFor(key: TemplateKey): TemplateSet {
  return TEMPLATES[key];
}

function makeWindow(start: Date, end: Date, lang: Lang, now: Date): Window {
  const tomorrow = istDateKey(start) !== istDateKey(now);
  return {
    start,
    end,
    label: formatWindow(start, end, lang, tomorrow),
    tomorrow,
    startMin: istMinutes(start),
    endMin: istMinutes(end),
  };
}

function tomorrowWindow(now: Date, lang: Lang): Window {
  const day = startOfISTDay(now);
  const start = atISTMinutes(addDaysIST(day, 1), 10 * 60);
  const end = atISTMinutes(addDaysIST(day, 1), 12 * 60);
  return makeWindow(start, end, lang, now);
}

/**
 * A delivery window that never starts before now + 15 min and never ends after
 * 21:00 IST. Late windows roll to tomorrow 10:00–12:00 (M5).
 */
export function computeWindow(
  shipment: Pick<Shipment, 'slotStart' | 'slotEnd' | 'eta'>,
  delayMin: number,
  now: Date,
  lang: Lang,
  mode: 'delay' | 'confirmation' | 'wismo' | 'delivery' = 'delay',
): Window {
  if (mode === 'delivery') {
    const at = new Date(shipment.eta);
    return makeWindow(at, at, lang, now);
  }

  let start: Date;
  if (mode === 'confirmation') {
    start = new Date(shipment.slotStart);
    if (start.getTime() < now.getTime() + 15 * 60_000) {
      start = new Date(now.getTime() + 2 * 60 * 60_000);
    }
  } else if (mode === 'wismo') {
    start = new Date(shipment.slotStart);
    if (start.getTime() < now.getTime() + 15 * 60_000) {
      start = new Date(shipment.eta);
    }
  } else {
    const delayed = new Date(now.getTime() + delayMin * 60_000);
    start = new Date(Math.max(delayed.getTime(), new Date(shipment.slotStart).getTime(), now.getTime() + 15 * 60_000));
  }

  // Round up to the next 30 minutes in IST.
  const rounded = new Date(Math.ceil(start.getTime() / (30 * 60_000)) * 30 * 60_000);
  start = rounded;
  let end = new Date(start.getTime() + 2 * 60 * 60_000);

  const startDay = startOfISTDay(start);
  const today = startOfISTDay(now);
  const startMin = istMinutes(start);
  const endMin = istMinutes(end);

  if (start.getTime() < today.getTime() + 9 * 60 * 60_000) {
    if (startDay.getTime() === today.getTime()) {
      start = atISTMinutes(today, 10 * 60);
      end = atISTMinutes(today, 12 * 60);
    } else {
      return tomorrowWindow(now, lang);
    }
  }

  if (endMin > 21 * 60 || startMin >= 21 * 60 || istDateKey(end) !== istDateKey(start)) {
    return tomorrowWindow(now, lang);
  }

  return makeWindow(start, end, lang, now);
}

export function timeWindow(eta: string | Date, lang: Lang, now: Date): Window {
  const at = typeof eta === 'string' ? new Date(eta) : eta;
  return makeWindow(at, at, lang, now);
}

export function formatDeliveryTime(eta: string | Date): string {
  return formatTime(typeof eta === 'string' ? new Date(eta) : eta);
}

export function smsSegments(text: string): { segments: number; unicode: boolean; perSegment: number } {
  const gsm = /^[\x00-\x7F]*$/.test(text) && !/[\^\\{}[\]~|€]/.test(text);
  const perSegment = gsm ? 160 : 70;
  return {
    segments: Math.max(1, Math.ceil(text.length / perSegment)),
    unicode: !gsm,
    perSegment,
  };
}

export function joinIds(ids: string[]): string {
  if (ids.length <= 1) return ids[0] || '';
  if (ids.length === 2) return `${ids[0]} & ${ids[1]}`;
  return `${ids.slice(0, -1).join(', ')} & ${ids[ids.length - 1]}`;
}
