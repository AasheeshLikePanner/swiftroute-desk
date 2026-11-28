import { appNow } from '../lib/clock';
import { useState, useRef } from 'react';
import { Download, FileSpreadsheet, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Modal } from './bits';
import { parseShipmentsCsv, type ParsedCsvRow, downloadFile, SAMPLE_SHIPMENTS_CSV } from '../lib/csv';
import type { Customer, Shipment } from '../data/types';
import { getDb } from '../data/db';
import { useToast } from './Toast';

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: (count: number) => void;
}

export function CsvImportModal({ open, onClose, onImported }: CsvImportModalProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedCsvRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const handleFileChange = (file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = String(e.target?.result || '');
      setRawText(content);
      const res = parseShipmentsCsv(content);
      setParsedRows(res.validRows);
      setErrors(res.errors);
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    downloadFile('swiftroute-sample-shipments.csv', SAMPLE_SHIPMENTS_CSV);
    toast('Sample CSV downloaded');
  };

  const handlePasteSample = () => {
    setFileName('sample-shipments.csv');
    setRawText(SAMPLE_SHIPMENTS_CSV);
    const res = parseShipmentsCsv(SAMPLE_SHIPMENTS_CSV);
    setParsedRows(res.validRows);
    setErrors(res.errors);
  };

  const handleImport = async () => {
    if (!parsedRows.length) return;
    setImporting(true);
    try {
      const db = getDb();
      let count = 0;
      for (const row of parsedRows) {
        // Find existing customer or create
        const custId = `C-IMP-${row.shipmentId.replace(/[^A-Z0-9]/g, '')}`;
        const customer: Customer = {
          id: custId,
          name: row.customerName,
          phone: row.phone,
          lang: 'hinglish',
          cityId: row.cityId,
          address: row.address,
          landmark: row.landmark,
          pin: row.pin,
          pastFailedAttempts: 0,
          isNew: true,
        };
        await db.customers.put(customer);

        const nowIso = appNow().toISOString();
        const shipment: Shipment = {
          id: row.shipmentId,
          customerId: custId,
          riderId: row.cityId === 'JPR' ? 'R06' : row.cityId === 'DEL' ? 'R01' : 'R10',
          cityId: row.cityId,
          area: row.area,
          codAmount: row.codAmount,
          slotStart: nowIso,
          slotEnd: new Date(appNow().getTime() + 4 * 3600_000).toISOString(),
          eta: new Date(appNow().getTime() + 2 * 3600_000).toISOString(),
          status: 'pending',
          attemptsToday: 0,
          sellerName: 'QuickSeller Store',
        };
        await db.shipments.put(shipment);
        count++;
      }

      toast(`Successfully imported ${count} shipment${count === 1 ? '' : 's'}`);
      if (onImported) onImported(count);
      onClose();
    } catch {
      toast('Failed to save imported shipments to database');
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setFileName(null);
    setRawText('');
    setParsedRows([]);
    setErrors([]);
  };

  if (!open) return null;

  return (
    <Modal
      onClose={() => {
        reset();
        onClose();
      }}
      title="Import shipments from Excel / CSV"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="panel-sub" style={{ margin: 0 }}>
          Works with the Excel or Google Sheets your hub already maintains. Upload a <code>.csv</code> export or use our template.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={handleDownloadSample}
          >
            <Download size={13} strokeWidth={1.5} />
            Download sample CSV
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={handlePasteSample}
          >
            <FileSpreadsheet size={13} strokeWidth={1.5} />
            Load sample rows
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} strokeWidth={1.5} />
            Choose CSV file…
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileChange(file);
            }}
          />
        </div>

        {fileName && (
          <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
            Selected file: <strong style={{ color: 'var(--text)' }}>{fileName}</strong> ({parsedRows.length} valid rows found)
          </div>
        )}

        {errors.length > 0 && (
          <div className="banner banner-warn" style={{ maxHeight: 100, overflowY: 'auto' }}>
            <AlertCircle size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            {errors.length} row{errors.length === 1 ? '' : 's'} had errors:
            <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
              {errors.slice(0, 3).map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
              {errors.length > 3 && <li>...and {errors.length - 3} more</li>}
            </ul>
          </div>
        )}

        {parsedRows.length > 0 && (
          <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
            <table className="doc-table" style={{ fontSize: 12, margin: 0 }}>
              <thead>
                <tr>
                  <th>Shipment</th>
                  <th>Customer</th>
                  <th>City</th>
                  <th>Area</th>
                  <th>COD</th>
                  <th>Landmark</th>
                </tr>
              </thead>
              <tbody>
                {parsedRows.map((r) => (
                  <tr key={r.shipmentId}>
                    <td><code>{r.shipmentId}</code></td>
                    <td>{r.customerName}</td>
                    <td>{r.cityId}</td>
                    <td>{r.area}</td>
                    <td>{r.codAmount ? `₹${r.codAmount}` : 'Prepaid'}</td>
                    <td style={{ color: r.landmark ? 'var(--text)' : 'var(--text-3)' }}>
                      {r.landmark || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={!parsedRows.length || importing}
            onClick={() => void handleImport()}
          >
            <CheckCircle2 size={14} strokeWidth={1.5} />
            {importing ? 'Importing…' : `Import ${parsedRows.length} shipments`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
