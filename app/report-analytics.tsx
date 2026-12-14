'use client';
// Vezetői kimutatás kiegészítő nézetei: összehasonlítás a mutatócsempéken, terv–tény eltérés, minőség és selejt.
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Actual, State } from '../lib/model';
import { dateAdd, hu } from '../lib/model';
import { num as fmt } from '../lib/format';
import {
  defectPareto,
  planVsActual,
  scrapByMonth,
  type MetricComparison,
  type PeriodComparison,
} from '../lib/report-analytics';
import './report-analytics.css';

const pctText = (p: number | null, digits = 0) => (p === null ? '—' : fmt(p, digits) + '%');
const signed = (n: number, digits = 0) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n), digits);
const monthName = (key: string) =>
  new Date(key + '-15T12:00:00').toLocaleDateString('hu-HU', { year: 'numeric', month: 'short' });

/** Lekerekített adatvégű vízszintes sáv (a bal oldal a nullvonalhoz simul). */
function hbar(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h / 2);
  if (w <= 0) return '';
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}
/** Lekerekített adatvégű függőleges oszlop (az alja a nullvonalhoz simul). */
function vbar(x: number, base: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h / 2);
  if (h <= 0) return '';
  const top = base - h;
  return `M${x},${base}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + w - rr}Q${x + w},${top} ${x + w},${top + rr}V${base}Z`;
}

type Tip = { x: number; y: number; content: ReactNode } | null;
function ChartFrame({ tip, children, label }: { tip: Tip; children: ReactNode; label: string }) {
  return (
    <div className="ra-chart" role="group" aria-label={label}>
      {children}
      {tip && (
        <div
          className="ra-tooltip"
          role="status"
          style={{ left: `${tip.x}%`, top: tip.y, transform: tip.x > 60 ? 'translate(-100%, 0)' : undefined }}
        >
          {tip.content}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Összehasonlítás a csempéken

function Delta({ percent, label, comparable }: { percent: number | null; label: string; comparable: boolean }) {
  if (percent === null || !comparable)
    return (
      <span className="ra-delta muted">
        <Minus size={13} aria-hidden />
        {label}: {percent === null ? 'nincs adat' : 'kevés adat'}
      </span>
    );
  const up = percent > 0.05,
    down = percent < -0.05,
    Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span className={'ra-delta ' + (up ? 'up' : down ? 'down' : 'flat')}>
      <Icon size={13} aria-hidden />
      <b>{signed(percent, Math.abs(percent) < 10 ? 1 : 0)}%</b> {label}
    </span>
  );
}

/** A mutatócsempe alá: változás az előző időszakhoz és a tavalyi azonos időszakhoz. */
export function KpiComparison({ metric, comparison }: { metric: MetricComparison; comparison: PeriodComparison }) {
  return (
    <div
      className="ra-deltas"
      title={
        `Előző időszak: ${comparison.previous.from} – ${comparison.previous.to} · ${comparison.previous.days} adatnap` +
        (metric.previous !== null ? ` · ${fmt(metric.previous)}` : '') +
        `\nTavaly: ${comparison.lastYear.from} – ${comparison.lastYear.to} · ${comparison.lastYear.days} adatnap` +
        (metric.lastYear !== null ? ` · ${fmt(metric.lastYear)}` : '')
      }
    >
      <Delta percent={metric.previousPercent} label="előző időszak" comparable={comparison.previousComparable} />
      <Delta percent={metric.lastYearPercent} label="tavaly" comparable={comparison.lastYearComparable} />
    </div>
  );
}

// ------------------------------------------------------------ Terv–tény

export function PlanActualPanel({
  data,
  records,
  from,
  to,
  machine,
  arm,
}: {
  data: State;
  records: Actual[];
  from: string;
  to: string;
  machine: string;
  arm: string;
}) {
  const result = useMemo(
    () => planVsActual(data.plans, records, from, to, machine, arm),
    [data.plans, records, from, to, machine, arm],
  );
  const [tip, setTip] = useState<Tip>(null);
  const rows = result.rows.filter(r => r.planned > 0 || r.actual > 0);
  const { total } = result;
  if (!result.hasPlans)
    return (
      <p className="notice">
        A kiválasztott időszakra nincs öntésterv. Az öntéstervező tervei 2026. október 26-tól érhetők el.
      </p>
    );
  const W = 900,
    left = 92,
    right = 150,
    rowH = 30,
    barH = 12,
    top = 8,
    H = top + rows.length * rowH + 8,
    max = Math.max(1, ...rows.map(r => Math.max(r.planned, r.actual))) * 1.05,
    x = (v: number) => left + (v / max) * (W - left - right);
  return (
    <section className="panel ra-panel">
      <div className="ra-summary">
        <div>
          <span>Teljesítés</span>
          <strong>{pctText(total.percent)}</strong>
          <small>tény / napi célok összege</small>
        </div>
        <div>
          <span>Eltérés</span>
          <strong>{total.planned ? signed(total.difference) + ' db' : '—'}</strong>
          <small>
            {fmt(total.actual)} db leöntve · {fmt(total.planned)} db cél
          </small>
        </div>
        <div>
          <span>Összevetett napok</span>
          <strong>{total.comparedDays}</strong>
          <small>tervvel és tényadattal</small>
        </div>
      </div>
      {total.missingTargetDays > 0 && (
        <p className="notice">
          {total.missingTargetDays} karnapon volt tervtétel napi célmennyiség nélkül; ezek kimaradnak az összevetésből.
        </p>
      )}
      {total.pendingDays > 0 && (
        <p className="footnote">
          {total.pendingDays} tervezett karnaphoz még nincs betöltött NormaX-tényadat; ezek a termelési fájl importja
          után kerülnek be.
        </p>
      )}
      {rows.length ? (
        <>
          <div className="ra-legend" aria-hidden>
            <span>
              <i className="ra-swatch actual" />
              Tény · leöntött termék
            </span>
            <span>
              <i className="ra-swatch target" />
              Napi célok összege
            </span>
          </div>
          <ChartFrame tip={tip} label="Terv–tény öntőkaronként">
            <svg viewBox={`0 0 ${W} ${H}`} className="ra-svg" onMouseLeave={() => setTip(null)}>
              <line x1={left} x2={left} y1={top - 4} y2={H - 6} className="ra-axis" />
              {rows.map((r, i) => {
                const y = top + i * rowH,
                  cy = y + rowH / 2,
                  show = () =>
                    setTip({
                      x: (x(Math.max(r.actual, r.planned)) / W) * 100,
                      y: y + rowH,
                      content: (
                        <>
                          <strong>{r.arm}</strong>
                          <span>Napi célok: {fmt(r.planned)} db</span>
                          <span>Leöntve ezeken a napokon: {fmt(r.actual)} db</span>
                          <span>
                            Eltérés: {signed(r.difference)} db · {pctText(r.percent)}
                          </span>
                          <span>{r.comparedDays} összevetett nap</span>
                          {r.actualAll > r.actual && (
                            <span>Terv nélküli napokon: +{fmt(r.actualAll - r.actual)} db</span>
                          )}
                        </>
                      ),
                    });
                return (
                  <g
                    key={r.arm}
                    tabIndex={0}
                    role="img"
                    aria-label={`${r.arm}: ${fmt(r.actual)} db a ${fmt(r.planned)} db célhoz képest, ${pctText(r.percent)}`}
                    onMouseEnter={show}
                    onFocus={show}
                    onBlur={() => setTip(null)}
                  >
                    <rect x={0} y={y} width={W} height={rowH} className="ra-hit" />
                    <text x={left - 10} y={cy + 4} textAnchor="end" className="ra-label">
                      {r.arm}
                    </text>
                    <path d={hbar(left, cy - barH / 2, x(r.actual) - left, barH)} className="ra-bar actual" />
                    {r.planned > 0 && (
                      <line x1={x(r.planned)} x2={x(r.planned)} y1={cy - 10} y2={cy + 10} className="ra-target" />
                    )}
                    <text x={W - right + 12} y={cy + 4} className="ra-value">
                      {pctText(r.percent)}
                      <tspan className="ra-value-sub">
                        {' '}
                        · {fmt(r.actual)}/{fmt(r.planned)} db
                      </tspan>
                    </text>
                  </g>
                );
              })}
            </svg>
          </ChartFrame>
        </>
      ) : (
        <p className="notice">A kiválasztott időszakban nincs olyan nap, amelyre napi cél és tényadat is van.</p>
      )}
      {result.weeks.length > 0 && (
        <details className="ra-table">
          <summary>Heti bontás és pontos értékek</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hét</th>
                  <th className="num">Napi célok összege</th>
                  <th className="num">Leöntött termék</th>
                  <th className="num">Eltérés</th>
                  <th className="num">Teljesítés</th>
                </tr>
              </thead>
              <tbody>
                {[...result.weeks].reverse().map(w => (
                  <tr key={w.week}>
                    <td>
                      {hu(w.week)} – {hu(dateAdd(w.week, 6))}
                    </td>
                    <td className="num">{fmt(w.planned)} db</td>
                    <td className="num">{fmt(w.actual)} db</td>
                    <td className="num">{signed(w.actual - w.planned)} db</td>
                    <td className="num">{pctText(w.percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <p className="footnote">
        Csak azok a karnapok számítanak, amelyekre az öntéstervben napi célmennyiség van és a NormaX-tényadat már be van
        töltve. A tény a kar „Szerszám szerelés” fázisú darabszáma, termékfajtától függetlenül.
      </p>
    </section>
  );
}

// ------------------------------------------------------------ Minőség

export function QualityPanel({
  data,
  records,
  from,
  to,
  machine,
  arm,
}: {
  data: State;
  records: Actual[];
  from: string;
  to: string;
  machine: string;
  arm: string;
}) {
  const months = useMemo(() => scrapByMonth(records, from, to, machine, arm), [records, from, to, machine, arm]);
  const pareto = useMemo(
    () => defectPareto(data.qualityEntries ?? [], from, to, machine),
    [data.qualityEntries, from, to, machine],
  );
  const [tip, setTip] = useState<Tip>(null),
    [paretoTip, setParetoTip] = useState<Tip>(null);
  const products = months.reduce((n, m) => n + m.products, 0),
    scrap = months.reduce((n, m) => n + m.scrap, 0),
    rate = products ? (scrap / products) * 100 : null;
  // Az alkalmazás konvenciója: a legfrissebb időszak balra.
  const shown = [...months].reverse();
  const W = 900,
    H = 220,
    left = 44,
    right = 8,
    top = 22,
    base = 186,
    maxRate = Math.max(0.1, ...months.map(m => m.rate ?? 0)) * 1.15,
    step = (W - left - right) / Math.max(1, shown.length),
    bw = Math.max(4, Math.min(22, step * 0.55)),
    y = (v: number) => base - (v / maxRate) * (base - top),
    peak = shown.reduce<number>((best, m, i) => ((m.rate ?? -1) > (shown[best]?.rate ?? -1) ? i : best), 0),
    labelEvery = Math.max(1, Math.ceil(shown.length / 8));
  const PW = 900,
    pLeft = 190,
    pRight = 160,
    pRow = 28,
    pH = 8 + pareto.rows.length * pRow,
    pMax = Math.max(1, ...pareto.rows.map(r => r.qty)),
    px = (v: number) => pLeft + (v / pMax) * (PW - pLeft - pRight);
  return (
    <section className="panel ra-panel">
      <div className="ra-summary">
        <div>
          <span>Selejtarány (NormaX)</span>
          <strong>{pctText(rate, 2)}</strong>
          <small>
            {fmt(scrap)} selejt / {fmt(products)} leöntött db
          </small>
        </div>
        <div>
          <span>Kézi hibabejegyzések</span>
          <strong>{fmt(pareto.total)} db</strong>
          <small>{pareto.entries} bejegyzés · Minőségügy menü</small>
        </div>
        <div>
          <span>Fő hibaok</span>
          <strong className="ra-text-value">{pareto.rows[0]?.defect ?? '—'}</strong>
          <small>{pareto.rows[0] ? pctText(pareto.rows[0].share) + ' a hibás darabokból' : 'nincs bejegyzés'}</small>
        </div>
      </div>
      <h3 className="ra-heading">Selejtarány havonta · NormaX selejt / leöntött termék</h3>
      {shown.length ? (
        <ChartFrame tip={tip} label="Selejtarány havonta, a legfrissebb hónap balra">
          <svg viewBox={`0 0 ${W} ${H}`} className="ra-svg" onMouseLeave={() => setTip(null)}>
            {[0, 0.5, 1].map(f => (
              <g key={f}>
                <line x1={left} x2={W - right} y1={y(maxRate * f)} y2={y(maxRate * f)} className="ra-grid" />
                <text x={left - 6} y={y(maxRate * f) + 4} textAnchor="end" className="ra-tick">
                  {fmt(maxRate * f, 2)}%
                </text>
              </g>
            ))}
            {shown.map((m, i) => {
              const cx = left + step * (i + 0.5),
                h = m.rate === null ? 0 : base - y(m.rate),
                show = () =>
                  setTip({
                    x: (cx / W) * 100,
                    y: 8,
                    content: (
                      <>
                        <strong>{monthName(m.key)}</strong>
                        <span>Selejtarány: {pctText(m.rate, 2)}</span>
                        <span>
                          {fmt(m.scrap)} selejt · {fmt(m.products)} leöntött db
                        </span>
                      </>
                    ),
                  });
              return (
                <g
                  key={m.key}
                  tabIndex={0}
                  role="img"
                  aria-label={`${monthName(m.key)}: selejtarány ${pctText(m.rate, 2)}`}
                  onMouseEnter={show}
                  onFocus={show}
                  onBlur={() => setTip(null)}
                >
                  <rect x={cx - step / 2} y={top} width={step} height={base - top + 30} className="ra-hit" />
                  <path d={vbar(cx - bw / 2, base, bw, Math.max(h, m.scrap > 0 ? 2 : 0))} className="ra-bar scrap" />
                  {m.rate !== null && (
                    <text x={cx} y={base - h - 6} textAnchor="middle" className="ra-direct">
                      {fmt(m.rate, 2)}%
                    </text>
                  )}
                  {(i % labelEvery === 0 || i === shown.length - 1) && (
                    <text x={cx} y={base + 18} textAnchor="middle" className="ra-tick">
                      {m.key}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={left} x2={W - right} y1={base} y2={base} className="ra-axis" />
          </svg>
        </ChartFrame>
      ) : (
        <p className="notice">Nincs leöntött termékadat a kiválasztott időszakra.</p>
      )}
      <h3 className="ra-heading">Hibaokok · kézi minőségügyi bejegyzések (Pareto)</h3>
      {pareto.rows.length ? (
        <ChartFrame tip={paretoTip} label="Hibaokok csökkenő sorrendben">
          <svg viewBox={`0 0 ${PW} ${pH}`} className="ra-svg" onMouseLeave={() => setParetoTip(null)}>
            <line x1={pLeft} x2={pLeft} y1={2} y2={pH - 4} className="ra-axis" />
            {pareto.rows.map((r, i) => {
              const yy = 4 + i * pRow,
                cy = yy + pRow / 2,
                show = () =>
                  setParetoTip({
                    x: (px(r.qty) / PW) * 100,
                    y: yy + pRow,
                    content: (
                      <>
                        <strong>{r.defect}</strong>
                        <span>
                          {fmt(r.qty)} hibás db · {r.entries} bejegyzés
                        </span>
                        <span>
                          Arány: {pctText(r.share, 1)} · halmozott: {pctText(r.cumulative, 1)}
                        </span>
                      </>
                    ),
                  });
              return (
                <g
                  key={r.defect}
                  tabIndex={0}
                  role="img"
                  aria-label={`${r.defect}: ${fmt(r.qty)} db, ${pctText(r.share, 1)}`}
                  onMouseEnter={show}
                  onFocus={show}
                  onBlur={() => setParetoTip(null)}
                >
                  <rect x={0} y={yy} width={PW} height={pRow} className="ra-hit" />
                  <text x={pLeft - 10} y={cy + 4} textAnchor="end" className="ra-label">
                    {r.defect.length > 28 ? r.defect.slice(0, 27) + '…' : r.defect}
                  </text>
                  <path d={hbar(pLeft, cy - 6, px(r.qty) - pLeft, 12)} className="ra-bar defect" />
                  <text x={PW - pRight + 12} y={cy + 4} className="ra-value">
                    {fmt(r.qty)} db
                    <tspan className="ra-value-sub">
                      {' '}
                      · {pctText(r.share)} · Σ {pctText(r.cumulative)}
                    </tspan>
                  </text>
                </g>
              );
            })}
          </svg>
        </ChartFrame>
      ) : (
        <p className="notice">
          A kiválasztott időszakra nincs kézi minőségügyi hibabejegyzés. Ez nem jelent igazoltan hibamentes termelést.
        </p>
      )}
      <details className="ra-table">
        <summary>Havi selejt pontos értékei</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Hónap</th>
                <th className="num">Leöntött termék</th>
                <th className="num">Selejt (NormaX)</th>
                <th className="num">Selejtarány</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(m => (
                <tr key={m.key}>
                  <td>{m.key}</td>
                  <td className="num">{fmt(m.products)} db</td>
                  <td className="num">{fmt(m.scrap)} db</td>
                  <td className="num">{pctText(m.rate, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="footnote">
        Két külön forrás: a selejtarány a NormaX „Selejt” oszlopából, a hibaokok a Minőségügy menüben kézzel rögzített
        bejegyzésekből származnak; a kettő nem adódik össze. A hibaokok gépszűrője a bejegyzés gépére vonatkozik.
      </p>
    </section>
  );
}
