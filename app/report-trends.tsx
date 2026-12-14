'use client';
// Rendelésállomány vezetői nézetben (Havi kimutatás → Piac): mennyi a nyitott igény, mit és kinek kell gyártani,
// mennyire régiek a rendelések, és hogyan alakul az állomány.
import { budapestToday } from '../lib/model';
import { CalendarClock, ClipboardList, Hash, Hourglass, Users } from 'lucide-react';
import InfoDot from './info-dot';
import Block from './report-block';
import type { State } from '../lib/model';
import {
  orderSnapshot,
  captureOrderSnapshot,
  monthlyOrderSnapshots,
  datedOrderMonths,
  observedTrend,
} from '../lib/order-trends';
const f = (n: number | null) => (n === null ? '—' : n.toLocaleString('hu-HU', { maximumFractionDigits: 0 }));

function HBars({
  items,
  color,
  unit = 'db',
}: {
  items: { label: string; qty: number; sub?: string }[];
  color: string;
  unit?: string;
}) {
  const max = Math.max(1, ...items.map(i => i.qty)),
    total = items.reduce((n, i) => n + i.qty, 0);
  return items.length ? (
    <ul className="order-hbars">
      {items.map(i => (
        <li key={i.label}>
          <span className="order-hbars-label" title={i.label}>
            {i.label}
            {i.sub && <small>{i.sub}</small>}
          </span>
          <span className="order-hbars-track">
            <b style={{ width: Math.max(1, (i.qty / max) * 100) + '%', background: color }} />
          </span>
          <span className="order-hbars-val">
            {f(i.qty)} {unit}
            <small>{total ? Math.round((i.qty / total) * 100) : 0}%</small>
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="footnote">Nincs adat.</p>
  );
}
function MonthlyBars({ points, color = '#2a78d6' }: { points: { month: string; qty: number }[]; color?: string }) {
  const max = Math.max(1, ...points.map(p => p.qty));
  return points.length ? (
    <div className="trend-bars-scroll">
      <div className="trend-bars" style={{ minWidth: Math.max(320, points.length * 70) }}>
        {[...points]
          .sort((a, b) => a.month.localeCompare(b.month))
          .map(p => (
            <div key={p.month} className="trend-bar-column" title={`${p.month}: ${f(p.qty)} db`}>
              <strong>{f(p.qty)}</strong>
              <div className="trend-bar-space">
                <i style={{ height: Math.max(p.qty === 0 ? 1 : 3, (p.qty / max) * 120), background: color }} />
              </div>
              <span>{p.month}</span>
            </div>
          ))}
      </div>
    </div>
  ) : (
    <p className="footnote">Nincs elég dátumozott adat.</p>
  );
}
const top = (map: Map<string, number>, n: number) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([label, qty]) => ({ label, qty }));

export default function ReportTrends({ data }: { data: State }) {
  const file = data.manufacturing?.orders,
    history = data.manufacturing?.orderTrendHistory ?? [],
    today = budapestToday();
  const snapshots = monthlyOrderSnapshots(file ? captureOrderSnapshot(history, file, today) : history),
    trend = observedTrend(snapshots),
    created = datedOrderMonths(file?.rows ?? [], 'orderDate'),
    due = datedOrderMonths(file?.rows ?? [], 'dueDate');
  if (!file)
    return (
      <div className="report-trends">
        <div className="notice">Nincs aktív rendelési lista: Adatimport → Rendelések.</div>
      </div>
    );
  const rows = file.rows as { name: string; sku: string; qty: number; customer?: string; orderDate?: string }[];
  const total = rows.reduce((n, r) => n + r.qty, 0),
    byProduct = new Map<string, number>(),
    byCustomer = new Map<string, number>();
  for (const r of rows) {
    byProduct.set(r.name || r.sku, (byProduct.get(r.name || r.sku) ?? 0) + r.qty);
    if (r.customer?.trim()) byCustomer.set(r.customer.trim(), (byCustomer.get(r.customer.trim()) ?? 0) + r.qty);
  }
  // rendelések kora a rendelés dátumától: mennyi igény vár régóta
  const now = Date.parse(today),
    ages = [
      { label: '0–30 nap', max: 30, qty: 0 },
      { label: '31–60 nap', max: 60, qty: 0 },
      { label: '61–90 nap', max: 90, qty: 0 },
      { label: '91–180 nap', max: 180, qty: 0 },
      { label: '180 napnál régebbi', max: Infinity, qty: 0 },
    ];
  let undated = 0;
  for (const r of rows) {
    const t = r.orderDate ? Date.parse(r.orderDate) : NaN;
    if (!Number.isFinite(t)) {
      undated += r.qty;
      continue;
    }
    const days = Math.floor((now - t) / 86400000);
    ages.find(a => days <= a.max)!.qty += r.qty;
  }
  const old = ages.slice(2).reduce((n, a) => n + a.qty, 0),
    overdue = due.months.filter(p => p.month < today.slice(0, 7)).reduce((n, p) => n + p.qty, 0);
  return (
    <div className="report-trends">
      <div className="report-stat-tiles">
        <div className="report-stat">
          <ClipboardList size={20} />
          <span>Nyitott igény</span>
          <strong>{f(total)} db</strong>
          <InfoDot text={`Gyártásra váró rendelt mennyiség a legfrissebb lista szerint (${file.name}).`} />
        </div>
        <div className="report-stat">
          <Hash size={20} />
          <span>Rendelések · vevők</span>
          <strong>
            {f(orderSnapshot(file, today).orders)} · {f(byCustomer.size)}
          </strong>
          <InfoDot text="Egyedi rendelések és vevők száma a nyitott listában." />
        </div>
        <div className="report-stat">
          <Hourglass size={20} />
          <span>60 napnál régebbi igény</span>
          <strong>
            {f(old)} db <small>{total ? Math.round((old / total) * 100) : 0}%</small>
          </strong>
          <InfoDot text="A rendelés dátumától számítva 60 napnál régebben váró mennyiség – ezekre érdemes figyelni." />
        </div>
        <div className="report-stat">
          <CalendarClock size={20} />
          <span>{due.months.length ? 'Lejárt határidő' : 'Állomány iránya'}</span>
          <strong>{due.months.length ? f(overdue) + ' db' : trend.direction}</strong>
          <InfoDot
            text={
              due.months.length
                ? 'A mai hónapnál korábbi szállítási határidejű igény.'
                : trend.difference === null
                  ? 'A listában nincs határidő; az irányhoz legalább két havi állapot kell.'
                  : `Az utolsó havi állapotok között: ${trend.difference > 0 ? '+' : ''}${f(trend.difference)} db`
            }
          />
        </div>
      </div>
      <div className="report-block-pair">
        <Block
          title="Mit kell gyártani? · top 10 termék"
          info="A nyitott igény termékenként, a legnagyobbtól. A százalék a listán szereplők közötti arány."
        >
          <HBars items={top(byProduct, 10)} color="#2a78d6" />
        </Block>
        <Block title="Kiknek? · top 8 vevő" info="A nyitott igény vevőnként, a legnagyobbtól.">
          {byCustomer.size ? (
            <HBars items={top(byCustomer, 8)} color="#7a5bd1" />
          ) : (
            <p className="footnote">A listában nincs vevő megadva.</p>
          )}
        </Block>
      </div>
      <div className="report-block-pair">
        <Block
          title="Mióta várnak a rendelések?"
          info="A nyitott igény a rendelés dátumától eltelt idő szerint. A régi tételek magas aránya csúszásra utal."
        >
          <HBars items={ages.map(a => ({ label: a.label, qty: a.qty }))} color="#eb6834" />
          {undated > 0 && <p className="footnote">{f(undated)} db rendelési dátum nélkül</p>}
        </Block>
        <Block
          title="Új rendelések havonta"
          info="A nyitott lista tételei a rendelés hónapja szerint: mikor érkezett a még teljesítendő igény."
        >
          <MonthlyBars points={created.months.slice(-8)} color="#1baf7a" />
        </Block>
      </div>
      {snapshots.length >= 2 && (
        <Block
          title="Rendelésállomány alakulása"
          info="Havonta a legutolsó rendelésimport szerinti teljes nyitott igény."
        >
          <MonthlyBars points={snapshots.map(p => ({ month: p.month, qty: p.qty }))} />
        </Block>
      )}
    </div>
  );
}
