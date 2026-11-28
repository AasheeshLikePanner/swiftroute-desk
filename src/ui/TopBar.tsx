import { ClipboardList, FileSpreadsheet, HelpCircle, LayoutList, RotateCcw, ShieldAlert, Smartphone } from 'lucide-react';
import type { CityId } from '../data/types';
import { useOfflineStatus } from '../offline/status';
import { StatusDot } from './bits';
import { appNow, isDemoClock } from '../lib/clock';
import { formatTime } from '../lib/time';

export type CityFilter = CityId | 'ALL';

interface TopBarProps {
  city: CityFilter;
  onCityChange: (city: CityFilter) => void;
  onReset: () => void;
  onOpenRider: () => void;
  onHelp: () => void;
  onImportCsv?: () => void;
  busy?: boolean;
  view: 'desk' | 'outbox' | 'risk';
  onViewChange: (view: 'desk' | 'outbox' | 'risk') => void;
  queuedCount?: number;
}

export function TopBar({
  city,
  onCityChange,
  onReset,
  onOpenRider,
  onHelp,
  onImportCsv,
  busy,
  view,
  onViewChange,
  queuedCount = 0,
}: TopBarProps) {
  const status = useOfflineStatus();

  return (
    <header className="topbar">
      <div className="topbar-left">
        <a className="brand" href="/" aria-label="SwiftRoute Desk home">
          <img className="brand-mark" src="/icons/icon-192.png" alt="" width={24} height={24} />
          <span>SwiftRoute</span>
        </a>

        <nav className="topbar-nav" aria-label="Main views">
          <button
            type="button"
            className={`nav-tab ${view === 'desk' ? 'is-active' : ''}`}
            aria-label="Desk"
            onClick={() => onViewChange('desk')}
          >
            <LayoutList size={13} strokeWidth={1.5} />
            <span>Desk</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'outbox' ? 'is-active' : ''}`}
            aria-label="Outbox"
            onClick={() => onViewChange('outbox')}
          >
            <ClipboardList size={13} strokeWidth={1.5} />
            <span>Outbox</span>
            {queuedCount > 0 && <span className="nav-badge">{queuedCount}</span>}
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'risk' ? 'is-active' : ''}`}
            aria-label="Risk list"
            onClick={() => onViewChange('risk')}
          >
            <ShieldAlert size={13} strokeWidth={1.5} />
            <span>Risk list</span>
          </button>
        </nav>
      </div>

      <div className="topbar-spacer" />

      <div className="topbar-right">
        {isDemoClock() && (
          <span className="demo-clock" title="Demo clock: the courier delivers 9 AM to 9 PM, so the demo runs at 2:30 PM when you open it at night.">
            Demo time {formatTime(appNow())}
          </span>
        )}
        <label className="sr-only" htmlFor="city-filter">
          City
        </label>
        <select
          id="city-filter"
          className="select"
          value={city}
          onChange={(event) => onCityChange(event.target.value as CityFilter)}
        >
          <option value="ALL">All cities</option>
          <option value="DEL">Delhi</option>
          <option value="JPR">Jaipur</option>
          <option value="LKO">Lucknow</option>
        </select>

        <button
          type="button"
          className="status-pill"
          onClick={() => status.setSimulated(!status.simulated)}
          aria-pressed={status.simulated}
          title="Toggle the simulated outage. Nothing reaches the Desk over the internet while it is on."
        >
          <StatusDot tone={status.tone} />
          <span className="pill-text">{status.label === 'Online' ? 'Simulate outage' : status.label}</span>
          <span className={`switch ${status.simulated ? 'is-on' : ''}`} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onOpenRider}
          title="Open simulated rider smartphone"
        >
          <Smartphone size={15} strokeWidth={1.5} />
          <span className="topbar-label">Rider phone</span>
        </button>

        {onImportCsv && (
          <button
            type="button"
            className="btn btn-ghost desktop-only"
            onClick={onImportCsv}
            title="Import shipments from Excel / CSV"
          >
            <FileSpreadsheet size={15} strokeWidth={1.5} />
            <span className="topbar-label">Import</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-ghost desktop-only"
          onClick={onReset}
          disabled={busy}
          title="Wipe local data and re-seed the demo"
        >
          <RotateCcw size={15} strokeWidth={1.5} />
          <span className="topbar-label">Reset</span>
        </button>

        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onHelp}
          aria-label="Open the guided tour"
          title="Guided tour"
        >
          <HelpCircle size={15} strokeWidth={1.5} />
        </button>
      </div>
    </header>
  );
}
