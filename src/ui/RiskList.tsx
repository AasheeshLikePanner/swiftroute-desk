import { useMemo, useState } from 'react';
import { ArrowUpDown, ShieldAlert, Send } from 'lucide-react';
import type { CityId } from '../data/types';
import { scoreRisk } from '../rules/risk';
import { createConfirmationDrafts } from '../engine/process';
import { useEngine, useMaps, useShipments } from './hooks';
import { useToast } from './Toast';
import { RiskBadge } from './bits';

type SortKey = 'risk' | 'cod' | 'area';

interface RiskListProps {
  city: CityId | 'ALL';
  onDone: (eventId: string) => void;
}

export function RiskList({ city, onDone }: RiskListProps) {
  const shipments = useShipments();
  const { customerById, riderById } = useMaps();
  const engine = useEngine();
  const toast = useToast();
  const [sort, setSort] = useState<SortKey>('risk');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const pendingByRider = new Map<string, number>();
    for (const shipment of shipments) {
      if (shipment.status === 'delivered') continue;
      pendingByRider.set(shipment.riderId, (pendingByRider.get(shipment.riderId) || 0) + 1);
    }

    const built = shipments
      .filter((shipment) => shipment.status !== 'delivered')
      .filter((shipment) => city === 'ALL' || shipment.cityId === city)
      .map((shipment) => {
        const customer = customerById.get(shipment.customerId);
        const rider = riderById.get(shipment.riderId);
        if (!customer) return null;
        const risk = scoreRisk({
          shipment,
          customer,
          riderPendingStops: pendingByRider.get(shipment.riderId) || 0,
        });
        return { shipment, customer, rider, risk };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .filter((row) => row.risk.band !== 'low');

    built.sort((a, b) => {
      if (sort === 'cod') return b.shipment.codAmount - a.shipment.codAmount;
      if (sort === 'area') return a.shipment.area.localeCompare(b.shipment.area);
      return b.risk.score - a.risk.score;
    });
    return built;
  }, [shipments, customerById, riderById, city, sort]);

  const highRisk = rows.filter((row) => row.risk.band === 'high');
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.shipment.id));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sendConfirmation = async () => {
    if (!selected.size) {
      toast('Select at least one delivery first');
      return;
    }
    setBusy(true);
    try {
      const result = await createConfirmationDrafts(engine, [...selected]);
      toast(
        `${result.drafts.length} confirmation draft${result.drafts.length === 1 ? '' : 's'} ready for review`,
      );
      setSelected(new Set());
      onDone(result.event.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not draft confirmations');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-panel">
      <div className="toolbar">
        <div>
          <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={15} strokeWidth={1.5} aria-hidden="true" />
            Before the run
          </h2>
          <p className="panel-sub" style={{ margin: '2px 0 0' }}>
            {highRisk.length} high and {rows.length - highRisk.length} medium-risk deliveries likely to fail today.
            Tick the ones you want and send a confirmation request.
          </p>
        </div>
        <div className="panel-head-spacer" />
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setSelected(new Set(highRisk.map((row) => row.shipment.id)))}
          disabled={!highRisk.length}
        >
          Select all high risk
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setSort(sort === 'risk' ? 'cod' : sort === 'cod' ? 'area' : 'risk')}
        >
          <ArrowUpDown size={13} strokeWidth={1.5} />
          Sort: {sort === 'risk' ? 'Risk' : sort === 'cod' ? 'COD' : 'Area'}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void sendConfirmation()} disabled={busy || !selected.size}>
          <Send size={14} strokeWidth={1.5} />
          {busy ? 'Drafting…' : `Send confirmation${selected.size ? ` (${selected.size})` : ''}`}
        </button>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: 36 }}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((row) => row.shipment.id)))}
                  aria-label="Select all risk rows"
                />
              </th>
              <th scope="col">Shipment</th>
              <th scope="col">Customer</th>
              <th scope="col">Area</th>
              <th scope="col">Rider</th>
              <th scope="col">Risk</th>
              <th scope="col">Why</th>
              <th scope="col">COD</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ shipment, customer, rider, risk }) => (
              <tr key={shipment.id}>
                <td>
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={selected.has(shipment.id)}
                    onChange={() => toggle(shipment.id)}
                    aria-label={`Select ${shipment.id}`}
                  />
                </td>
                <td className="mono">{shipment.id}</td>
                <td>{customer.name}</td>
                <td>{shipment.area}</td>
                <td>{rider ? `${rider.id} · ${rider.name.split(' ')[0]}` : '—'}</td>
                <td>
                  <RiskBadge band={risk.band} score={risk.score} />
                </td>
                <td>
                  <div className="chips" style={{ marginTop: 0 }}>
                    {risk.reasons.map((reason) => (
                      <span className="chip" key={reason}>
                        {reason}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="mono">{shipment.codAmount ? `₹${shipment.codAmount.toLocaleString('en-IN')}` : '—'}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={8}>
                  <div className="empty" style={{ padding: '28px 12px' }}>
                    No high or medium-risk deliveries in this city right now.
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="panel-sub" style={{ padding: '10px 16px 20px', margin: 0 }}>
        “Send confirmation” creates drafts in the same approve-and-send flow. Nothing goes out automatically.
      </p>
    </div>
  );
}
