import { useEffect, useState } from 'react';
import { AlertTriangle, Radio, Send } from 'lucide-react';
import type { Rider } from '../data/types';
import { processRiderNote } from '../engine/process';
import type { EngineDeps } from '../engine/types';
import { readHubSms, subscribeHubSms } from '../offline/pendingNotes';
import { useToast } from './Toast';

interface SmsLogBoxProps {
  riders: Rider[];
  engine: EngineDeps;
  offline: boolean;
  onProcessed: (eventId?: string) => void;
}

export function SmsLogBox({ riders, engine, offline, onProcessed }: SmsLogBoxProps) {
  const toast = useToast();
  const [riderId, setRiderId] = useState('R06');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [hot, setHot] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const existing = readHubSms();
    if (existing) {
      setText(existing);
      setHot(true);
      const match = existing.match(/SR HUB:\s*(R\d{2})/i);
      if (match) setRiderId(match[1].toUpperCase());
    }
    return subscribeHubSms((sms) => {
      setText(sms);
      setHot(true);
      setError(null);
      const match = sms.match(/SR HUB:\s*(R\d{2})/i);
      if (match) setRiderId(match[1].toUpperCase());
      toast('SMS from the hub phone is ready to log');
    });
  }, [toast]);

  const submit = async () => {
    const clean = text.trim();
    if (!clean) {
      setError('Paste the SMS or type what the rider said.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await processRiderNote(engine, {
        riderId,
        rawText: clean,
        transcriptSource: 'SMS / call log',
        forceRules: true,
        dedupeWindowMs: 30 * 60_000,
      });
      if (result.ignored || !result.event) {
        setError(result.message || 'Couldn’t understand that note. Add an area and a delay.');
        return;
      }
      toast(
        `${result.affectedShipments.length} customer${result.affectedShipments.length === 1 ? '' : 's'} affected · ${result.drafts.length} draft${result.drafts.length === 1 ? '' : 's'} ready`,
      );
      setText('');
      setHot(false);
      onProcessed(result.event.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse that SMS.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`sms-box ${hot ? 'is-hot' : ''}`}>
      <div className="sms-box-head">
        <Radio size={14} strokeWidth={1.5} aria-hidden="true" />
        <span>Log rider SMS / call</span>
        <div className="panel-head-spacer" />
        {offline && <span className="chip chip-warn">Outage path</span>}
      </div>
      <div className="field" style={{ marginBottom: 6 }}>
        <label className="sr-only" htmlFor="sms-rider">
          Rider
        </label>
        <select id="sms-rider" className="select" value={riderId} onChange={(event) => setRiderId(event.target.value)}>
          {riders.map((rider) => (
            <option key={rider.id} value={rider.id}>
              {rider.id} · {rider.name}
            </option>
          ))}
        </select>
      </div>
      <label className="sr-only" htmlFor="sms-text">
        SMS or call notes
      </label>
      <textarea
        id="sms-text"
        className="textarea"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setHot(false);
        }}
        placeholder="SR HUB: R06 Ravi | Malviya Nagar | 60 mins late"
      />
      {error && (
        <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 6 }} role="alert">
          <AlertTriangle size={12} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          {error}
        </div>
      )}
      <div className="rider-actions" style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-sm" onClick={() => void submit()} disabled={busy || !text.trim()}>
          <Send size={13} strokeWidth={1.5} />
          {busy ? 'Parsing…' : 'Log & parse'}
        </button>
        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>Local rules. Works offline.</span>
      </div>
    </div>
  );
}
