import type { Customer, Message, Shipment, CityId } from '../data/types';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportOutboxCsv(messages: Message[], customerMap: Map<string, Customer>): string {
  const headers = [
    'Message ID',
    'Recipient Phone',
    'Customer Name',
    'Shipment IDs',
    'Text',
    'Language',
    'Status',
    'Source',
    'Created At (IST)',
    'Sent At (IST)',
  ];

  const rows = messages.map((m) => {
    const customer = m.customerId ? customerMap.get(m.customerId) : undefined;
    return [
      m.id,
      customer?.phone || '',
      customer?.name || '',
      m.shipmentIds.join('; '),
      m.text,
      m.lang,
      m.status,
      m.source,
      m.createdAt,
      m.sentAt || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
}

export interface ParsedCsvRow {
  shipmentId: string;
  customerName: string;
  phone: string;
  cityId: CityId;
  area: string;
  codAmount: number;
  address: string;
  landmark?: string;
  pin?: string;
  slotStart?: string;
  slotEnd?: string;
  status?: Shipment['status'];
}

export interface CsvImportResult {
  validRows: ParsedCsvRow[];
  errors: string[];
}

export function parseCsv(text: string): string[][] {
  const lines: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        field += '"';
        i++; // skip escaped quote
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        row.push(field.trim());
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && nextChar === '\n') {
          i++; // skip CRLF
        }
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) {
          lines.push(row);
        }
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      lines.push(row);
    }
  }

  return lines;
}

export function parseShipmentsCsv(csvText: string): CsvImportResult {
  const table = parseCsv(csvText);
  if (table.length < 2) {
    return { validRows: [], errors: ['CSV file is empty or missing headers'] };
  }

  const rawHeaders = table[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const headerMap: Record<string, number> = {};
  rawHeaders.forEach((h, idx) => {
    headerMap[h] = idx;
  });

  const getIdx = (...aliases: string[]) => {
    for (const a of aliases) {
      if (headerMap[a] !== undefined) return headerMap[a];
    }
    return -1;
  };

  const idIdx = getIdx('shipmentid', 'id', 'trackingid', 'awb', 'orderid');
  const nameIdx = getIdx('customername', 'customer', 'name', 'recipient');
  const phoneIdx = getIdx('phone', 'phonenumber', 'mobile', 'contact');
  const cityIdx = getIdx('city', 'cityid');
  const areaIdx = getIdx('area', 'locality', 'zone');
  const codIdx = getIdx('cod', 'codamount', 'amount', 'price');
  const addrIdx = getIdx('address', 'fulladdress', 'street');
  const landmarkIdx = getIdx('landmark', 'near');
  const pinIdx = getIdx('pin', 'pincode', 'postalcode', 'zip');

  if (idIdx === -1) {
    return { validRows: [], errors: ['Missing required column: Shipment ID (or ID, Tracking ID, AWB)'] };
  }

  const validRows: ParsedCsvRow[] = [];
  const errors: string[] = [];

  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const shipmentId = (row[idIdx] || '').toUpperCase().trim();
    if (!shipmentId) continue;

    if (!/^SR-[A-Z]{3}-\d{4}$/.test(shipmentId)) {
      errors.push(`Row ${r + 1}: Invalid shipment ID "${shipmentId}" (must match SR-DEL-0000 format)`);
      continue;
    }

    const cityRaw = cityIdx !== -1 ? (row[cityIdx] || '').toUpperCase().trim() : '';
    let cityId: CityId = 'JPR';
    if (cityRaw === 'DEL' || cityRaw === 'DELHI') cityId = 'DEL';
    else if (cityRaw === 'LKO' || cityRaw === 'LUCKNOW') cityId = 'LKO';
    else if (cityRaw === 'JPR' || cityRaw === 'JAIPUR') cityId = 'JPR';
    else {
      // Derive from shipment ID
      const prefix = shipmentId.split('-')[1];
      if (prefix === 'DEL' || prefix === 'JPR' || prefix === 'LKO') {
        cityId = prefix;
      }
    }

    const customerName = nameIdx !== -1 && row[nameIdx] ? row[nameIdx] : 'Customer';
    const phone = phoneIdx !== -1 && row[phoneIdx] ? row[phoneIdx] : '+91 90000 00000';
    const area = areaIdx !== -1 && row[areaIdx] ? row[areaIdx] : 'Main Market';
    const codAmount = codIdx !== -1 && row[codIdx] ? Math.max(0, parseInt(row[codIdx].replace(/\D/g, ''), 10) || 0) : 0;
    const address = addrIdx !== -1 && row[addrIdx] ? row[addrIdx] : `${area}, ${cityId}`;
    const landmark = landmarkIdx !== -1 && row[landmarkIdx] ? row[landmarkIdx] : undefined;
    const pin = pinIdx !== -1 && row[pinIdx] ? row[pinIdx].replace(/\D/g, '').slice(0, 6) : undefined;

    validRows.push({
      shipmentId,
      customerName,
      phone,
      cityId,
      area,
      codAmount,
      address,
      landmark,
      pin,
    });
  }

  return { validRows, errors };
}

export function downloadFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SAMPLE_SHIPMENTS_CSV = `Shipment ID,Customer Name,Phone,City,Area,COD Amount,Address,Landmark,PIN
SR-JPR-9001,Amit Verma,+91 90000 09001,Jaipur,Malviya Nagar,1450,"Plot 42, Sector 3, Malviya Nagar",near Gaurav Tower,302017
SR-JPR-9002,Pooja Sharma,+91 90000 09002,Jaipur,Vaishali Nagar,0,"B-12, Amrapali Marg",opp. National Handloom,302021
SR-DEL-9003,Vikram Singh,+91 90000 09003,Delhi,Saket,2890,"Flat 204, Paryavaran Complex",near Saket Metro Gate 2,110030
SR-DEL-9004,Sunita Devi,+91 90000 09004,Delhi,Lajpat Nagar,0,"Shop 14, Central Market",behind 3Cs Cinema,110024
SR-LKO-9005,Mohd Faizan,+91 90000 09005,Lucknow,Gomti Nagar,750,"House 5/122, Vipul Khand",near SRS Mall,226010
SR-LKO-9006,Anjali Rastogi,+91 90000 09006,Lucknow,Hazratganj,0,"28, MG Marg, Hazratganj",opp. GPO,226001
`;
