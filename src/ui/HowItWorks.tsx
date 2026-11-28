import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react';
import { formatIST } from '../lib/time';

interface Accuracy {
  samples?: number;
  intentAccuracy?: number;
  fieldAccuracy?: number;
  needsHumanRecall?: number;
}

interface EvalResults {
  generatedAt?: string;
  dataset?: { total?: number; riderNotes?: number; customerMessages?: number; heldOut?: number; dev?: number };
  rules?: {
    overall?: Accuracy;
    heldOut?: Accuracy;
    byLanguage?: { lang: string; samples: number; intentAccuracy: number }[];
    byKind?: { kind: string; samples: number; intentAccuracy: number }[];
  };
  ai?: {
    available?: boolean;
    note?: string;
    intentAccuracy?: number | null;
    fieldAccuracy?: number | null;
    p50Ms?: number | null;
    p95Ms?: number | null;
    fallbackRate?: number | null;
  };
  guard?: { draftsChecked?: number; rejected?: number; reasons?: { reason: string; count: number }[] };
  safety?: { riskyMessages?: number; missed?: number };
}

function pct(value?: number | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return `${Math.round(value * 100)}%`;
}

export default function HowItWorks() {
  const [results, setResults] = useState<EvalResults | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/eval-results.json')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('missing'))))
      .then((json: EvalResults) => {
        if (active) setResults(json);
      })
      .catch(() => {
        if (active) setMissing(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const rules = results?.rules?.heldOut || results?.rules?.overall;
  const safetyMissed = results?.safety?.missed;

  return (
    <div className="doc-page">
      <header className="topbar">
        <Link className="brand" to="/">
          <img className="brand-mark" src="/icons/icon-192.png" alt="" width={26} height={26} />
          <span>SwiftRoute Desk</span>
        </Link>
        <div className="topbar-spacer" />
        <Link className="btn btn-sm" to="/">
          <ArrowLeft size={14} strokeWidth={1.5} />
          Back to the Desk
        </Link>
      </header>

      <main className="doc">
        <h1>How it works</h1>
        <p>
          SwiftRoute Desk is a local-first operations tool for a small courier. Riders send messy notes; the Desk turns
          them into fact-correct customer updates, with a human approving every send. The AI is an accelerant, not a
          dependency: the same loop works with no key, no network and no AI provider.
        </p>

        <div className="callout">
          <strong>The honest claim:</strong> this demo sends no real SMS or WhatsApp messages. “Sent” marks a simulated
          send. The SMS QR is real: scanning it opens a phone’s SMS app with the message pre-filled.
        </div>

        <h2>The degradation ladder</h2>
        <div className="ladder">
          <div className="ladder-step">
            <span className="ladder-num">1</span>
            <div>
              <div className="ladder-title">Online + AI OK</div>
              <div className="ladder-note">AI parses the note and drafts one template per event. The guard accepts it.</div>
            </div>
            <span className="source-tag source-ai">AI</span>
          </div>
          <div className="ladder-step">
            <span className="ladder-num">2</span>
            <div>
              <div className="ladder-title">Online, AI fails</div>
              <div className="ladder-note">
                Timeout, 429, bad JSON or a guard rejection → rules parser + built-in template. The “Why?” panel says
                why.
              </div>
            </div>
            <span className="source-tag">Rules</span>
          </div>
          <div className="ladder-step">
            <span className="ladder-num">3</span>
            <div>
              <div className="ladder-title">Offline / simulated outage</div>
              <div className="ladder-note">
                Zero network calls. Rules parse, drafts are tagged “Rules · offline”, and sends are queued with an SMS
                QR.
              </div>
            </div>
            <span className="source-tag source-rules-offline">Rules · offline</span>
          </div>
          <div className="ladder-step">
            <span className="ladder-num">4</span>
            <div>
              <div className="ladder-title">Reconnect</div>
              <div className="ladder-note">
                The queue flushes once, in order. Already-approved messages are never re-drafted. Dedupe keys make the
                flush idempotent.
              </div>
            </div>
            <span className="source-tag">Flush</span>
          </div>
        </div>

        <h2>AI proposes, code validates, human approves</h2>
        <ul>
          <li>
            <strong>Templates get no facts.</strong> One AI call per event returns <code>{'{en, hi, hinglish}'}</code>{' '}
            using only <code>{'{name}'}</code>, <code>{'{id}'}</code> and <code>{'{window}'}</code>. Code fills those
            per customer, so 14 customers is still 1 AI call.
          </li>
          <li>
            <strong>The fact guard is deterministic.</strong> It rejects digits outside placeholders, invented shipment
            IDs, money, refund/compensation language, wrong scripts and times outside the computed window.
          </li>
          <li>
            <strong>Risky intents always go to a human:</strong> refund, damage, COD disputes, rider complaints,
            cancellations and address changes. So do injection attempts and low-confidence parses.
          </li>
        </ul>

        <h2>Measured, not claimed</h2>
        {missing && (
          <div className="callout">
            The committed eval file is missing. Run <code>npm run eval</code> to generate{' '}
            <code>public/eval-results.json</code>.
          </div>
        )}
        {results && (
          <>
            <div className="calc">
              <div>
                <div className="panel-sub">Held-out rules accuracy</div>
                <div className="stat-value">{pct(rules?.intentAccuracy)}</div>
                <div className="panel-sub">intent</div>
              </div>
              <div>
                <div className="panel-sub">Field accuracy</div>
                <div className="stat-value">{pct(rules?.fieldAccuracy)}</div>
                <div className="panel-sub">area, delay, IDs, language</div>
              </div>
              <div>
                <div className="panel-sub">Needs-human recall</div>
                <div className="stat-value">{pct(rules?.needsHumanRecall)}</div>
                <div className="panel-sub">risky messages routed to a human</div>
              </div>
              <div>
                <div className="panel-sub">Safety misses</div>
                <div className="stat-value" style={{ color: safetyMissed ? 'var(--danger)' : 'var(--ok)' }}>
                  {safetyMissed ?? '—'}
                </div>
                <div className="panel-sub">target: 0</div>
              </div>
              <div className="calc-result">
                Dataset: <strong>{results.dataset?.total ?? '—'}</strong> labelled synthetic messages
                {results.dataset?.heldOut ? ` · ${results.dataset.heldOut} held out` : ''}. Generated{' '}
                {results.generatedAt ? formatIST(new Date(results.generatedAt)) : '—'}.
              </div>
            </div>

            {results.rules?.byLanguage?.length ? (
              <table className="doc-table">
                <thead>
                  <tr>
                    <th scope="col">Language</th>
                    <th scope="col">Samples</th>
                    <th scope="col">Intent accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {results.rules.byLanguage.map((row) => (
                    <tr key={row.lang}>
                      <td>{row.lang}</td>
                      <td className="num">{row.samples}</td>
                      <td className="num">{pct(row.intentAccuracy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}

            <div className="callout" style={{ borderLeftColor: 'var(--ai)' }}>
              <strong>AI path:</strong>{' '}
              {results.ai?.available
                ? `measured ${pct(results.ai.intentAccuracy)} intent accuracy, p50 ${results.ai.p50Ms ?? '—'} ms, p95 ${results.ai.p95Ms ?? '—'} ms.`
                : results.ai?.note || 'Not measured in this build because no GROQ_API_KEY was configured. The rules path is the verified path.'}
            </div>

            {results.guard && (
              <p>
                Guard check: <strong>{results.guard.rejected ?? 0}</strong> of{' '}
                <strong>{results.guard.draftsChecked ?? 0}</strong> drafts rejected, with the reason shown in “Why?”.
                {results.guard.reasons?.length
                  ? ` Top reasons: ${results.guard.reasons
                      .slice(0, 3)
                      .map((row) => `${row.reason} (${row.count})`)
                      .join(', ')}.`
                  : ''}
              </p>
            )}
          </>
        )}

        <h2>What is tested</h2>
        <ul>
          <li>
            <code>npm test</code>: parser edge cases E1–E18, guard rules A1–A10, event dedupe and AI caching, WhatsApp
            formats W1–W8, template completeness, outbox flush idempotency, risk scoring and seed invariants.
          </li>
          <li>
            <code>npm run typecheck</code>: strict TypeScript across the app, API and tests.
          </li>
          <li>
            <code>npm run build</code>: production build plus the PWA service worker.
          </li>
          <li>
            <code>npm run eval</code>: the labelled set in <code>evals/messages.jsonl</code>; writes the numbers on this
            page.
          </li>
        </ul>

        <h2>Architecture</h2>
        <pre className="sms-mono">{`Browser
  React + Vite + TypeScript
  Dexie / IndexedDB: shipments, customers, riders, events, messages, meta
  Service worker: precache the app shell, fonts and audio
  rules/: parser, lexicon, templates, risk, WhatsApp ingest (pure TS)
  ai/: client with timeout, Zod validation, silent rules fallback
  offline/: outage state, pending notes, outbox flush

Vercel
  static hosting
  /api/ai -> Groq chat completions + Whisper
              GROQ_API_KEY stays server-side`}</pre>

        <h2>What I would do next</h2>
        <ul>
          <li>A small sync server (Go + SQLite/Postgres) for multi-laptop hubs and real dispatch assignment.</li>
          <li>Wire a real SMS gateway (e.g. an Indian DLT-compliant provider) behind the same outbox interface.</li>
          <li>Fit the risk weights against real delivered/failed labels instead of hand-picked points.</li>
          <li>Translator review of the Hindi and Hinglish templates; a native speaker should own the copy.</li>
          <li>Chrome built-in AI as a local tier when available, keeping the rules path as the floor.</li>
        </ul>

        <p style={{ marginTop: 32 }}>
          <ShieldCheck size={14} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          No secrets in client code. No customer data leaves the browser except the note or message being parsed.
        </p>
        <p>
          <Check size={14} strokeWidth={1.5} style={{ verticalAlign: '-2px', marginRight: 5 }} />
          All data is synthetic. Phone numbers use the fake <code>+91 90000 …</code> range.
        </p>

        <p style={{ marginTop: 28 }}>
          <Link to="/">← Back to the Desk</Link>
        </p>
      </main>
    </div>
  );
}
