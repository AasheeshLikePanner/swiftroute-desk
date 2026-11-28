import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface Fact {
  number: string;
  what: string;
  where: string;
  source: string;
  url: string;
}

// All figures are vendor or industry estimates. Each row names its source.
const FACTS: Fact[] = [
  {
    number: '97%',
    what: 'of returned parcels (RTO) began as a failed first delivery attempt',
    where: 'India',
    source: 'ClickPost',
    url: 'https://www.clickpost.ai/blog/ecommerce-rto-statistics-india',
  },
  {
    number: '60–65%',
    what: 'of online orders are cash on delivery, the riskiest kind to deliver',
    where: 'India',
    source: 'Amazon Shipping blog (citing ET Prime)',
    url: 'https://shipping.amazon.in/blog/what-is-rto-how-to-reduce-return-to-origin',
  },
  {
    number: '18–24%',
    what: 'of orders come back in big cities, and 38–50% in smaller towns and rural areas',
    where: 'India',
    source: 'Base.com 2026 benchmarks',
    url: 'https://www.base.com/en-IN/blog/india-ecommerce-benchmarks-2026-how-brands-reduce-rto-in-india-and-hit-accuracy-sla-targets',
  },
  {
    number: '₹350',
    what: 'is the full cost of one returned parcel on a ₹1,200 order (range ₹285–490)',
    where: 'India',
    source: 'ClickPost',
    url: 'https://www.clickpost.ai/blog/rto-in-ecommerce',
  },
  {
    number: '20–30%',
    what: 'of cash-on-delivery orders fail on the first attempt, and a failed delivery costs 2–3 times as much',
    where: 'UAE',
    source: 'Jeebly (one UAE logistics provider)',
    url: 'https://jeebly.com/blogs/how-small-businesses-can-reduce-failed-deliveries-in-the-uae/',
  },
  {
    number: '£12–14',
    what: 'is what one failed delivery costs a UK retailer (estimates differ by year and survey)',
    where: 'UK',
    source: 'Post&Parcel',
    url: 'https://postandparcel.info/93399/news/e-commerce/true-cost-implications-failed-deliveries/',
  },
  {
    number: '20–30%',
    what: 'of customer support contacts are "where is my order?" (published estimates run from 10% to 60%)',
    where: 'Worldwide',
    source: 'Fin.ai, ClickPost, Branvas',
    url: 'https://branvas.com/blogs/news/wismo-benchmarks-where-is-my-order',
  },
];

const PER_DAY = 500;
const FAIL_RATE = 0.2;
const COST_LOW = 60;
const COST_HIGH = 100;
const failed = Math.round(PER_DAY * FAIL_RATE);

export default function Problem() {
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
        <h1>The problem, in numbers</h1>
        <p>
          A late parcel is a small problem. A late parcel nobody told the customer about is a big one: the customer
          calls, nobody is home when the rider arrives, the delivery fails, and the courier pays for the trip twice.
        </p>

        <div className="callout">
          <strong>Be careful with these numbers.</strong> There is no official figure for any of them. They come from
          logistics companies that sell software, so treat them as the right size, not as exact facts. Each row links
          to where it came from.
        </div>

        <h2>What the industry reports</h2>
        <table className="doc-table">
          <thead>
            <tr>
              <th scope="col">Number</th>
              <th scope="col">What it means</th>
              <th scope="col">Where</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {FACTS.map((fact) => (
              <tr key={fact.source + fact.number}>
                <td className="num">
                  <strong>{fact.number}</strong>
                </td>
                <td>{fact.what}</td>
                <td>{fact.where}</td>
                <td>
                  <a href={fact.url} target="_blank" rel="noreferrer">
                    {fact.source}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>What that means for SwiftRoute</h2>
        <p>Our own back-of-the-envelope maths. The assumptions are ours, so change them if you disagree.</p>
        <ul>
          <li>
            SwiftRoute delivers <strong>{PER_DAY}</strong> parcels a day.
          </li>
          <li>
            We assume <strong>{FAIL_RATE * 100}%</strong> fail on the first attempt. That is the low end of the
            figures above.
          </li>
          <li>
            That is about <strong>{failed} failed attempts a day</strong>.
          </li>
          <li>
            Each repeat trip costs roughly ₹{COST_LOW}–{COST_HIGH} (the forward shipping charge Amazon lists). So{' '}
            <strong>
              about ₹{(failed * COST_LOW).toLocaleString('en-IN')}–{(failed * COST_HIGH).toLocaleString('en-IN')} a day
            </strong>{' '}
            goes on repeat trips, before counting returns and the support calls.
          </li>
          <li>
            If better information saves just 1 in 5 of those, that is{' '}
            <strong>{Math.round(failed / 5)} deliveries a day</strong> that arrive the first time.
          </li>
        </ul>

        <h2>What SwiftRoute Desk does about it</h2>
        <ul>
          <li>
            <strong>Morning:</strong> flags deliveries likely to fail and asks those customers to confirm or send a
            landmark.
          </li>
          <li>
            <strong>During the day:</strong> a rider reports a delay, and affected customers hear about it before they
            call.
          </li>
          <li>
            <strong>Whenever:</strong> “kab aayega?” gets a correct drafted reply in one click. Refunds and disputes go
            to a person.
          </li>
        </ul>
      </main>
    </div>
  );
}
