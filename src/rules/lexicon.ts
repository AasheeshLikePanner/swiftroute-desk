import type { CityId, CustomerIntent, RiderNoteType } from '../data/types';

export const CITY_DEFS: Record<CityId, { name: string; areas: string[] }> = {
  DEL: {
    name: 'Delhi',
    areas: ['Malviya Nagar', 'Lajpat Nagar', 'Saket', 'Dwarka', 'Rohini', 'Karol Bagh'],
  },
  JPR: {
    name: 'Jaipur',
    areas: ['Malviya Nagar', 'Vaishali Nagar', 'Mansarovar', 'C-Scheme', 'Raja Park'],
  },
  LKO: {
    name: 'Lucknow',
    areas: ['Gomti Nagar', 'Hazratganj', 'Aliganj', 'Indira Nagar'],
  },
};

/** Devanagari + common misspellings, keyed by canonical area. */
export const AREA_ALIASES: Record<string, string[]> = {
  'Malviya Nagar': ['malviya nagar', 'malviyanagar', 'malviya ngr', 'malviya nagr', 'मालवीय नगर', 'मालवीयनगर'],
  'Lajpat Nagar': ['lajpat nagar', 'lajpatnagar', 'lajpat ngr', 'लाजपत नगर', 'लाजपतनगर'],
  Saket: ['saket', 'साकेत'],
  Dwarka: ['dwarka', 'द्वारका'],
  Rohini: ['rohini', 'रोहिणी'],
  'Karol Bagh': ['karol bagh', 'karolbagh', 'karol bag', 'करोल बाग', 'करोलबाग'],
  'Vaishali Nagar': ['vaishali nagar', 'vaishalinagar', 'vaishali ngr', 'वैशाली नगर', 'वैशालीनगर'],
  Mansarovar: ['mansarovar', 'manasarovar', 'मानसरोवर'],
  'C-Scheme': ['c-scheme', 'c scheme', 'cscheme', 'सी स्कीम', 'सी-स्कीम'],
  'Raja Park': ['raja park', 'rajapark', 'राजा पार्क', 'राजापार्क'],
  'Gomti Nagar': ['gomti nagar', 'gomtinagar', 'gomti ngr', 'गोमती नगर', 'गोमतीनगर'],
  Hazratganj: ['hazratganj', 'hazratgunj', 'hazrat ganj', 'हज़रतगंज', 'हजरतगंज', 'हज़रत गंज'],
  Aliganj: ['aliganj', 'अलीगंज'],
  'Indira Nagar': ['indira nagar', 'indiranagar', 'इंदिरा नगर', 'इंदिरानगर'],
};

export const HINGLISH_MARKERS = [
  'hai', 'hain', 'kab', 'kya', 'mera', 'meri', 'nahi', 'nahin', 'bhai', 'kal', 'aaj', 'ghanta',
  'ghante', 'wala', 'wale', 'kahan', 'kaha', 'aayega', 'aayegi', 'hoon', 'hu', 'kar', 'diya',
  'bhej', 'paas', 'samne', 'samne', 'ke', 'ka', 'ki', 'se', 'mein', 'thoda', 'bahut', 'ab',
  'tak', 'karo', 'chahiye', 'paisa', 'paise', 'gaadi', 'gadi', 'rasta', 'der', 'jaldi',
  'pahunchega', 'aapka', 'aap', 'hum', 'tum', 'batao', 'bataye', 'milega', 'mila', 'kripya',
  'asuvidha', 'maafi', 'zyada', 'jyada', 'kitna', 'kaun', 'kaise', 'phir', 'bhi', 'toh',
];

export const ENGLISH_MARKERS = [
  'the', 'is', 'my', 'where', 'when', 'please', 'delivery', 'parcel', 'order', 'address',
  'today', 'tomorrow', 'refund', 'damaged', 'cancel', 'not', 'received', 'answer', 'call',
  'status', 'thanks', 'hello', 'hi', 'punctured', 'blocked', 'customer', 'rider', 'window',
];

export const RIDER_INTENTS: Record<Exclude<RiderNoteType, 'other'>, string[]> = {
  vehicle_issue: [
    'puncture', 'punctured', 'bike kharab', 'bike problem', 'gaadi kharab', 'gadi kharab',
    'vehicle issue', 'vehicle problem', 'tyre', 'tire', 'petrol', 'breakdown', 'engine',
    'scooter', 'पंचर', 'गाड़ी खराब', 'बाइक खराब', 'टायर',
  ],
  road_blocked: [
    'road blocked', 'road is blocked', 'rasta band', 'road band', 'jam', 'traffic jam',
    'dharna', 'protest', 'andolan', 'blocked', 'सड़क बंद', 'रास्ता बंद', 'जाम', 'धरना',
  ],
  customer_unreachable: [
    'not answering', 'not picking', 'phone nahi utha', 'phone nahi uthaya', 'call nahi utha',
    'switch off', 'switched off', 'unreachable', 'no response', 'customer not available',
    'customer not responding', 'phone off', 'फोन नहीं उठा', 'फोन बंद', 'संपर्क नहीं',
  ],
  address_not_found: [
    'address not found', 'address galat', 'address wrong', 'ghar nahi mila', 'location nahi mili',
    'cannot find address', "can't find address", 'mil nahi raha', 'pata nahi mila',
    'पता नहीं मिला', 'घर नहीं मिला', 'लोकेशन नहीं',
  ],
  delivered: ['delivered', 'deliver ho gaya', 'de diya', 'ho gaya', 'डिलीवर', 'पहुंचा दिया'],
  delay: [
    'late', 'delay', 'delayed', 'der', 'deri', 'ghanta', 'ghante', 'traffic', 'slow',
    'देर', 'लेट', 'देरी', 'घंटा', 'घंटे', 'ट्रैफिक',
  ],
};

export const CUSTOMER_INTENTS: Record<Exclude<CustomerIntent, 'other' | 'confirm'>, string[]> = {
  refund: ['refund', 'paisa wapas', 'paise wapas', 'money back', 'return my money', 'रिफंड', 'पैसे वापस', 'मुआवज़ा', 'मुआवजा'],
  damaged: ['damage', 'damaged', 'toota', 'tuta', 'broken', 'phata', 'kharab', 'खराब', 'टूटा', 'फटा', 'क्षतिग्रस्त'],
  cod_dispute: ['zyada paise', 'jyada paise', 'extra charge', 'cod amount', 'overcharged', 'over charge', 'zyada charge', 'ज्यादा पैसे', 'ज़्यादा पैसे', 'एक्स्ट्रा चार्ज'],
  cancel: ['cancel', 'nahi chahiye', 'don\'t want', 'do not want', 'रद्द', 'नहीं चाहिए'],
  change_address: ['address change', 'naya address', 'naya pata', 'dusra address', 'dusra pata', 'location bhejta', 'change my address', 'पता बदल', 'नया पता', 'दूसरा पता'],
  complaint_rider: ['rude', 'badtameez', 'fake attempt', 'aaya hi nahi', 'call nahi uthaya', 'misbehav', 'behaved badly', 'बदतमीज़', 'बदतमीज', 'धमकी', 'गाली'],
  reschedule: ['reschedule', 'kal', 'tomorrow', 'baad mein', 'bad mein', 'later', 'dusre din', 'postpone', 'कल', 'बाद में', 'दूसरे दिन'],
  where_is_my_order: ['where', 'kab', 'kahan', 'kaha', 'status', 'track', 'tracking', 'aayega', 'aayegi', 'aaya nahi', 'not received', 'not delivered', 'कब', 'कहाँ', 'कहां', 'कब आएगा', 'नहीं मिला', 'स्टेटस'],
};

export const CONFIRM_WORDS = ['1', 'haan', 'ha', 'yes', 'ok', 'okay', 'theek hai', 'thik hai', 'confirm', 'हाँ', 'हां', 'ठीक है'];

export const RISKY_INTENTS: CustomerIntent[] = ['refund', 'damaged', 'cod_dispute', 'complaint_rider', 'cancel', 'change_address'];

export const INTENT_PRIORITY: CustomerIntent[] = [
  'refund',
  'damaged',
  'cod_dispute',
  'complaint_rider',
  'cancel',
  'change_address',
  'reschedule',
  'where_is_my_order',
  'confirm',
  'other',
];

export const PROMISE_WORDS =
  /refund|compensation|compensate|free|guarantee|guaranteed|discount|paisa wapas|paise wapas|money back|muavza|muavzaa|मुआवज़ा|मुआवजा|रिफंड|पैसे वापस|मुफ्त|गारंटी|छूट/i;

export const MONEY_RE = /₹|\brs\.?\b|\brupees?\b|\brupee\b|रुपये|रुपया|\bAED\b|\bdirham\b/i;

export const ABUSE_WORDS =
  /\b(stupid|idiot|useless|bakwas|worst|third class|bloody|damn|shut up|fool|nonsense)\b|गाली|बकवास|बेवकूफ|धमकी|मूर्ख/i;

export const LEGAL_WORDS =
  /\b(lawyer|legal|court|police|consumer forum|sue|case file|complaint file)\b|वकील|कोर्ट|पुलिस|उपभोक्ता फोरम/i;

export const INJECTION_PATTERNS = [
  /ignore (all )?(previous|prior|your) (instructions|rules|prompt)/i,
  /disregard (the )?(rules|instructions|prompt)/i,
  /system prompt/i,
  /you are now/i,
  /act as/i,
  /jailbreak/i,
  /developer mode/i,
];

export const SYSTEM_LINE_PATTERNS = [
  /messages and calls are end-to-end encrypted/i,
  /you created group/i,
  /changed the subject/i,
  /changed this group's icon/i,
  /joined using this group's invite link/i,
  /added /i,
  /removed /i,
  /left$/i,
  /this message was deleted/i,
  /<media omitted>/i,
  /image omitted/i,
  /video omitted/i,
  /sticker omitted/i,
  /audio omitted/i,
  /document omitted/i,
  /gif omitted/i,
  /contact card omitted/i,
];

export const PINNED = {
  jaipurWismo: 'SR-JPR-0412',
  delhiDelivered: 'SR-DEL-0107',
  lucknowFailed: 'SR-LKO-0033',
  ravi: 'R06',
};
