import { appNow } from '../lib/clock';
import { useEffect, useMemo, useState } from 'react';
import { FileText, ClipboardPaste, AlertTriangle } from 'lucide-react';
import type { Rider, Shipment } from '../data/types';
import type { EngineDeps } from '../engine/types';
import { parseRiderNote } from '../rules/parse';
import { parseWhatsAppExport } from '../rules/whatsapp';
import { processRiderNote } from '../engine/process';
import { Modal, riderNoteLabel } from './bits';
import { useToast } from './Toast';

interface WhatsAppPasteProps {
  riders: Rider[];
  shipments: Shipment[];
  engine: EngineDeps;
  onClose: () => void;
  onImported: (eventId?: string) => void;
}

export function WhatsAppPaste({ riders, shipments, engine, onClose, onImported }: WhatsAppPasteProps) {
  const toast = useToast();
  const [now] = useState(() => appNow());
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [unknownChecked, setUnknownChecked] = useState<Set<number>>(new Set());
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseWhatsAppExport(text, riders, now), [text, riders, now]);

  useEffect(() => {
    setChecked(new Set(parsed.exceptions.map((row) => row.index)));
    setUnknownChecked(new Set(parsed.rows.filter((row) => !row.riderId).map((row) => row.index)));
    setOverrides({});
    setError(null);
  }, [parsed]);

  const unknownRows = parsed.rows.filter((row) => !row.riderId);
  const riderById = useMemo(() => new Map(riders.map((rider) => [rider.id, rider])), [riders]);

  const pendingIdsFor = (riderId: string): string[] =>
    shipments.filter((s) => s.riderId === riderId && s.status !== 'delivered').map((s) => s.id);

  const parsedFor = (row: (typeof parsed.rows)[number]) => {
    const riderId = row.riderId || overrides[row.index];
    if (!riderId) return null;
    const rider = riderById.get(riderId);
    if (!rider) return null;
    if (row.parsed && row.riderId) return row.parsed;
    return parseRiderNote(row.text, { rider, riderShipmentIds: pendingIdsFor(riderId) });
  };

  const affectedFor = (row: (typeof parsed.rows)[number]): number => {
    const riderId = row.riderId || overrides[row.index];
    if (!riderId) return 0;
    const note = parsedFor(row);
    if (!note) return 0;
    return shipments.filter(
      (s) =>
        s.riderId === riderId &&
        s.status !== 'delivered' &&
        (!note.area || s.area === note.area),
    ).length;
  };

  const tasks = useMemo(() => {
    const list: { riderId: string; text: string }[] = [];
    for (const row of parsed.exceptions) {
      if (checked.has(row.index) && row.riderId) list.push({ riderId: row.riderId, text: row.text });
    }
    for (const row of unknownRows) {
      const riderId = overrides[row.index];
      if (riderId && unknownChecked.has(row.index)) list.push({ riderId, text: row.text });
    }
    return list;
  }, [parsed.exceptions, checked, unknownRows, overrides, unknownChecked]);

  const loadSample = async () => {
    try {
      const response = await fetch('/sample-whatsapp.txt');
      setText(await response.text());
    } catch {
      setError('Could not load the sample file.');
    }
  };

  const importAll = async () => {
    if (!tasks.length) {
      setError('Select at least one exception.');
      return;
    }
    setBusy(true);
    setError(null);
    let created = 0;
    let drafts = 0;
    let lastEventId: string | undefined;
    try {
      for (const task of tasks) {
        const result = await processRiderNote(engine, {
          riderId: task.riderId,
          rawText: task.text,
          forceRules: true,
          dedupeWindowMs: 10 * 60_000,
          now,
        });
        if (result.event && !result.ignored) {
          created += 1;
          drafts += result.drafts.length;
          lastEventId = result.event.id;
        }
      }
      toast(
        created
          ? `${created} exception${created === 1 ? '' : 's'} created · ${drafts} draft${drafts === 1 ? '' : 's'}`
          : 'No new exceptions. They may be duplicates or not exception-type lines.',
      );
      onImported(lastEventId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import those lines.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Paste from WhatsApp group"
      onClose={onClose}
      footer={
        <>
          <span className="panel-sub">
            Bulk ingest uses the local rules parser: fast, deterministic and offline-safe.
          </span>
          <div className="modal-foot-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void importAll()} disabled={busy || !tasks.length}>
            {busy ? 'Creating…' : `Create ${tasks.length} exception${tasks.length === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" className="btn btn-sm" onClick={() => void loadSample()}>
          <FileText size={13} strokeWidth={1.5} />
          Paste sample
        </button>
        <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
          <ClipboardPaste size={13} strokeWidth={1.5} />
          Upload .txt
          <input
            type="file"
            accept=".txt,text/plain"
            style={{ display: 'none' }}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              try {
                setText(await file.text());
              } catch {
                setError('Could not read that file.');
              }
            }}
          />
        </label>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setText('')} disabled={!text}>
          Clear
        </button>
      </div>

      <label className="field-label" htmlFor="wa-paste">
        Paste lines from the riders&apos; group, or upload a chat export
      </label>
      <textarea
        id="wa-paste"
        className="textarea"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={`26/11/26, 4:12 pm - Ravi Jaipur: traffic hai 1 ghanta late\n[26/11/26, 4:12:09 PM] Imran: bike puncture, Vaishali Nagar 2 ghante late\nSara: Raja Park mein customer phone nahi utha raha`}
        style={{ minHeight: 120, marginTop: 6 }}
      />

      {text.trim() && (
        <>
          <div className="chips" style={{ marginTop: 10 }}>
            <span className="chip chip-info">{parsed.exceptions.length} exceptions</span>
            <span className="chip">{parsed.total} lines parsed</span>
            <span className="chip">{parsed.ignored} ignored</span>
            {parsed.systemSkipped > 0 && <span className="chip">{parsed.systemSkipped} system lines</span>}
            {parsed.olderSkipped > 0 && <span className="chip">{parsed.olderSkipped} older lines skipped</span>}
            {unknownRows.length > 0 && <span className="chip chip-warn">{unknownRows.length} unknown sender</span>}
          </div>

          {unknownRows.length > 0 && (
            <div className="sms-box" style={{ marginTop: 12 }}>
              <div className="sms-box-head">
                <AlertTriangle size={14} strokeWidth={1.5} />
                Who is this? Assign a rider to parse the line.
              </div>
              {unknownRows.map((row) => (
                <div key={row.index} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={unknownChecked.has(row.index)}
                    onChange={() => {
                      setUnknownChecked((prev) => {
                        const next = new Set(prev);
                        if (next.has(row.index)) next.delete(row.index);
                        else next.add(row.index);
                        return next;
                      });
                    }}
                    aria-label={`Include line from ${row.senderRaw || 'unknown sender'}`}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{row.senderRaw || '(no sender)'}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-3)', overflowWrap: 'anywhere' }}>{row.text}</div>
                  </div>
                  <label className="sr-only" htmlFor={`wa-rider-${row.index}`}>
                    Rider for {row.senderRaw || 'unknown sender'}
                  </label>
                  <select
                    id={`wa-rider-${row.index}`}
                    className="select"
                    value={overrides[row.index] || ''}
                    onChange={(event) =>
                      setOverrides((prev) => ({ ...prev, [row.index]: event.target.value }))
                    }
                  >
                    <option value="">Choose rider</option>
                    {riders.map((rider) => (
                      <option key={rider.id} value={rider.id}>
                        {rider.id} · {rider.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          {parsed.exceptions.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 12, border: '1px solid var(--border)', borderRadius: 8 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 34 }} />
                    <th scope="col">Sender</th>
                    <th scope="col">Parsed</th>
                    <th scope="col">Delay</th>
                    <th scope="col">Area</th>
                    <th scope="col">Affected</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.exceptions.map((row) => {
                    const note = parsedFor(row);
                    return (
                      <tr key={row.index}>
                        <td>
                          <input
                            type="checkbox"
                            className="checkbox"
                            checked={checked.has(row.index)}
                            onChange={() => {
                              setChecked((prev) => {
                                const next = new Set(prev);
                                if (next.has(row.index)) next.delete(row.index);
                                else next.add(row.index);
                                return next;
                              });
                            }}
                            aria-label={`Include ${row.riderName || row.senderRaw || 'line'}`}
                          />
                        </td>
                        <td>
                          {row.riderName || row.senderRaw}
                          <div className="panel-sub mono">{row.riderId}</div>
                        </td>
                        <td>{note ? riderNoteLabel(note.type) : '—'}</td>
                        <td className="mono">{note && note.delayMin ? `${note.delayMin} min` : '—'}</td>
                        <td>{note?.area || 'all stops'}</td>
                        <td className="mono">{affectedFor(row)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!parsed.exceptions.length && (
            <div className="empty" style={{ padding: '20px 0 0' }}>
              No exception lines found. Delivered notes, “ok bhai”, media and system lines are ignored.
            </div>
          )}
        </>
      )}

      {error && (
        <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 10 }} role="alert">
          <AlertTriangle size={12} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          {error}
        </div>
      )}
    </Modal>
  );
}
