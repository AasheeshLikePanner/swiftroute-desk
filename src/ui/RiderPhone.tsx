import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Mic,
  Pause,
  Play,
  Send,
  Upload,
} from 'lucide-react';
import { useEngine, useRiders } from './hooks';
import { useOfflineStatus } from '../offline/status';
import { useToast } from './Toast';
import { SourceTag, QrImage, LangBadge } from './bits';
import { processRiderNote } from '../engine/process';
import { transcribeFile } from '../ai/client';
import { VOICE_CLIPS, type VoiceClip } from '../data/clips';
import { savePendingNote, sendSmsToHub } from '../offline/pendingNotes';
import { flushPendingNotes } from '../offline/pendingFlush';
import { smsSegments } from '../rules/templates';
import { istMinutes } from '../lib/time';

const HUB_PHONE = '+91 90000 99999';

interface RiderPhoneProps {
  embedded?: boolean;
  onClose?: () => void;
  onProcessed?: (eventId?: string) => void;
}

async function audioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;
    const done = (value: number | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
    setTimeout(() => done(null), 3000);
  });
}

export default function RiderPhone({ embedded, onClose, onProcessed }: RiderPhoneProps) {
  const riders = useRiders();
  const engine = useEngine();
  const toast = useToast();
  const offline = useOfflineStatus();

  const [riderId, setRiderId] = useState('R06');
  const [area, setArea] = useState('Malviya Nagar');
  const [text, setText] = useState('');
  const [transcript, setTranscript] = useState<{ text: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [lateOpen, setLateOpen] = useState(false);
  const [deliveredOpen, setDeliveredOpen] = useState(false);
  const [deliveredId, setDeliveredId] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [pendingAudio, setPendingAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [canRecord, setCanRecord] = useState(
    typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia),
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handleAudioRef = useRef<(file: File) => Promise<void>>(async () => undefined);

  const rider = riders.find((r) => r.id === riderId) || riders[0];

  useEffect(() => {
    if (!rider) return;
    setRiderId(rider.id);
    if (!rider.areas.includes(area)) setArea(rider.areas[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riders.length]);

  useEffect(() => {
    if (!rider) return;
    if (!rider.areas.includes(area)) setArea(rider.areas[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riderId]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const submit = useCallback(
    async (noteText: string, transcriptSource?: string) => {
      if (!rider) return;
      if (offline.offline) {
        setError('No data right now. Send this as an SMS to the hub.');
        return;
      }
      const clean = noteText.trim();
      if (!clean) {
        setError('Type a note or tap a chip first.');
        return;
      }
      setBusy(true);
      setError(null);
      setHint(null);
      try {
        const result = await processRiderNote(engine, {
          riderId: rider.id,
          rawText: clean,
          transcriptSource,
        });
        if (result.ignored || !result.event) {
          setHint(result.message || 'Couldn’t understand that note. Tap a chip or type an area and a delay.');
          return;
        }
        const affected = result.affectedShipments.length;
        const drafts = result.drafts.length;
        if (affected === 0) {
          setHint(
            result.event.parsed.areaUnknown
              ? 'That area is outside this rider’s city. Pick one of their areas below.'
              : 'No pending stops matched. Add a shipment ID or pick another area.',
          );
        } else {
          toast(`${affected} customer${affected === 1 ? '' : 's'} affected · ${drafts} draft${drafts === 1 ? '' : 's'} ready`);
        }
        setText('');
        onProcessed?.(result.event.id);
        if (!embedded && typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel('swiftroute-sync');
          channel.postMessage({ type: 'rider-note', riderId: rider.id, eventId: result.event.id });
          channel.close();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not process that note.');
      } finally {
        setBusy(false);
      }
    },
    [rider, offline.offline, engine, toast, onProcessed, embedded],
  );

  const handleAudioFile = useCallback(
    async (file: File) => {
      setError(null);
      setHint(null);
      if (file.size < 1000) {
        setError('Recording was too short. Please speak for at least 1-2 seconds.');
        return;
      }
      if (file.size > 1_000_000) {
        setError('Audio must be under 1 MB. WhatsApp voice notes are usually smaller.');
        return;
      }
      const duration = await audioDuration(file);
      if (duration !== null && duration > 30) {
        setError('Audio must be 30 seconds or shorter.');
        return;
      }
      if (offline.offline) {
        setPendingAudio(file);
        setError('Voice needs internet. This file is kept on this device and will transcribe when the connection returns.');
        return;
      }
      setBusy(true);
      try {
        const result = await transcribeFile(file);
        if (!result.text.trim()) {
          setError('Couldn’t understand that audio. Tap a chip or type the note.');
          return;
        }
        setTranscript({ text: result.text.trim(), source: 'Whisper' });
        setText(result.text.trim());
        await submit(result.text.trim(), 'Whisper transcript');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not transcribe that audio.');
      } finally {
        setBusy(false);
      }
    },
    [offline.offline, submit],
  );

  handleAudioRef.current = handleAudioFile;

  useEffect(() => {
    if (!offline.offline && pendingAudio) {
      const file = pendingAudio;
      setPendingAudio(null);
      void handleAudioRef.current(file);
    }
  }, [offline.offline, pendingAudio]);

  useEffect(() => {
    if (offline.offline) return;
    let cancelled = false;
    void flushPendingNotes(engine, (result, id) => {
      if (cancelled) return;
      toast(`${id}: ${result.affectedShipments.length} customers synced from the offline queue`);
    }).then((count) => {
      if (!cancelled && count > 0) onProcessed?.();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline.offline]);

  const playClip = (clip: VoiceClip) => {
    audioRef.current?.pause();
    if (playingId === clip.id) {
      setPlayingId(null);
      return;
    }
    const audio = new Audio(clip.audio);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => {
      setPlayingId(null);
      setError('Could not play the bundled clip. Process it anyway — it has a cached transcript.');
    };
    void audio.play();
    setPlayingId(clip.id);
  };

  const processClip = async (clip: VoiceClip) => {
    if (offline.offline) {
      setError('Voice needs internet. Tap a chip, or send an SMS to the hub.');
      return;
    }
    setBusy(true);
    setError(null);
    setHint(null);
    try {
      const response = await fetch(clip.audio);
      const blob = await response.blob();
      const file = new File([blob], `${clip.id}.m4a`, { type: 'audio/mp4' });
      const result = await transcribeFile(file);
      if (!result.text.trim()) throw new Error('Empty transcript');
      setTranscript({ text: result.text.trim(), source: 'Whisper' });
      setText(result.text.trim());
      await submit(result.text.trim(), 'Whisper transcript');
    } catch {
      setTranscript({ text: clip.transcript, source: 'cached transcript' });
      setText(clip.transcript);
      toast('Speech-to-text unavailable. Using the saved transcript.');
      await submit(clip.transcript, 'cached transcript');
    } finally {
      setBusy(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], 'recording.webm', { type: blob.type || 'audio/webm' });
        await handleAudioRef.current(file);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setError(null);
    } catch {
      setCanRecord(false);
      setError('Microphone permission denied. The clips and upload still work.');
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const chooseChip = async (chip: string) => {
    if (!rider) return;
    if (chip === 'late') {
      setLateOpen(true);
      return;
    }
    if (chip === 'delivered') {
      setDeliveredOpen(true);
      return;
    }
    const textByChip: Record<string, string> = {
      vehicle: `Bike puncture ho gayi, ${area} mein 1 ghanta late.`,
      road: `Rasta band hai ${area} mein, 1 ghanta late.`,
      unreachable: `Customer not answering in ${area}, phone switched off.`,
      address: `Address not found in ${area}, ghar nahi mila.`,
    };
    const note = textByChip[chip];
    if (note) {
      setText(note);
      await submit(note);
    }
  };

  const smsText = useMemo(() => {
    if (!rider) return '';
    const first = rider.name.split(' ')[0];
    const body = text.trim() || `${area} | 60 mins late`;
    return `SR HUB: ${rider.id} ${first} | ${body}`;
  }, [rider, text, area]);

  const segments = smsSegments(smsText);
  const hubDigits = HUB_PHONE.replace(/\D/g, '');

  if (!rider) {
    return (
      <div className="rider-phone">
        <div className="skeleton" style={{ height: 16, width: '60%', marginBottom: 12 }} />
        <div className="skeleton" style={{ height: 44, width: '100%' }} />
      </div>
    );
  }

  return (
    <div className={embedded ? 'rider-phone' : 'rider-page-inner'}>
      {!embedded && (
        <>
          <div style={{ marginBottom: 12 }}>
            <Link to="/" className="btn btn-sm btn-ghost" style={{ gap: 6, display: 'inline-flex' }}>
              <ArrowLeft size={14} strokeWidth={1.5} />
              Back to Desk
            </Link>
          </div>
          <h1 className="rider-title">Rider phone</h1>
          <p className="rider-sub">No login, no install. This is what a rider sees on their phone.</p>
        </>
      )}

      <div className="field" style={{ marginBottom: 12 }}>
        <label className="field-label" htmlFor="rider-select">
          I am
        </label>
        <select
          id="rider-select"
          className="select"
          value={rider.id}
          onChange={(event) => {
            setRiderId(event.target.value);
            setTranscript(null);
            setText('');
            setHint(null);
            setError(null);
          }}
        >
          {riders.map((item) => (
            <option key={item.id} value={item.id}>
              {item.id} · {item.name} ({item.cityId === 'DEL' ? 'Delhi' : item.cityId === 'JPR' ? 'Jaipur' : 'Lucknow'})
            </option>
          ))}
        </select>
      </div>

      <div className="field" style={{ marginBottom: 14 }}>
        <label className="field-label" htmlFor="area-select">
          Area
        </label>
        <select id="area-select" className="select" value={area} onChange={(event) => setArea(event.target.value)}>
          {rider.areas.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      {offline.offline && (
        <div className="offline-banner" role="status">
          <strong>No data: send by SMS.</strong> The hub can’t receive app messages right now. Your note goes out over the
          normal phone network.
        </div>
      )}

      {!offline.offline && (
        <section className="rider-section">
          <h2 className="rider-section-title">
            Voice note <span className="source-tag">Voice → text</span>
          </h2>
          {VOICE_CLIPS.map((clip) => {
            const clipRider = riders.find((r) => r.id === clip.riderId);
            return (
              <div className="voice-clip" key={clip.id}>
                <button
                  type="button"
                  className="voice-play"
                  onClick={() => playClip(clip)}
                  aria-label={playingId === clip.id ? `Pause ${clip.label}` : `Play ${clip.label}`}
                >
                  {playingId === clip.id ? <Pause size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
                </button>
                <div className="voice-clip-label">
                  {clipRider?.name.split(' ')[0] || clip.label.split(':')[0]}: {clip.label.split(': ')[1]}
                  <div style={{ color: 'var(--text-3)', fontSize: 11 }}>{clip.transcript}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void processClip(clip)}
                  disabled={busy}
                >
                  Process
                </button>
              </div>
            );
          })}

          <div className="rider-actions">
            <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()} disabled={busy}>
              <Upload size={14} strokeWidth={1.5} /> Upload voice note
            </button>
            {canRecord && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => (recording ? stopRecording() : void startRecording())}
                disabled={busy}
              >
                {recording ? <Pause size={14} strokeWidth={1.5} /> : <Mic size={14} strokeWidth={1.5} />}
                {recording ? 'Stop recording' : 'Record'}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".ogg,.opus,.m4a,.mp3,.wav,.webm,audio/*"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void handleAudioRef.current(file);
              }}
            />
          </div>
          {pendingAudio && (
            <div className="empty" style={{ padding: '8px 0', fontSize: 12 }}>
              {pendingAudio.name} is waiting for a connection.
            </div>
          )}
        </section>
      )}

      <section className="rider-section">
        <h2 className="rider-section-title">Quick note</h2>
        <div className="chip-grid">
          <button type="button" className="quick-chip" onClick={() => void chooseChip('late')} disabled={busy}>
            Running late
          </button>
          <button type="button" className="quick-chip" onClick={() => void chooseChip('vehicle')} disabled={busy}>
            Vehicle issue
          </button>
          <button type="button" className="quick-chip" onClick={() => void chooseChip('road')} disabled={busy}>
            Road blocked
          </button>
          <button type="button" className="quick-chip" onClick={() => void chooseChip('unreachable')} disabled={busy}>
            Customer not answering
          </button>
          <button type="button" className="quick-chip" onClick={() => void chooseChip('address')} disabled={busy}>
            Address not found
          </button>
          <button type="button" className="quick-chip" onClick={() => void chooseChip('delivered')} disabled={busy}>
            Delivered
          </button>
        </div>

        {lateOpen && (
          <div className="area-chips" style={{ marginTop: 10 }}>
            <span style={{ fontSize: 12, color: 'var(--text-2)', width: '100%' }}>How late?</span>
            {[
              ['30 min', 30],
              ['1 hr', 60],
              ['2 hr', 120],
            ].map(([label, minutes]) => (
              <button
                key={String(minutes)}
                type="button"
                className="area-chip"
                onClick={() => {
                  setLateOpen(false);
                  const note = `Traffic hai, ${area} wale ${label} late.`;
                  setText(note);
                  void submit(note);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {deliveredOpen && (
          <div style={{ marginTop: 10 }}>
            <label className="field-label" htmlFor="delivered-id">
              Which shipment?
            </label>
            <div className="composer-row" style={{ marginTop: 6 }}>
              <input
                id="delivered-id"
                className="input"
                placeholder="SR-JPR-0412"
                value={deliveredId}
                onChange={(event) => setDeliveredId(event.target.value)}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const id = deliveredId.trim();
                  if (!id) return;
                  setDeliveredOpen(false);
                  const note = `Delivered ${id}`;
                  setText(note);
                  void submit(note);
                }}
              >
                Mark delivered
              </button>
            </div>
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          <label className="field-label" htmlFor="rider-note">
            Or type it
          </label>
          <textarea
            id="rider-note"
            className="textarea rider-textarea"
            placeholder="Jaise: traffic hai, 1 ghanta late"
            value={text}
            onChange={(event) => setText(event.target.value)}
            style={{ marginTop: 6 }}
          />
          <div className="rider-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void submit(text)}
              disabled={busy || !text.trim()}
            >
              {busy ? 'Processing…' : 'Process note'}
              {!busy && <ArrowRight size={14} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {error && (
          <div className="empty" style={{ color: 'var(--danger)', padding: '10px 0 0', fontSize: 12 }} role="alert">
            <AlertTriangle size={13} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            {error}
          </div>
        )}
        {hint && (
          <div className="empty" style={{ padding: '10px 0 0', fontSize: 12 }} role="status">
            {hint}
          </div>
        )}

        {transcript && (
          <div className="transcript-box">
            <div className="transcript-head">
              <span>Transcript</span>
              <span className="chip chip-info">{transcript.source}</span>
              <span className="panel-head-spacer" />
              <LangBadge lang={rider.cityId === 'LKO' ? 'hinglish' : 'hinglish'} />
            </div>
            <textarea
              className="textarea"
              value={transcript.text}
              onChange={(event) => setTranscript({ ...transcript, text: event.target.value })}
              aria-label="Editable transcript"
            />
            <div className="rider-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void submit(transcript.text, transcript.source)}
                disabled={busy}
              >
                Reprocess edited transcript
              </button>
            </div>
          </div>
        )}
      </section>

      {offline.offline && (
        <section className="rider-section">
          <h2 className="rider-section-title">No data: send by SMS</h2>
          <div className="sms-composer">
            <div className="sms-mono">{smsText}</div>
            <div style={{ color: 'var(--text-3)', fontSize: 11, marginTop: 6 }}>
              {segments.segments} SMS segment{segments.segments === 1 ? '' : 's'} · works without mobile data
            </div>
            <div className="rider-actions">
              <a className="btn btn-sm" href={`sms:${hubDigits}?body=${encodeURIComponent(smsText)}`}>
                <Send size={13} strokeWidth={1.5} /> Open SMS app
              </a>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  sendSmsToHub(smsText);
                  toast('Hub phone received the SMS. It is waiting in the Desk’s log box.');
                }}
              >
                Simulate: hub received SMS
              </button>
            </div>
            <div style={{ marginTop: 12 }}>
              <QrImage text={`SMSTO:${hubDigits}:${smsText}`} />
              <div style={{ color: 'var(--text-3)', fontSize: 11, marginTop: 6 }}>
                Scan with any phone to open a pre-filled SMS. The number is a demo number.
              </div>
            </div>
            <div className="rider-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  savePendingNote({ riderId: rider.id, text: text.trim() || `${area} 60 mins late` });
                  toast('Saved on this phone. It will sync when the connection returns.');
                }}
              >
                <Check size={13} strokeWidth={1.5} /> Keep for reconnect
              </button>
            </div>
          </div>
        </section>
      )}

      {!embedded && (
        <div style={{ marginTop: 18, fontSize: 12, color: 'var(--text-3)' }}>
          <a href="/">← Back to the Desk</a>
          <span style={{ margin: '0 8px' }}>·</span>
          <a href="/how-it-works">How it works</a>
        </div>
      )}
      {embedded && (
        <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
          <a className="btn btn-sm" href="/rider" target="_blank" rel="noreferrer">
            Open in a new tab <ExternalLink size={13} strokeWidth={1.5} />
          </a>
          {onClose && (
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      )}
    </div>
  );
}
