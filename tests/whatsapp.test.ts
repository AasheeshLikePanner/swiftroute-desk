import { describe, expect, it } from 'vitest';
import { parseWhatsAppExport, matchRider } from '../src/rules/whatsapp';
import { fromIST } from '../src/lib/time';
import { makeRider } from './helpers/memoryRepo';

const riders = [
  makeRider(),
  makeRider({
    id: 'R07',
    name: 'Imran Ali',
    cityId: 'JPR',
    phone: '+91 90000 10007',
    areas: ['Vaishali Nagar', 'Mansarovar'],
  }),
  makeRider({ id: 'R08', name: 'Sara Qureshi', cityId: 'JPR', areas: ['C-Scheme', 'Raja Park'] }),
];

const now = fromIST(2026, 10, 26, 16, 0);

const FIXTURE = `26/11/26, 4:12 pm - Ravi Jaipur: traffic hai 1 ghanta late, Malviya Nagar
[26/11/26, 4:12:09 PM] Imran: bike puncture, Vaishali Nagar 2 ghante late
26/11/26, 16:13 - +91 90000 10006: Raja Park mein phone nahi utha raha
26/11/26, 4:14 pm - Unknown Guy: Dwarka mein 30 min late
25/11/26, 4:15 pm - Ravi Jaipur: kal wali late note
26/11/26, 4:16 pm - Ravi Jaipur: Malviya Nagar 1 ghanta late
26/11/26, 4:17 pm - Ravi Jaipur: <Media omitted>
26/11/26, 4:18 pm - Ravi Jaipur: delivered ho gaya
26/11/26, 4:19 pm - Ravi Jaipur: ok bhai
26/11/26, 4:20 pm - System: Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
11/26/26, 4:30 pm - Imran: Mansarovar 45 mins late`;

describe('WhatsApp export parsing (W1–W8)', () => {
  it('W1/W2: parses mixed Android and iOS formats, 12h and 24h times', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    const imran = parsed.rows.find((row) => row.text.includes('bike puncture'));
    expect(imran?.riderId).toBe('R07');
    expect(imran?.date?.getTime()).toBe(fromIST(2026, 10, 26, 16, 12, 9).getTime());

    const ravi = parsed.rows.find((row) => row.text.includes('traffic hai'));
    expect(ravi?.riderId).toBe('R06');
    expect(ravi?.date?.getTime()).toBe(fromIST(2026, 10, 26, 16, 12).getTime());

    const late = parsed.rows.find((row) => row.text.includes('Mansarovar 45 mins'));
    expect(late?.riderId).toBe('R07');
    expect(late?.date?.getTime()).toBe(fromIST(2026, 10, 26, 16, 30).getTime());
  });

  it('W3: assumes dd/mm and swaps when the first number cannot be a day', () => {
    const parsed = parseWhatsAppExport('11/26/26, 4:30 pm - Imran: Mansarovar 45 mins late', riders, now);
    expect(parsed.rows[0].date?.getTime()).toBe(fromIST(2026, 10, 26, 16, 30).getTime());
  });

  it('W4: matches a sender saved as a phone number', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    const phoneRow = parsed.rows.find((row) => row.text.includes('Raja Park'));
    expect(phoneRow?.riderId).toBe('R06');
  });

  it('W5: unknown senders are surfaced, not silently dropped', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    const unknown = parsed.rows.find((row) => row.text.includes('Dwarka'));
    expect(unknown?.riderId).toBeNull();
    expect(unknown?.unknownSender).toBe(true);
    expect(parsed.unknownSenders).toContain('Unknown Guy');
  });

  it('W6: a repeated rider + area + type within 10 minutes becomes one exception', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    const malviya = parsed.exceptions.filter((row) => row.riderId === 'R06' && row.parsed?.area === 'Malviya Nagar');
    expect(malviya).toHaveLength(1);
    const duplicate = parsed.rows.find((row) => row.ignoredReason === 'duplicate of an earlier line');
    expect(duplicate).toBeTruthy();
  });

  it('W7: 2,000 lines parse in roughly a second with rules only', () => {
    const lines: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const minute = String(i % 60).padStart(2, '0');
      lines.push(`26/11/26, 4:${minute} pm - Imran: Mansarovar 45 mins late`);
    }
    const started = performance.now();
    const parsed = parseWhatsAppExport(lines.join('\n'), riders, now);
    const elapsed = performance.now() - started;
    expect(parsed.total).toBe(2000);
    expect(parsed.exceptions.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(4000);
  });

  it('W8: media, deleted and system lines are skipped and counted', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    expect(parsed.systemSkipped).toBeGreaterThanOrEqual(2);
    expect(parsed.olderSkipped).toBe(1);
    expect(parsed.rows.some((row) => row.text.includes('Media omitted'))).toBe(false);
  });

  it('counts delivered and chatter as ignored rather than exceptions', () => {
    const parsed = parseWhatsAppExport(FIXTURE, riders, now);
    const delivered = parsed.rows.find((row) => row.text.includes('delivered ho gaya'));
    expect(delivered?.isException).toBe(false);
    expect(delivered?.ignoredReason).toMatch(/delivered/i);
    const chatter = parsed.rows.find((row) => row.text === 'ok bhai');
    expect(chatter?.isException).toBe(false);
  });

  it('matchRider handles names, first names and typos', () => {
    expect(matchRider('Ravi Sharma', riders)?.id).toBe('R06');
    expect(matchRider('ravi', riders)?.id).toBe('R06');
    expect(matchRider('Ravi Sharmaa', riders)?.id).toBe('R06');
    expect(matchRider('+91 90000 10007', riders)?.id).toBe('R07');
    expect(matchRider('Someone Else', riders)).toBeNull();
  });
});
