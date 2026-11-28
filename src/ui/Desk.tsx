import { appNow } from '../lib/clock';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, LayoutList, ShieldAlert, X } from 'lucide-react';
import type { Message } from '../data/types';
import { getDb, isMemoryFallback, resetDb, setMeta } from '../data/db';
import { clearHubSms, clearPendingNotes } from '../offline/pendingNotes';
import { useEngine, useCustomers, useEvents, useMaps, useMessages, useMeta, useNow, useRepo, useRiders, useShipments, useStats } from './hooks';
import { useOfflineStatus } from '../offline/status';
import { flushQueue, markApproved, restoreMessages, sendApproved, skipMessages, snapshotMessages, updateMessageText } from '../offline/outbox';
import { flushPendingNotes } from '../offline/pendingFlush';
import { copyText } from '../lib/clipboard';
import { smsSegments } from '../rules/templates';
import { useToast } from './Toast';
import { TopBar, type CityFilter } from './TopBar';
import { StatsStrip } from './StatsStrip';
import { ExceptionsPanel } from './ExceptionsPanel';
import { DraftsPanel } from './DraftsPanel';
import { InboxPanel } from './InboxPanel';
import { OutboxPanel } from './OutboxPanel';
import { RiskList } from './RiskList';
import { WhatsAppPaste } from './WhatsAppPaste';
import { Tour } from './Tour';
import RiderPhone from './RiderPhone';
import { CsvImportModal } from './CsvImportModal';
import { Modal, QrImage } from './bits';

type View = 'desk' | 'outbox' | 'risk';
type MobilePanel = 'exceptions' | 'drafts' | 'inbox';

export default function Desk() {
  const events = useEvents();
  const messages = useMessages();
  const shipments = useShipments();
  const customers = useCustomers();
  const riders = useRiders();
  const stats = useStats();
  const repo = useRepo();
  const engine = useEngine();
  const maps = useMaps();
  const offline = useOfflineStatus();
  const toast = useToast();
  const now = useNow();
  const tourDismissed = useMeta<boolean>('tourDismissed', false);

  const [city, setCity] = useState<CityFilter>('ALL');
  const [view, setView] = useState<View>('desk');
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('exceptions');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedDraftIds, setSelectedDraftIds] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [qrId, setQrId] = useState<string | null>(null);
  const [tourForced, setTourForced] = useState(false);
  const [seedText, setSeedText] = useState<string | undefined>(undefined);
  const [seedVersion, setSeedVersion] = useState(0);
  const [resetting, setResetting] = useState(false);

  const showTour = tourForced || !tourDismissed;
  const memoryFallback = isMemoryFallback();

  const filteredEvents = useMemo(() => {
    return events
      .filter(
        (event) =>
          city === 'ALL' ||
          event.kind === 'confirmation' ||
          maps.riderById.get(event.riderId)?.cityId === city,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [events, city, maps.riderById]);

  useEffect(() => {
    if (!filteredEvents.length) {
      if (selectedEventId) setSelectedEventId(null);
      return;
    }
    if (!selectedEventId || !filteredEvents.some((event) => event.id === selectedEventId)) {
      setSelectedEventId(filteredEvents[0].id);
    }
  }, [filteredEvents, selectedEventId]);

  useEffect(() => {
    setSelectedDraftIds(new Set());
  }, [selectedEventId]);

  const selectedEvent = filteredEvents.find((event) => event.id === selectedEventId) || null;
  const eventDrafts = useMemo(
    () =>
      messages
        .filter((message) => message.direction === 'out' && message.eventId === selectedEventId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [messages, selectedEventId],
  );

  const inbound = useMemo(() => messages.filter((message) => message.direction === 'in'), [messages]);
  const queued = useMemo(() => messages.filter((message) => message.direction === 'out' && message.status === 'queued'), [messages]);
  const qrMessage = qrId ? messages.find((message) => message.id === qrId) || null : null;
  const qrIndex = qrMessage ? queued.findIndex((message) => message.id === qrMessage.id) : -1;

  const handleEdit = useCallback((id: string, text: string) => {
    setEdits((prev) => ({ ...prev, [id]: text }));
  }, []);

  const approveAndSend = useCallback(
    async (ids: string[]) => {
      const current = await repo.listMessages();
      const byId = new Map(current.map((message) => [message.id, message]));
      const target = ids.filter((id) => {
        const message = byId.get(id);
        return Boolean(message && (message.status === 'draft' || message.status === 'approved'));
      });
      if (!target.length) {
        toast('Nothing to send');
        return;
      }

      for (const id of target) {
        const value = edits[id];
        const message = byId.get(id);
        if (value !== undefined && message && value.trim() && value.trim() !== message.text) {
          await updateMessageText(repo, id, value.trim());
        }
      }

      const snapshots = await snapshotMessages(repo, target);
      await markApproved(repo, target);
      const result = await sendApproved(repo, target, { offline: offline.offline, now: appNow() });
      setSelectedDraftIds(new Set());

      if (result.skipped > 0) {
        toast(`${result.skipped} skipped: already delivered`);
      }
      if (offline.offline && result.queued > 0) {
        toast(`${result.queued} message${result.queued === 1 ? '' : 's'} queued — send from the Outbox`, {
          actionLabel: 'Outbox',
          onAction: () => setView('outbox'),
        });
      } else if (!offline.offline && result.sent > 0) {
        toast(`${result.sent} customer${result.sent === 1 ? '' : 's'} notified`, {
          actionLabel: 'Undo',
          onAction: () => {
            void (async () => {
              await restoreMessages(repo, snapshots);
              toast('Approval undone');
            })();
          },
        });
      }
    },
    [repo, edits, offline.offline, toast],
  );

  const skipDrafts = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      await skipMessages(repo, ids);
      setSelectedDraftIds(new Set());
      toast(`${ids.length} draft${ids.length === 1 ? '' : 's'} skipped`);
    },
    [repo, toast],
  );

  const resetDemo = async () => {
    setResetting(true);
    try {
      clearPendingNotes();
      clearHubSms();
      offline.setSimulated(false);
      await resetDb(getDb(), { keepTour: true });
      setSelectedEventId(null);
      setSelectedDraftIds(new Set());
      setEdits({});
      setCity('ALL');
      setView('desk');
      toast('Demo reset. Fresh synthetic data is ready.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not reset the demo');
    } finally {
      setResetting(false);
    }
  };

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('swiftroute-sync');
    channel.onmessage = (event: MessageEvent<{ type?: string; eventId?: string }>) => {
      if (event.data?.type !== 'rider-note') return;
      setView('desk');
      if (event.data.eventId) {
        setSelectedEventId(event.data.eventId);
        setMobilePanel('drafts');
      }
      toast('Rider note received from the other tab');
    };
    return () => channel.close();
  }, [toast]);

  const flushedOnStart = useRef(false);
  useEffect(() => {
    if (flushedOnStart.current || offline.offline) return;
    flushedOnStart.current = true;
    void flushQueue(repo, { offline: false, now: appNow() }).then((count) => {
      if (count) toast(`${count} queued message${count === 1 ? '' : 's'} sent on start`);
    });
  }, [offline.offline, repo, toast]);

  const wasOffline = useRef(offline.offline);
  useEffect(() => {
    if (wasOffline.current && !offline.offline) {
      void (async () => {
        const sent = await flushQueue(repo, { offline: false, now: appNow() });
        if (sent) toast(`${sent} queued message${sent === 1 ? '' : 's'} sent`);
        const synced = await flushPendingNotes(engine);
        if (synced) toast(`${synced} rider note${synced === 1 ? '' : 's'} synced from the offline queue`);
      })();
    }
    wasOffline.current = offline.offline;
  }, [offline.offline, repo, engine, toast]);

  const openRider = () => setDrawerOpen(true);
  const handleProcessed = (eventId?: string) => {
    setView('desk');
    if (eventId) {
      setSelectedEventId(eventId);
      setMobilePanel('drafts');
    }
  };

  const useCustomerSample = () => {
    setView('desk');
    setMobilePanel('inbox');
    setSeedText('SR-JPR-0412 kab aayega?');
    setSeedVersion((version) => version + 1);
  };

  const dismissTour = () => {
    setTourForced(false);
    void setMeta('tourDismissed', true);
  };

  const copyQrText = async () => {
    if (!qrMessage) return;
    const ok = await copyText(qrMessage.text);
    toast(ok ? 'Message copied' : 'Could not copy');
  };

  const qrCustomer = qrMessage?.customerId ? maps.customerById.get(qrMessage.customerId) : undefined;
  const qrDigits = (qrCustomer?.phone || '+91 90000 00000').replace(/\D/g, '');
  const qrText = qrMessage ? `SMSTO:${qrDigits}:${qrMessage.text}` : '';

  return (
    <div className="app-shell">
      <TopBar
        city={city}
        onCityChange={setCity}
        onReset={() => void resetDemo()}
        onOpenRider={openRider}
        onHelp={() => setTourForced(true)}
        onImportCsv={() => setCsvOpen(true)}
        busy={resetting}
        view={view}
        onViewChange={setView}
        queuedCount={stats.queued}
      />
      <StatsStrip stats={stats} />

      {memoryFallback && (
        <div className="banner banner-warn" role="status">
          Private mode: IndexedDB is unavailable, so data resets when you close this tab. The app still works.
        </div>
      )}
      {offline.offline && (
        <div className="banner banner-warn" role="status">
          <strong>{offline.simulated ? 'Simulated outage' : 'Offline'}:</strong> working from this device.{' '}
          {queued.length} message{queued.length === 1 ? '' : 's'} queued. Nothing is lost.
        </div>
      )}

      {showTour && (
        <Tour
          offline={offline.offline}
          onOpenRider={openRider}
          onUseCustomerSample={useCustomerSample}
          onToggleOutage={() => offline.setSimulated(!offline.simulated)}
          onOpenHowItWorks={() => window.open('/how-it-works', '_blank', 'noopener')}
          onDismiss={dismissTour}
        />
      )}

      {view === 'desk' && (
        <>
          <div className="mobile-tabs" role="tablist" aria-label="Desk panels">
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === 'exceptions'}
              className={`view-tab ${mobilePanel === 'exceptions' ? 'is-active' : ''}`}
              onClick={() => setMobilePanel('exceptions')}
            >
              Exceptions <span className="count">{filteredEvents.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === 'drafts'}
              className={`view-tab ${mobilePanel === 'drafts' ? 'is-active' : ''}`}
              onClick={() => setMobilePanel('drafts')}
            >
              Drafts <span className="count">{eventDrafts.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePanel === 'inbox'}
              className={`view-tab ${mobilePanel === 'inbox' ? 'is-active' : ''}`}
              onClick={() => setMobilePanel('inbox')}
            >
              Inbox <span className="count">{inbound.length}</span>
            </button>
          </div>

          <div className="desk-grid">
            <section className={`panel ${mobilePanel === 'exceptions' ? 'is-active' : ''}`} aria-label="Exceptions">
              <ExceptionsPanel
                events={filteredEvents}
                riders={riders}
                riderById={maps.riderById}
                selectedEventId={selectedEventId}
                onSelect={setSelectedEventId}
                onReview={(id) => {
                  setSelectedEventId(id);
                  setMobilePanel('drafts');
                }}
                onPaste={() => setPasteOpen(true)}
                engine={engine}
                offline={offline.offline}
                onProcessed={handleProcessed}
                now={now}
              />
            </section>

            <section className={`panel ${mobilePanel === 'drafts' ? 'is-active' : ''}`} aria-label="Drafts">
              <DraftsPanel
                event={selectedEvent}
                drafts={eventDrafts}
                customers={maps.customerById}
                rider={selectedEvent ? maps.riderById.get(selectedEvent.riderId) : undefined}
                edits={edits}
                onEdit={handleEdit}
                selected={selectedDraftIds}
                onSelectedChange={setSelectedDraftIds}
                onApprove={approveAndSend}
                onSkip={(ids) => void skipDrafts(ids)}
                now={now}
                offline={offline.offline}
              />
            </section>

            <section className={`panel ${mobilePanel === 'inbox' ? 'is-active' : ''}`} aria-label="Inbox">
              <InboxPanel
                edits={edits}
                onEdit={handleEdit}
                onApprove={approveAndSend}
                seedText={seedText}
                seedVersion={seedVersion}
              />
            </section>
          </div>
        </>
      )}

      {view === 'outbox' && <OutboxPanel onApprove={approveAndSend} onQr={(message) => setQrId(message.id)} />}

      {view === 'risk' && (
        <RiskList
          city={city}
          onDone={(eventId) => {
            setSelectedEventId(eventId);
            setView('desk');
            setMobilePanel('drafts');
          }}
        />
      )}

      {pasteOpen && (
        <WhatsAppPaste
          riders={riders}
          shipments={shipments}
          engine={engine}
          onClose={() => setPasteOpen(false)}
          onImported={handleProcessed}
        />
      )}

      <CsvImportModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
      />

      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Rider phone">
            <div className="drawer-head">
              <h2 className="modal-title">Rider phone</h2>
              <div className="panel-head-spacer" />
              <button
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close rider phone"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
            <div className="drawer-body">
              <div className="phone-frame">
                <RiderPhone embedded onClose={() => setDrawerOpen(false)} onProcessed={handleProcessed} />
              </div>
            </div>
          </aside>
        </>
      )}

      {qrMessage && (
        <Modal
          title="Send from phone"
          onClose={() => setQrId(null)}
          small
          footer={
            <>
              <span className="panel-sub">
                {qrIndex >= 0 ? `${qrIndex + 1} of ${queued.length} queued` : 'Queued message'}
              </span>
              <div className="modal-foot-spacer" />
              {qrIndex > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => setQrId(queued[qrIndex - 1].id)}>
                  Previous
                </button>
              )}
              {qrIndex >= 0 && qrIndex < queued.length - 1 && (
                <button type="button" className="btn btn-sm" onClick={() => setQrId(queued[qrIndex + 1].id)}>
                  Next
                </button>
              )}
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void copyQrText()}>
                Copy
              </button>
            </>
          }
        >
          <div className="qr-wrap">
            <QrImage text={qrText} />
            <div className="qr-details">
              <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                Scan with any phone to open the SMS app pre-filled. Works without mobile data.
              </div>
              <div className="sms-mono" style={{ marginTop: 8 }}>
                {qrCustomer?.phone || '+91 90000 00000'}
                {'\n'}
                {qrMessage.text}
              </div>
              <div style={{ color: 'var(--text-3)', fontSize: 11, marginTop: 6 }}>
                {smsSegments(qrMessage.text).segments} SMS segment
                {smsSegments(qrMessage.text).segments === 1 ? '' : 's'} · demo number
              </div>
              <a
                className="btn btn-sm"
                href={`sms:${qrDigits}?body=${encodeURIComponent(qrMessage.text)}`}
                style={{ marginTop: 10 }}
              >
                Open SMS app
              </a>
            </div>
          </div>
        </Modal>
      )}

      <footer className="desk-footer">
        <span>All data is synthetic. No login, no real messages are sent.</span>
        <div className="panel-head-spacer" />
        <Link to="/problem">The problem</Link>
        <span>·</span>
        <Link to="/how-it-works">How it works</Link>
        <span>·</span>
        <a href="/rider" target="_blank" rel="noreferrer">
          Rider phone
        </a>
      </footer>
    </div>
  );
}
