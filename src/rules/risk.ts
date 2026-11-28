import type { Customer, RiskResult, Shipment } from '../data/types';

export interface RiskInput {
  shipment: Shipment;
  customer: Customer;
  riderPendingStops: number;
}

export function scoreRisk({ shipment, customer, riderPendingStops }: RiskInput): RiskResult {
  let score = 0;
  const reasons: string[] = [];

  if (shipment.codAmount > 0) {
    score += 25;
    reasons.push(`COD ₹${shipment.codAmount.toLocaleString('en-IN')}`);
  }
  if (shipment.codAmount > 2000) {
    score += 10;
    reasons.push('COD over ₹2,000');
  }
  if (!customer.landmark && !customer.pin) {
    score += 20;
    reasons.push('no landmark or PIN');
  }
  if (customer.pastFailedAttempts > 0) {
    const points = Math.min(30, customer.pastFailedAttempts * 15);
    score += points;
    reasons.push(`failed ${customer.pastFailedAttempts}× before`);
  }
  if (shipment.attemptsToday >= 1) {
    score += 20;
    reasons.push('attempted today');
  }
  if (riderPendingStops > 45) {
    score += 10;
    reasons.push('rider has 45+ stops');
  }
  if (customer.isNew) {
    score += 5;
    reasons.push('new customer');
  }

  const band: RiskResult['band'] = score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  return { score, band, reasons };
}

export function riskLabel(band: RiskResult['band']): string {
  return band === 'high' ? 'High' : band === 'medium' ? 'Medium' : 'Low';
}
