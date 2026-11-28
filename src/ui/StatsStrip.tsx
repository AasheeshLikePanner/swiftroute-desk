import type { Stats } from './hooks';

export function StatsStrip({ stats }: { stats: Stats }) {
  const rows = [
    { label: 'Deliveries today', value: stats.total, color: 'var(--text)' },
    { label: 'Delivered', value: stats.delivered, color: 'var(--success, #2ea043)' },
    { label: 'Delayed', value: stats.delayed, color: 'var(--warn, #e3b341)' },
    { label: 'Proactive updates', value: stats.proactive, color: 'var(--info, #58a6ff)' },
    { label: 'Needs human', value: stats.waitingHuman, color: 'var(--danger, #f85149)' },
    { label: 'Queued offline', value: stats.queued, color: 'var(--text-3)' },
  ];

  return (
    <div className="stats-strip" aria-label="Today at a glance">
      {rows.map((row) => (
        <div className="stat" key={row.label}>
          <span className="stat-value" style={{ color: row.color }}>
            {row.value}
          </span>
          <span className="stat-label">{row.label}</span>
        </div>
      ))}
    </div>
  );
}
