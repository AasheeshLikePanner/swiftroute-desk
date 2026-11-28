import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';

interface TourProps {
  offline: boolean;
  onOpenRider: () => void;
  onUseCustomerSample: () => void;
  onToggleOutage: () => void;
  onOpenHowItWorks: () => void;
  onDismiss: () => void;
}

export function Tour({
  offline,
  onOpenRider,
  onUseCustomerSample,
  onToggleOutage,
  onOpenHowItWorks,
  onDismiss,
}: TourProps) {
  const [collapsed, setCollapsed] = useState(true);

  if (collapsed) {
    return (
      <section className="tour tour-collapsed" aria-label="Guided tour">
        <Sparkles size={14} strokeWidth={1.5} aria-hidden="true" style={{ color: 'var(--accent, #e3b341)', flexShrink: 0 }} />
        <span style={{ fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }}>60s Demo:</span>
        <span className="tour-collapsed-summary" style={{ fontSize: 12, color: 'var(--text-2)' }}>
          1. Play Ravi&apos;s voice note · 2. Approve drafts in center · 3. Test replies on right
        </span>
        <div className="panel-head-spacer" />
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onOpenRider}
          style={{ height: 26, padding: '0 8px', fontSize: 11 }}
        >
          Open phone
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => setCollapsed(false)}
          title="Expand full 3-step walkthrough"
          style={{ height: 26, padding: '0 8px', fontSize: 11 }}
        >
          <ChevronDown size={13} strokeWidth={1.5} />
          Guide
        </button>
        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onDismiss}
          aria-label="Dismiss tour"
          title="Dismiss tour"
          style={{ width: 26, height: 26 }}
        >
          <X size={14} strokeWidth={1.5} />
        </button>
      </section>
    );
  }

  return (
    <section className="tour" aria-label="Guided tour">
      <div className="tour-head">
        <Sparkles size={15} strokeWidth={1.5} aria-hidden="true" style={{ color: 'var(--accent, #e3b341)' }} />
        <h2 className="tour-title">Try the 60-second loop</h2>
        <span className="desktop-only" style={{ color: 'var(--text-3)', fontSize: 12, marginLeft: 6 }}>
          Everything is synthetic. No login, no real messages are sent.
        </span>
        <div className="panel-head-spacer" />
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => setCollapsed(true)}
          style={{ marginRight: 4 }}
          title="Minimize to free screen space"
        >
          <ChevronUp size={14} strokeWidth={1.5} />
          Minimize
        </button>
        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onDismiss}
          aria-label="Dismiss tour"
          title="Dismiss tour"
        >
          <X size={15} strokeWidth={1.5} />
        </button>
      </div>

      <div className="tour-grid">
        <div className="tour-step">
          <span className="tour-num">1</span>
          <div>
            Open rider phone, play <strong>Ravi&apos;s voice note</strong>, then Process. The Desk drafts messages with an English gloss.
            <div className="tour-actions">
              <button type="button" className="btn btn-sm" onClick={onOpenRider}>
                Open rider phone
              </button>
            </div>
          </div>
        </div>

        <div className="tour-step">
          <span className="tour-num">2</span>
          <div>
            In Inbox, type as a customer or test prompt injection. Risky intents go to a human, never auto-replied.
            <div className="tour-actions">
              <button type="button" className="btn btn-sm" onClick={onUseCustomerSample}>
                Use sample message
              </button>
            </div>
          </div>
        </div>

        <div className="tour-step">
          <span className="tour-num">3</span>
          <div>
            Turn on <strong>Simulate outage</strong>. Desk works offline via Dexie; Outbox gives you SMS QR.
            <div className="tour-actions">
              <button type="button" className="btn btn-sm" onClick={onToggleOutage}>
                {offline ? 'Turn outage off' : 'Simulate outage'}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenHowItWorks}>
                How it works
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
