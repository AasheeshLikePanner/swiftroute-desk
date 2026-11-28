import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import { initDb } from './data/db';
import { hydrateOutage } from './offline/status';
import { App } from './App';

async function start(): Promise<void> {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root');

  try {
    await initDb();
    await hydrateOutage();
  } catch (error) {
    root.innerHTML = `<div style="padding:32px;font-family:system-ui;color:#EDEDED;background:#161616;min-height:100vh">
      <h1 style="font-size:20px">SwiftRoute Desk could not start</h1>
      <p style="color:#A1A1A1;max-width:520px;line-height:1.6">This browser blocked local storage. Try a normal window (not strict private mode) and reload.</p>
      <pre style="color:#8F8F8F;font-size:12px;white-space:pre-wrap">${String(error)}</pre>
    </div>`;
    return;
  }

  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
}

void start();
