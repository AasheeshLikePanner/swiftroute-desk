import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { X } from 'lucide-react';
import type { CustomerIntent, Lang, MessageStatus, RiderNoteType, Source } from '../data/types';
import { formatRelative } from '../lib/time';

export function SourceTag({ source, offline }: { source: Source; offline?: boolean }) {
  const label = source === 'ai' ? 'AI' : source === 'human' ? 'Human' : offline ? 'Rules · offline' : 'Rules';
  const cls =
    source === 'ai' ? 'source-ai' : source === 'human' ? 'source-human' : offline ? 'source-rules-offline' : '';
  return <span className={`source-tag ${cls}`}>{label}</span>;
}

export function LangBadge({ lang }: { lang: Lang }) {
  const label = lang === 'hi' ? 'HI' : lang === 'hinglish' ? 'Hinglish' : 'EN';
  return <span className="lang-badge">{label}</span>;
}

export function StatusDot({ tone }: { tone: 'ok' | 'warn' | 'danger' | 'muted' }) {
  const cls = tone === 'ok' ? 'dot-ok' : tone === 'warn' ? 'dot-warn' : tone === 'danger' ? 'dot-danger' : '';
  return <span className={`dot ${cls}`} aria-hidden="true" />;
}

export function riderNoteLabel(type: RiderNoteType | string): string {
  switch (type) {
    case 'delay':
      return 'Delay';
    case 'vehicle_issue':
      return 'Vehicle issue';
    case 'road_blocked':
      return 'Road blocked';
    case 'customer_unreachable':
      return 'Customer unreachable';
    case 'address_not_found':
      return 'Address not found';
    case 'delivered':
      return 'Delivered';
    case 'confirmation':
      return 'Confirmation';
    default:
      return 'Note';
  }
}

export function customerIntentLabel(intent: CustomerIntent | string): string {
  switch (intent) {
    case 'where_is_my_order':
      return 'Where is my order';
    case 'reschedule':
      return 'Reschedule';
    case 'change_address':
      return 'Change address';
    case 'confirm':
      return 'Confirm';
    case 'cancel':
      return 'Cancel';
    case 'refund':
      return 'Refund';
    case 'damaged':
      return 'Damaged';
    case 'cod_dispute':
      return 'COD dispute';
    case 'complaint_rider':
      return 'Rider complaint';
    default:
      return 'Other';
  }
}

export function messageStatusClass(status: MessageStatus): string {
  return `status-label status-${status}`;
}

export function messageStatusLabel(status: MessageStatus): string {
  if (status === 'draft') return 'Draft';
  if (status === 'approved') return 'Approved';
  if (status === 'queued') return 'Queued';
  if (status === 'sent') return 'Sent';
  if (status === 'skipped') return 'Skipped';
  return 'Failed';
}

export function RelativeTime({ date, now }: { date: string; now: Date }) {
  return <time dateTime={date}>{formatRelative(new Date(date), now)}</time>;
}

export function RiskBadge({ band, score }: { band: 'high' | 'medium' | 'low'; score: number }) {
  const cls = band === 'high' ? 'chip-danger' : band === 'medium' ? 'chip-warn' : '';
  return (
    <span className={`chip ${cls}`}>
      <span className="mono">{score}</span> {band === 'high' ? 'High' : band === 'medium' ? 'Medium' : 'Low'}
    </span>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  small,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  small?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previous.current = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = ref.current?.querySelector<HTMLElement>(
      'textarea, input, select, button, a[href]',
    );
    focusable?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous.current?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${small ? 'modal-sm' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={ref}
      >
        <div className="modal-head">
          <h2 className="modal-title" id={titleId}>
            {title}
          </h2>
          <div className="panel-head-spacer" />
          <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function QrImage({ text }: { text: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    QRCode.toDataURL(text, {
      margin: 1,
      width: 440,
      color: { dark: '#161616', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((value) => {
        if (active) setUrl(value);
      })
      .catch(() => {
        if (active) setUrl(null);
      });
    return () => {
      active = false;
    };
  }, [text]);

  if (!url) return <div className="qr-image skeleton" aria-label="Generating QR code" />;
  return <img className="qr-image" src={url} alt="SMS QR code" />;
}

export function CustomerName({ customer }: { customer?: { name: string; phone: string } }) {
  if (!customer) return <span className="draft-name">Unknown customer</span>;
  return (
    <span className="draft-name" title={customer.phone}>
      {customer.name}
    </span>
  );
}
