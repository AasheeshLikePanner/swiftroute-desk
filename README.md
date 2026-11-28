# SwiftRoute Desk

**Tell customers about delays before they call. Keeps working when the internet doesn't.**

A small web app for a courier company. A rider says "traffic is bad, 1 hour late". The app finds every customer affected, writes each one a message in their own language, and a staff member approves it with one click.

Built for a take-home challenge about a made-up courier called SwiftRoute: 3 cities, about 500 deliveries a day, 15 staff, no tech budget, and an internet connection that sometimes drops.

> All data is fake. No real SMS or WhatsApp message is ever sent.

**Live demo: https://swiftroute-desk.vercel.app**
No login. No install.

---

## The problem

When a delivery is late, nobody tells the customer. So the customer calls. A few dozen calls a day eat the team's time. And when nobody is home, the delivery fails, the parcel goes back to the seller, and the courier pays for the trip twice.

## What the app does

One loop, used three times a day:

| When | What happens |
|---|---|
| **Morning** | Flags deliveries likely to fail (cash on delivery, unclear address, failed before). Asks those customers to confirm. |
| **During the day** | A rider reports a delay. Affected customers get a message with a new time. |
| **Any time** | A customer writes "kab aayega?". The app drafts a correct reply in one click. |

Refunds, damage and money disputes always go to a human. The app never replies to those on its own.

## How big is the problem?

Rough industry figures (all from logistics vendors, so treat them as the right size, not exact):

- In India, **97%** of returned parcels start as a failed first delivery, and **60-65%** of online orders are cash on delivery. One returned parcel costs about **₹350** all in. ([ClickPost](https://www.clickpost.ai/blog/ecommerce-rto-statistics-india), [Amazon Shipping](https://shipping.amazon.in/blog/what-is-rto-how-to-reduce-return-to-origin))
- In the UAE, one logistics provider reports **20-30%** of cash-on-delivery orders fail the first time. ([Jeebly](https://jeebly.com/blogs/how-small-businesses-can-reduce-failed-deliveries-in-the-uae/))
- In the UK, a failed delivery costs a retailer about **£12-14**. ([Post&Parcel](https://postandparcel.info/93399/news/e-commerce/true-cost-implications-failed-deliveries/))
- **20-30%** of support contacts are "where is my order?". ([Branvas](https://branvas.com/blogs/news/wismo-benchmarks-where-is-my-order))

For SwiftRoute's 500 parcels a day, if 20% fail the first time, that is about 100 repeat trips a day. The app has a page for this: **/problem**, with every source linked.

## Try it in 60 seconds

1. Open the app. Click **Rider phone**.
2. Press **Process** next to Ravi's voice note (Hinglish: "traffic bahut hai, Malviya Nagar wale 1 ghanta late").
3. Close the phone. Look at the **Drafts** column. Each customer has a message in Hindi, Hinglish or English, with an English translation under it. Open **Why?** to see how it was made.
4. Click **Approve all**. A message pops up: "customers notified. Undo".
5. In the **Inbox** on the right, click the **injection + refund** example. It is marked **Needs human** and no automatic reply is allowed.
6. Click **Simulate outage** at the top. The rider phone switches to "send by SMS". Messages wait in the **Outbox**, and each one has a QR code. Scan it with a phone and the SMS app opens with the message already typed. SMS works without mobile data.
7. Switch the outage off. The queue sends itself.

Also try: **Risk list** (top bar), **Import** (your own CSV), and **WhatsApp** (paste a rider group chat).

## How it stays honest

AI writes messages. AI can also make things up. So:

- **AI never sees customer details.** For 14 customers it writes one template with blanks: `{name}`, `{id}`, `{window}`. Plain code fills the blanks. 14 customers is 1 AI call.
- **A fact guard checks every message.** It rejects invented numbers, shipment IDs, money, promises like "refund" or "free", place names, and the wrong script (Hindi must be Hindi letters).
- **If the AI fails or is rejected,** the app uses a built-in template. If the internet is off, it uses built-in rules for everything.
- **A human approves** before anything goes out.

```
Online, AI works  ->  AI writes a template, guard checks it
Online, AI fails  ->  built-in template
Internet is off   ->  rules run on the laptop, SMS QR codes for sending
Back online       ->  queue sends once, never twice
```

## Tech, and why

| Choice | Why |
|---|---|
| **Vite + React + TypeScript** | See the next section |
| **Dexie (IndexedDB)** | All data lives in the browser. No database to pay for, and it works offline |
| **vite-plugin-pwa** | The app is installable and its files are cached, so it opens with no internet |
| **One Vercel function** | Keeps the AI key secret. Calls Groq's free tier (Llama for text, Whisper for voice) |
| **qrcode** | Real `SMSTO:` QR codes |
| **Vitest** | Tests for the rules, guard, outbox and parsers |
| **Geist + Noto Sans Devanagari** | Fonts are bundled, so Hindi shows up offline too |

Total running cost: **0 rupees a month.**

### Why Vite + React and not Next.js?

Because this app does almost nothing on a server.

- Everything runs in the browser, on purpose. The data is local, and the app has to work with no internet.
- Next.js is built to render pages on a server. We don't need that. There is no search traffic to win and no page that must load from a database.
- A cached app that opens offline is simpler with a plain static build. Next.js adds a server that would be unreachable in an outage.
- We only need one small server function (to hide the AI key). Vercel runs that next to a Vite app with no extra setup.

If SwiftRoute grew a customer tracking page or logins, Next.js would make sense then.

## What was measured

There is a test set of 150 made-up messages in English, Hinglish and Hindi (`evals/messages.jsonl`). The numbers are shown on the `/how-it-works` page and saved in `public/eval-results.json`.

- Built-in rules alone get about **79%** of intents right.
- Every risky message (refund, damage, dispute, prompt injection) goes to a human. **No misses.**
- The AI scored higher than the rules on the same set. The guard exists because the AI is still not perfect.

Run it yourself: `npm run eval` (the AI part needs a key).

## Run it on your computer

```bash
git clone https://github.com/AasheeshLikePanner/swiftroute-desk.git
cd swiftroute-desk
npm install
cp .env.example .env   # optional: add a free Groq key for AI
npm run dev
```

Without a key, the app runs in rules mode. That is the same thing that happens in an outage.

| Command | What it does |
|---|---|
| `npm run dev` | Start the app at localhost:5173 |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build` | Production build |
| `npm run eval` | Score the parser on the 150 messages |

## Things to know

- **Demo clock.** The courier delivers 9 AM to 9 PM India time. If you open the app at night, every delay would say "tomorrow". So outside 10 AM to 3 PM IST the app pretends it is 2:30 PM. A "Demo time" label at the top shows this.
- **Fake data.** 500 deliveries, 3 cities, made up fresh in your browser. Press **Reset** to start over.
- **"Send" is simulated.** A real version would plug into an SMS or WhatsApp provider. The QR codes are real.

## Folders

```
src/rules      parser, Hinglish words, templates, risk score, fact guard
src/engine     the main flow: note -> customers -> drafts
src/offline    outage mode, queue, SMS QR
src/ai         talks to the AI function, falls back to rules
src/data       local database and fake data
src/ui         screens
api/ai.ts      the one server function
evals          the 150-message test set and scorer
tests          unit tests
```

## License

MIT. Use it, change it, learn from it.
