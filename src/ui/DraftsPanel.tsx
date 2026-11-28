import { useMemo } from 'react';
import { CheckCheck, MessageSquareText, SkipForward } from 'lucide-react';
import type { Customer, EventRecord, Message, Rider } from '../data/types';
import { formatRelative } from '../lib/time';
import { smsSegments } from '../rules/templates';
import {
  LangBadge,
  messageStatusClass,
  messageStatusLabel,
  riderNoteLabel,
} from './bits';

interface DraftsPanelProps {
  event: EventRecord | null;
  drafts: Message[];
  customers: Map<string, Customer>;
  rider?: Rider;
  edits: Record<string, string>;
  onEdit: (id: string, text: string) => void;
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
  onApprove: (ids: string[]) => Promise<void>;
  onSkip: (ids: string[]) => void;
  now: Date;
  offline: boolean;
}

export function DraftsPanel({
  event,
  drafts,
  customers,
  rider,
  edits,
  onEdit,
  selected,
  onSelectedChange,
  onApprove,
  onSkip,
  now,
  offline,
}: DraftsPanelProps) {
  const actionable = useMemo(
    () => drafts.filter((message) => message.status === 'draft' || message.status === 'approved'),
    [drafts],
  );
  const selectedActionable = actionable.filter((message) => selected.has(message.id));
  const allSelected = actionable.length > 0 && actionable.every((message) => selected.has(message.id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectedChange(next);
  };

  if (!event) {
    return (
      <>
        <div className="panel-head">
          <h2 className="panel-title">2. Drafts</h2>
        </div>
        <div className="empty">
          <div className="empty-title">Nothing selected.</div>
          Pick an exception on the left, or log a rider SMS. Drafts appear here with an English gloss and a “Why?”
          panel.
        </div>
      </>
    );
  }

  return (
    <>
      <div className="panel-head">
        <div style={{ minWidth: 0 }}>
          <h2 className="panel-title">
            2. {riderNoteLabel(event.parsed.type)}
            {event.parsed.delayMin ? ` · ${event.parsed.delayMin} min` : ''}
          </h2>
          <div className="panel-sub">
            {event.parsed.area || 'All pending stops'}
            {rider ? ` · ${rider.id} ${rider.name.split(' ')[0]}` : ''} · {drafts.length} draft
            {drafts.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="panel-head-spacer" />
        <span className="source-tag">{formatRelative(new Date(event.createdAt), now)}</span>
      </div>

      <div className="drafts-toolbar">
        <label className="checkbox-label">
          <input
            type="checkbox"
            className="checkbox"
            checked={allSelected}
            onChange={() => onSelectedChange(allSelected ? new Set() : new Set(actionable.map((message) => message.id)))}
            aria-label="Select all drafts"
          />
          Select all
        </label>
        <div className="panel-head-spacer" />
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => onSkip(selectedActionable.map((message) => message.id))}
          disabled={!selectedActionable.length}
        >
          <SkipForward size={13} strokeWidth={1.5} />
          Skip selected
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void onApprove(selectedActionable.map((message) => message.id))}
          disabled={!selectedActionable.length}
        >
          <CheckCheck size={13} strokeWidth={1.5} />
          Approve selected
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => void onApprove(actionable.map((message) => message.id))}
          disabled={!actionable.length}
        >
          Approve all{actionable.length > 0 ? ` (${actionable.length})` : ''}
        </button>
      </div>

      <div className="panel-body" aria-live="polite">
        {drafts.map((message) => {
          const customer = message.customerId ? customers.get(message.customerId) : undefined;
          const editable = message.status === 'draft' || message.status === 'approved';
          const value = edits[message.id] ?? message.text;
          const segments = smsSegments(value);
          return (
            <div className="draft-row" key={message.id}>
              <div className="draft-head">
                {editable && (
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={selected.has(message.id)}
                    onChange={() => toggle(message.id)}
                    aria-label={`Select draft for ${customer?.name || 'customer'}`}
                    style={{ marginTop: 3 }}
                  />
                )}
                <div className="draft-person">
                  <div className="draft-name">{customer?.name || 'Unknown customer'}</div>
                  <div className="draft-ids">{message.shipmentIds.join(', ') || '—'}</div>
                </div>
                <LangBadge lang={message.lang} />
                <span className={messageStatusClass(message.status)}>{messageStatusLabel(message.status)}</span>
              </div>

              {editable ? (
                <textarea
                  className="draft-text"
                  aria-label={`Message for ${customer?.name || 'customer'}`}
                  value={value}
                  onChange={(event) => onEdit(message.id, event.target.value)}
                />
              ) : (
                <p className="reply-text">{message.text}</p>
              )}
              {message.gloss && <div className="gloss">{message.gloss}</div>}

              <div className="draft-foot">
                {message.needsHuman && <span className="chip chip-danger">Needs human</span>}
                {message.edited && <span className="chip chip-info">Edited</span>}
                {offline && message.status === 'draft' && <span className="chip chip-warn">Offline</span>}
                {segments.segments > 1 && (
                  <span className="chip" title="One SMS holds 160 English letters or 70 Hindi letters. Longer messages are split into parts, and each part is billed as one SMS.">
                    {segments.segments} SMS parts
                  </span>
                )}
                <div className="panel-head-spacer" />
                {editable && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onSkip([message.id])}
                  >
                    Skip
                  </button>
                )}
                {message.status === 'skipped' && message.reason && (
                  <span className="panel-sub">{message.reason}</span>
                )}
              </div>

              {(message.why?.length || message.guardResult) && (
                <details className="details">
                  <summary>Why?</summary>
                  <div className="details-body">
                    <ul>
                      {message.why?.map((line, index) => (
                        <li key={`${line}-${index}`}>{line}</li>
                      ))}
                    </ul>
                    {message.guardResult && (
                      <div className={message.guardResult.includes('rejected') ? 'guard-bad' : 'guard-ok'}>
                        {message.guardResult}
                      </div>
                    )}
                    {message.reason && <div style={{ marginTop: 4 }}>Reason: {message.reason}</div>}
                  </div>
                </details>
              )}
            </div>
          );
        })}
        {!drafts.length && (
          <div className="empty">
            <div className="empty-title">No drafts for this event.</div>
            The customers may already be delivered or messaged. Try another exception.
          </div>
        )}
        {!drafts.length && event.affectedShipmentIds.length > 0 && (
          <div className="empty" style={{ paddingTop: 0 }}>
            <MessageSquareText size={14} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            {event.affectedShipmentIds.length} affected shipment
            {event.affectedShipmentIds.length === 1 ? '' : 's'} were matched.
          </div>
        )}
      </div>
    </>
  );
}
