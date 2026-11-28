import { useEffect, useState } from 'react';
import { ClipboardPaste, MessageSquarePlus } from 'lucide-react';
import type { EventRecord, Rider } from '../data/types';
import type { EngineDeps } from '../engine/types';
import { formatRelative } from '../lib/time';
import { readHubSms, subscribeHubSms } from '../offline/pendingNotes';
import { SourceTag, riderNoteLabel } from './bits';
import { SmsLogBox } from './SmsLogBox';

interface ExceptionsPanelProps {
  events: EventRecord[];
  riders: Rider[];
  riderById: Map<string, Rider>;
  selectedEventId: string | null;
  onSelect: (id: string) => void;
  onReview: (id: string) => void;
  onPaste: () => void;
  engine: EngineDeps;
  offline: boolean;
  onProcessed: (eventId?: string) => void;
  now: Date;
}

export function ExceptionsPanel({
  events,
  riders,
  riderById,
  selectedEventId,
  onSelect,
  onReview,
  onPaste,
  engine,
  offline,
  onProcessed,
  now,
}: ExceptionsPanelProps) {
  const [showLogForm, setShowLogForm] = useState(() => Boolean(readHubSms()));

  useEffect(() => {
    return subscribeHubSms(() => {
      setShowLogForm(true);
    });
  }, []);

  return (
    <>
      <div className="panel-head">
        <h2 className="panel-title">1. Exceptions</h2>
        <span className="panel-sub">{events.length}</span>
        <div className="panel-head-spacer" />
        <button
          type="button"
          className={`btn btn-sm ${showLogForm ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setShowLogForm(!showLogForm)}
          title="Log an SMS or phone call from a rider"
        >
          <MessageSquarePlus size={13} strokeWidth={1.5} />
          {showLogForm ? 'Close' : '+ Log SMS'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onPaste}
          title="Paste from WhatsApp group"
        >
          <ClipboardPaste size={13} strokeWidth={1.5} />
          WhatsApp
        </button>
      </div>

      {showLogForm && (
        <div className="exceptions-tools">
          <SmsLogBox
            riders={riders}
            engine={engine}
            offline={offline}
            onProcessed={(id) => {
              setShowLogForm(false);
              onProcessed(id);
            }}
          />
        </div>
      )}

      <div className="panel-body" aria-live="polite">
        {events.map((event) => {
          const rider = riderById.get(event.riderId);
          const selected = event.id === selectedEventId;
          return (
            <div
              key={event.id}
              className={`exception-card ${selected ? 'is-selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onClick={() => {
                onSelect(event.id);
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  onReview(event.id);
                }
              }}
              onKeyDown={(keyEvent) => {
                if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                  keyEvent.preventDefault();
                  onSelect(event.id);
                }
              }}
            >
              <div className="exception-top">
                <span className="exception-type">
                  {riderNoteLabel(event.parsed.type)}
                  {event.parsed.delayMin > 0 ? ` · ${event.parsed.delayMin}m` : ''}
                </span>
                {event.parsed.needsHuman && <span className="chip chip-danger">Review</span>}
                {event.parsed.areaUnknown && <span className="chip chip-danger">Unknown area</span>}
                <div className="panel-head-spacer" />
                <span className="panel-sub">{formatRelative(new Date(event.createdAt), now)}</span>
              </div>
              <div className="exception-raw">{event.rawText}</div>
              <div className="exception-meta">
                <span className="panel-sub">
                  {rider ? `${rider.id} ${rider.name.split(' ')[0]}` : 'Rider'} · {event.parsed.area || 'All stops'} ·{' '}
                  {event.affectedShipmentIds.length} customer{event.affectedShipmentIds.length === 1 ? '' : 's'}
                </span>
                <div className="panel-head-spacer" />
                <SourceTag source={event.source} />
                <details className="details" onClick={(clickEvent) => clickEvent.stopPropagation()}>
                  <summary>Why?</summary>
                  <div className="details-body">
                    <ul>
                      <li>
                        Type: <span className="mono">{event.parsed.type}</span>
                      </li>
                      <li>
                        Area: <span className="mono">{event.parsed.area || 'all pending stops'}</span>
                        {event.parsed.areaCityId ? ` (${event.parsed.areaCityId})` : ''}
                      </li>
                      <li>
                        Delay: <span className="mono">{event.parsed.delayMin} min</span>
                      </li>
                      <li>
                        Confidence: <span className="mono">{event.parsed.confidence.toFixed(2)}</span>
                      </li>
                      {event.parsed.defaultsUsed.map((line, index) => (
                        <li key={`${line}-${index}`}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>
            </div>
          );
        })}
        {!events.length && (
          <div className="empty">
            <div className="empty-title">No exceptions right now.</div>
            Open the rider phone and process Ravi&apos;s voice note, or log an SMS.
          </div>
        )}
      </div>
    </>
  );
}
