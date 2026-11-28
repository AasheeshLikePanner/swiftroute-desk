import { appNow } from '../lib/clock';
import { useMemo, useState } from 'react';
import { ClipboardList, Copy, Download, QrCode, RefreshCw, Send } from 'lucide-react';
import type { Message, MessageStatus } from '../data/types';
import { copyText } from '../lib/clipboard';
import { exportOutboxCsv, downloadFile } from '../lib/csv';
import { formatRelative } from '../lib/time';
import { useMaps, useMessages, useNow, useRepo } from './hooks';
import { useOfflineStatus } from '../offline/status';
import { copyAllText, flushQueue } from '../offline/outbox';
import { useToast } from './Toast';
import { LangBadge, SourceTag, messageStatusClass, messageStatusLabel } from './bits';

type Filter = 'all' | MessageStatus;

interface OutboxPanelProps {
  onApprove: (ids: string[]) => Promise<void>;
  onQr: (message: Message) => void;
}

export function OutboxPanel({ onApprove, onQr }: OutboxPanelProps) {
  const messages = useMessages();
  const { customerById } = useMaps();
  const repo = useRepo();
  const offline = useOfflineStatus();
  const toast = useToast();
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [flushing, setFlushing] = useState(false);

  const outbound = useMemo(
    () =>
      messages
        .filter((message) => message.direction === 'out')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [messages],
  );

  const counts = useMemo(() => {
    const map = new Map<Filter, number>([['all', outbound.length]]);
    for (const message of outbound) {
      map.set(message.status, (map.get(message.status) || 0) + 1);
    }
    return map;
  }, [outbound]);

  const rows = filter === 'all' ? outbound : outbound.filter((message) => message.status === filter);
  const queued = outbound.filter((message) => message.status === 'queued');

  const copyAllQueued = async () => {
    if (!queued.length) return;
    const customers = [...customerById.values()].map((customer) => ({ id: customer.id, phone: customer.phone }));
    const ok = await copyText(copyAllText(queued, customers));
    toast(ok ? `${queued.length} queued message${queued.length === 1 ? '' : 's'} copied` : 'Could not copy');
  };

  const flush = async () => {
    setFlushing(true);
    try {
      const count = await flushQueue(repo, { offline: offline.offline, now: appNow() });
      toast(count ? `${count} queued message${count === 1 ? '' : 's'} sent` : 'Nothing queued to send');
    } finally {
      setFlushing(false);
    }
  };

  const filters: Filter[] = ['all', 'draft', 'approved', 'queued', 'sent', 'skipped'];

  return (
    <div className="page-panel">
      <div className="toolbar">
        <div>
          <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardList size={15} strokeWidth={1.5} aria-hidden="true" />
            Outbox
          </h2>
          <p className="panel-sub" style={{ margin: '2px 0 0' }}>
            {counts.get('sent') || 0} sent · {counts.get('queued') || 0} queued · {counts.get('draft') || 0} draft
          </p>
        </div>
        <div className="panel-head-spacer" />
        <label className="sr-only" htmlFor="outbox-filter">
          Filter by status
        </label>
        <select
          id="outbox-filter"
          className="select"
          value={filter}
          onChange={(event) => setFilter(event.target.value as Filter)}
        >
          {filters.map((value) => (
            <option key={value} value={value}>
              {value === 'all' ? 'All statuses' : messageStatusLabel(value)} ({counts.get(value) || 0})
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-sm" onClick={() => void copyAllQueued()} disabled={!queued.length}>
          <Copy size={13} strokeWidth={1.5} />
          Copy all queued
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => {
            if (!outbound.length) {
              toast('No messages to export');
              return;
            }
            const csv = exportOutboxCsv(outbound, customerById);
            const dateStr = appNow().toISOString().slice(0, 10);
            downloadFile(`swiftroute-outbox-${dateStr}.csv`, csv);
            toast(`Exported ${outbound.length} outbox messages as CSV`);
          }}
          disabled={!outbound.length}
          title="Export outbox messages as CSV for bulk SMS or analytics"
        >
          <Download size={13} strokeWidth={1.5} />
          Export CSV
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void flush()}
          disabled={offline.offline || !queued.length || flushing}
          title={offline.offline ? 'Turn the outage off first' : 'Flush queued messages'}
        >
          <RefreshCw size={13} strokeWidth={1.5} />
          {flushing ? 'Flushing…' : 'Flush queue'}
        </button>
      </div>

      <p className="panel-sub" style={{ padding: '10px 16px 0', margin: 0 }}>
        Demo: in production this goes out through an SMS gateway or the WhatsApp Business API. The SMS QR is real.
      </p>

      <div style={{ marginTop: 8 }}>
        {rows.map((message) => {
          const customer = message.customerId ? customerById.get(message.customerId) : undefined;
          return (
            <div className="outbox-row" key={message.id}>
              <div>
                <div className="draft-name">{customer?.name || 'Unknown customer'}</div>
                <div className="draft-ids mono">{message.shipmentIds.join(', ') || '—'}</div>
                <div className="outbox-meta">
                  <LangBadge lang={message.lang} />
                  <SourceTag source={message.source} offline={message.offline} />
                  <span>{formatRelative(new Date(message.createdAt), now)}</span>
                </div>
              </div>
              <div>
                <p className="outbox-text">{message.text}</p>
                {message.gloss && <div className="gloss">{message.gloss}</div>}
                {message.needsHuman && (
                  <div className="chips" style={{ marginTop: 6 }}>
                    <span className="chip chip-danger">Needs human</span>
                  </div>
                )}
              </div>
              <div>
                <div className={messageStatusClass(message.status)}>{messageStatusLabel(message.status)}</div>
                <div className="outbox-actions">
                  {message.status === 'queued' && (
                    <>
                      <button type="button" className="btn btn-sm" onClick={() => onQr(message)}>
                        <QrCode size={13} strokeWidth={1.5} />
                        Send from phone
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={async () => {
                          const ok = await copyText(message.text);
                          toast(ok ? 'Message copied' : 'Could not copy');
                        }}
                      >
                        <Copy size={13} strokeWidth={1.5} />
                        Copy
                      </button>
                    </>
                  )}
                  {(message.status === 'draft' || message.status === 'approved') && (
                    <button type="button" className="btn btn-sm" onClick={() => void onApprove([message.id])}>
                      <Send size={13} strokeWidth={1.5} />
                      {message.status === 'draft' ? 'Approve & send' : 'Send'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {!rows.length && (
          <div className="empty">
            <div className="empty-title">No messages with this status.</div>
            Drafts appear here after a rider note or customer message.
          </div>
        )}
      </div>
    </div>
  );
}
