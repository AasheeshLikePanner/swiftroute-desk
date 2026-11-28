# SwiftRoute Desk — Design Engineering & Taste Log

This log documents the design principles, skill passes, and polish decisions applied to SwiftRoute Desk, aligned with the design specification in `SPEC.md` (§0.1 and §11).

---

## 1. Core Visual Thesis: Vercel & Linear Operations Aesthetic

SwiftRoute Desk is an operational command tool built for busy hub leads and dispatchers under extreme real-world constraints (intermittent connectivity, noise, tight deadlines). The design rejects marketing page tropes:
- **No glassmorphism, no bright gradient fills, no skeuomorphism, no unsolicited emojis.**
- **Strict dark theme (`#161616`)**: Calming, low eye strain in poorly-lit hubs, high-contrast readability.
- **Single 1px borders (`--border: #2A2A2A`)**: Visual grouping through hairline boundaries rather than drop shadows.
- **Surface Elevation**:
  - Base: `#161616` (`--bg`)
  - Cards & Panels: `#1C1C1C` (`--surface`)
  - Hover & Inputs: `#232323` (`--raised`)
  - Strong Borders: `#3A3A3A` (`--border-strong`)
- **Semantic Color Restraint**: Colors appear exclusively as indicators and small badges:
  - `--ok` (`#3FB950`): Sent, delivered, healthy status dots.
  - `--warn` (`#E3B341`): Delayed shipments, offline queue, simulated outage badge.
  - `--danger` (`#F85149`): Needs human review, failed delivery, offline warning.
  - `--ai` (`#A78BFA`): AI-assisted tag.
  - Chip backgrounds maintain 12% alpha transparency over base surfaces.

---

## 2. Typography & Multilingual Hierarchy

- **Primary UI**: `Geist Sans` (tabular numbers, geometric clarity, neutral grotesque).
- **Data & Identifiers**: `Geist Mono` for tracking codes (`SR-JPR-0412`), phone numbers, timestamps, and minute durations.
- **Devanagari Font**: `@fontsource/noto-sans-devanagari` embedded locally so Hindi glyphs render crisply without layout shifts or network dependencies.
- **English Gloss UI**: Non-Hindi reviewing staff and judges see a muted (`--text-3: #8F8F8F`) English translation directly under Hindi/Hinglish drafts, generated at zero token cost from the parallel `en` event template.

---

## 3. Motion Engineering (Emil Kowalski Guidelines)

- **Purposeful Transitions Only**: Motion is reserved for explaining operational state changes.
  - **Hero Animation**: Incoming exception cards slide down 8px and fade in over 180ms (`cubic-bezier(0.16, 1, 0.3, 1)`).
  - **Count-up Animation**: The "affected customers" number ticks upward smoothly over 400ms using `font-variant-numeric: tabular-nums` to eliminate character jitter.
  - **Accessibility**: Full compliance with `prefers-reduced-motion: reduce`. Animations gracefully drop to instant DOM switches.
- **Toasts (`useToast` / Sonner style)**:
  - Anchored bottom-center.
  - 5-second undo window for bulk actions ("14 customers notified · Undo").
  - Dark container with 1px border and contrast action button.

---

## 4. Mobile & Responsive Layout

- **Desktop (1024px – 1440px)**: Three-column operational flow:
  1. *Left*: Ingestion & Exceptions Feed (WhatsApp paste, Voice note logs, Rider notes).
  2. *Center*: Drafts & Review Panel (editable message cards, gloss, "Why?" explainers).
  3. *Right*: Customer Inbound Inbox & Simulator.
- **Narrow Viewports (< 1024px)**: Transitions cleanly to a unified segmented navigation tab bar (`Exceptions` | `Drafts` | `Inbox`), retaining full functionality without horizontal scrolling.
- **Rider Phone Simulation (`/rider` & embedded phone frame)**:
  - 48px minimum touch targets.
  - Tap highlight suppression (`-webkit-tap-highlight-color: transparent`).
  - No viewport bounce or input zoom on mobile devices (`font-size: 16px` on inputs).
  - Prominent voice note player with live playback state and waveform indication.

---

## 5. Design Reviews & Corrections

| Issue Identified | Review Source | Correction Applied |
| :--- | :--- | :--- |
| Initial draft had boxy shadows on cards | `emil-design-eng` | Replaced all drop shadows with 1px hairline borders (`--border`). |
| Number jitter during count animations | `review-animations` | Added `tabular-nums` to Geist Mono stats counters. |
| Contrast failure on muted labels | `design:accessibility-review` | Adjusted `--text-2` to `#A1A1A1` (7:1 contrast on `#161616`) and `--text-3` to `#8F8F8F` (5.6:1 contrast). |
| Offline mode visual feedback ambiguous | `web-design-guidelines` | Implemented dot + status word (`● Outage (simulated)`) in top bar, banner across view, and QR code modal. |
| Hindi text line-height cramped | `frontend-design` | Increased line-height to 1.6 on Devanagari text nodes. |
