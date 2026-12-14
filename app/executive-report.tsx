'use client';
// Vezetői összefoglaló: prezentációra szánt, diaszerű kimutatás (képernyőn, teljes képernyős módban és PDF-ben).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartColumn,
  Gauge,
  LayoutDashboard,
  TrendingUp,
  Trophy,
  UserRound,
  Users,
  type LucideIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  CircleCheck,
  Lightbulb,
  Maximize2,
  Minus,
  Printer,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ExecutiveReport as Report, ForecastSeries, Kpi, Person, TopProduct } from '../lib/executive-report';
import InfoDot from './info-dot';
import EmployeeAvatar from './employee-avatar';
import { useEmployeePhotos } from './use-employee-photos';
import { MONTHS_SHORT as MONTHS } from '../lib/format';
import './executive-report.css';

const EXCLUDED_KEY = 'hd-exec-excluded';
const nf = (n: number, d = 0) => n.toLocaleString('hu-HU', { maximumFractionDigits: d, minimumFractionDigits: d });
const big = (n: number) => (Math.abs(n) >= 100_000 ? nf(n / 1000, 0) + ' e' : nf(n));
// oszlopfeliratokhoz: rövid szám (10 000 felett ezresben)
const compact = (n: number) => (Math.abs(n) >= 10_000 ? nf(n / 1000, Math.abs(n) >= 100_000 ? 0 : 1) + ' e' : nf(n));
const monthLabel = (m: string, year = false) =>
  `${year ? m.slice(0, 4) + '. ' : ''}${MONTHS[Number(m.slice(5, 7)) - 1]}.`;
const huDate = (d: string) => d.replaceAll('-', '. ') + '.';

export const SLIDE_IDS = ['summary', 'trend', 'efficiency', 'products', 'people', 'teams', 'forecast'] as const;
export type SlideId = (typeof SLIDE_IDS)[number];

/**
 * Vezetői diák.
 * - `mode="slides"`: csak az `only` diák látszanak (a Havi kimutatás egy-egy kategóriájában), dián a bemutató-kapcsolóval;
 * - `mode="picker"`: diaválasztó csempék, prezentáció és PDF (nyomtatáskor a kiválasztott diák teljes tartalommal).
 */
export default function ExecutiveReport({
  from,
  to,
  machine,
  scope,
  only,
  mode = 'slides',
  collapsed = [],
}: {
  /** diák, amelyek összecsukva indulnak (a fejlécre kattintva nyithatók) */
  collapsed?: SlideId[];
  from: string;
  to: string;
  machine: string;
  scope: string;
  only?: SlideId[];
  mode?: 'slides' | 'picker';
}) {
  const [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [present, setPresent] = useState(false),
    [closed, setClosed] = useState<string[]>(collapsed),
    [slide, setSlide] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const r = await fetch(`/api/reports/executive?from=${from}&to=${to}&machine=${encodeURIComponent(machine)}`, {
          signal: ctrl.signal,
        });
        const j = (await r.json()) as { report?: Report; error?: string };
        if (!r.ok || !j.report) throw Error(j.error || 'A vezetői összefoglaló nem tölthető be.');
        setReport(j.report);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [from, to, machine]);

  const allSlides = useMemo(() => (report ? buildSlides(report, scope) : []), [report, scope]);
  // A bemutatóból kihagyott diák (gépenként megjegyezve): a prezentáció és a PDF csak a kiválasztottakat tartalmazza.
  const [excluded, setExcluded] = useState<string[]>([]);
  useEffect(() => {
    try {
      setExcluded(JSON.parse(localStorage.getItem(EXCLUDED_KEY) ?? '[]'));
    } catch {
      /* nincs mentett választás */
    }
  }, []);
  function toggleSlide(id: string) {
    setExcluded(cur => {
      const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
      try {
        localStorage.setItem(EXCLUDED_KEY, JSON.stringify(next));
      } catch {
        /* privát ablak */
      }
      return next;
    });
  }
  const slides = allSlides.filter(s => !excluded.includes(s.id));
  // Prezentáció mód: teljes képernyő, nyilakkal lapozható diák
  useEffect(() => {
    if (!present) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ')
        setSlide(s => Math.min(slides.length - 1, s + 1));
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setSlide(s => Math.max(0, s - 1));
      if (e.key === 'Escape') stop();
    };
    const exit = () => !document.fullscreenElement && setPresent(false);
    window.addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', exit);
    return () => {
      window.removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', exit);
    };
  }, [present, slides.length]);
  // Vetítéskor a dia mindig kiférjen egy képernyőre: ha magasabb, arányosan kicsinyítjük.
  useEffect(() => {
    if (!present) return;
    const fit = () => {
      const el = root.current?.querySelector<HTMLElement>('.exec-slide:not([hidden]) .exec-slide-body');
      if (!el) return;
      el.style.zoom = '1';
      const top = el.getBoundingClientRect().top,
        avail = window.innerHeight - top - 76;
      if (el.scrollHeight > avail && avail > 100) el.style.zoom = String(Math.max(0.35, avail / el.scrollHeight));
    };
    const t = setTimeout(fit, 60);
    window.addEventListener('resize', fit);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', fit);
      root.current?.querySelectorAll<HTMLElement>('.exec-slide-body').forEach(el => (el.style.zoom = ''));
    };
  }, [present, slide, report, slides.length]);
  function start() {
    setSlide(0);
    setPresent(true);
    root.current?.requestFullscreen?.().catch(() => undefined);
  }
  function stop() {
    setPresent(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }

  const picker = mode === 'picker' && !present;
  // Képernyőn: diák-nézetben a kategória diái; prezentációban a bemutatóba vett diák; választóban csak nyomtatáskor.
  const shown = present ? slides : picker ? slides : allSlides.filter(s => !only || only.includes(s.id as SlideId));
  return (
    <div ref={root} className={'exec' + (present ? ' exec-present' : '') + (picker ? ' exec-picker-mode' : '')}>
      {picker && (
        <>
          <div className="exec-toolbar">
            <span>
              <b>{slides.length}</b> / {allSlides.length} dia a bemutatóban
              {loading ? ' · frissítés…' : report ? ` · ${report.dataDays} adatnap` : ''}
            </span>
            <button className="button primary" disabled={!report || !slides.length} onClick={start}>
              <Maximize2 size={15} /> Prezentáció
            </button>
            <button className="button" disabled={!report || !slides.length} onClick={() => window.print()}>
              <Printer size={15} /> PDF
            </button>
          </div>
          <div className="exec-picker" role="group" aria-label="Diák a bemutatóban">
            {allSlides.map(s => {
              const on = !excluded.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={'exec-pick' + (on ? ' on' : '')}
                  aria-pressed={on}
                  onClick={() => toggleSlide(s.id)}
                >
                  <span className="exec-pick-icon">
                    <s.Icon size={22} />
                  </span>
                  <span className="exec-pick-title">{s.short}</span>
                  <span className="exec-pick-state">{on ? <Eye size={15} /> : <EyeOff size={15} />}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {error && <div className="error">{error}</div>}
      {!report && !error && <div className="notice">Betöltés…</div>}
      {report && (
        <div className={'exec-deck' + (loading ? ' is-loading' : '') + (picker ? ' exec-print-only' : '')}>
          {shown.map((s, i) => (
            <section
              key={s.id}
              className={'exec-slide' + (!present && !picker && excluded.includes(s.id) ? ' out' : '')}
              hidden={present && i !== slide}
              aria-label={s.title}
            >
              <header className="exec-slide-head">
                <div>
                  <span className="exec-kicker">
                    {present ? `${i + 1} / ${slides.length} · ` : ''}
                    {s.kicker}
                  </span>
                  <h2>
                    {!present && !picker ? (
                      <button
                        type="button"
                        className="exec-collapse"
                        aria-expanded={!closed.includes(s.id)}
                        title={closed.includes(s.id) ? 'Lenyitás' : 'Összecsukás'}
                        onClick={() => setClosed(c => (c.includes(s.id) ? c.filter(x => x !== s.id) : [...c, s.id]))}
                      >
                        {s.title}
                        <ChevronDown size={18} className={closed.includes(s.id) ? 'shut' : ''} />
                      </button>
                    ) : (
                      s.title
                    )}{' '}
                    {!present && s.info && <InfoDot text={s.info} />}
                  </h2>
                </div>
                <span className="exec-period">
                  {huDate(report.from)} – {huDate(report.to)} · {scope}
                </span>
                {!present && !picker && (
                  <button
                    type="button"
                    className={'exec-include' + (excluded.includes(s.id) ? '' : ' on')}
                    aria-pressed={!excluded.includes(s.id)}
                    title={excluded.includes(s.id) ? 'Felvétel a bemutatóba' : 'Kihagyás a bemutatóból'}
                    onClick={() => toggleSlide(s.id)}
                  >
                    {excluded.includes(s.id) ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                )}
              </header>
              {!(closed.includes(s.id) && !present && !picker) && <div className="exec-slide-body">{s.body}</div>}
            </section>
          ))}
        </div>
      )}
      {present && (
        <nav className="exec-pager" aria-label="Diák lapozása">
          <button
            className="icon-button"
            aria-label="Előző dia"
            disabled={slide === 0}
            onClick={() => setSlide(slide - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span>
            {slide + 1} / {slides.length}
          </span>
          <button
            className="icon-button"
            aria-label="Következő dia"
            disabled={slide >= slides.length - 1}
            onClick={() => setSlide(slide + 1)}
          >
            <ChevronRight size={18} />
          </button>
          <button className="icon-button" aria-label="Kilépés a prezentációból" onClick={stop}>
            <X size={18} />
          </button>
        </nav>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- diák

type Slide = {
  id: SlideId;
  kicker: string;
  title: string;
  /** rövid név a diaválasztó csempén */
  short: string;
  Icon: LucideIcon;
  /** magyarázat info buborékban */
  info?: string;
  body: ReactNode;
};
function buildSlides(r: Report, scope: string): Slide[] {
  const hero = r.kpis.filter(k => k.key !== 'changes');
  const cmp =
    `Összehasonlítás: előző időszak ${huDate(r.previous.from)} – ${huDate(r.previous.to)}` +
    (r.previous.comparable ? '' : ' (kevés adat, nem összevethető)') +
    `; tavaly ${huDate(r.lastYear.from)} – ${huDate(r.lastYear.to)}` +
    (r.lastYear.comparable ? '' : ' (kevés adat, nem összevethető)') +
    `. ${scope}.`;
  const list: Slide[] = [
    {
      id: 'summary',
      kicker: 'Összefoglaló',
      title: 'Az időszak röviden',
      short: 'Összefoglaló',
      Icon: LayoutDashboard,
      info: cmp,
      body: (
        <>
          <div className="exec-kpis">
            {hero.map(k => (
              <KpiTile key={k.key} k={k} r={r} />
            ))}
          </div>
          <div className="exec-insights">
            <h3>
              <Lightbulb size={17} /> Főbb megállapítások
            </h3>
            <ul>
              {r.insights.slice(0, 4).map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </>
      ),
    },
    {
      id: 'trend',
      kicker: 'Termelés',
      title: 'Karszám és darabszám az elmúlt 13 hónapban',
      short: '13 havi trend',
      Icon: ChartColumn,
      info: 'A kiemelt oszlopok a vizsgált időszak hónapjai; a halványabb oszlop hiányos hónap.',
      body: (
        <>
          <div className={r.trend.some(m => m.kg !== null) ? 'exec-grid-3' : 'exec-grid-2'}>
            <MonthBars
              title="Karszám"
              unit="alkalom"
              data={r.trend.map(m => ({ month: m.month, value: m.loads, partial: m.partial }))}
              r={r}
            />
            <MonthBars
              title="Leöntött darab"
              unit="db"
              data={r.trend.map(m => ({ month: m.month, value: m.products, partial: m.partial }))}
              r={r}
            />
            {r.trend.some(m => m.kg !== null) && (
              <MonthBars
                title="Felhasznált alapanyag"
                unit="kg"
                data={r.trend.map(m => ({ month: m.month, value: m.kg, partial: m.partial }))}
                r={r}
              />
            )}
          </div>
        </>
      ),
    },
    {
      id: 'efficiency',
      kicker: 'Hatékonyság',
      title: 'Hatékonysági mutatók és gépek megoszlása',
      short: 'Hatékonyság',
      Icon: Gauge,
      info: 'Az arányszámok fölé állva látszik a számítás módja. A gépmegoszlás az „Összes gép” szűrővel látható.',
      body: (
        <>
          <div className="exec-ratios">
            {r.ratios.map(x => (
              <div key={x.key} className="exec-ratio" title={x.hint}>
                <span>{x.label}</span>
                <strong>{x.value === null ? '—' : nf(x.value, x.value < 10 ? 2 : 1)}</strong>
                <small>{x.unit}</small>
                <Delta
                  value={
                    x.value !== null && x.previous !== null && x.previous > 0
                      ? ((x.value - x.previous) / x.previous) * 100
                      : null
                  }
                  label="előző időszak"
                />
              </div>
            ))}
          </div>
          <MachineSplit r={r} />
        </>
      ),
    },
    {
      id: 'products',
      kicker: 'Termékek',
      title: 'Top 10 termék',
      short: 'Top termékek',
      Icon: Trophy,
      info: `${r.productCount} különböző termék, ${nf(r.productTotal)} névvel rögzített darab; a részesedés ehhez viszonyít. Fedelek nélkül (külön kimutatás). A várható jövő havi érték tájékoztató becslés: az utolsó 3 havi részesedés × a darabszám-előrejelzés.`,
      body: <TopProducts r={r} />,
    },
    {
      id: 'people',
      kicker: 'Kollégák',
      title: 'Kollégák egyéni teljesítménye',
      short: 'Kollégák',
      Icon: UserRound,
      info: `${r.peopleCount} kolléga rögzített teljesítménye, az első 15 látható. Eltérő gépeken és termékeken dolgoznak, ezért a darabszám nem közvetlen hatékonysági rangsor.`,
      body: <People r={r} />,
    },
    {
      id: 'teams',
      kicker: 'Csapatok',
      title: 'Gépkezelő csapatok teljesítménye',
      short: 'Csapatok',
      Icon: Users,
      info: 'Normateljesítés = a csapat karszáma ÷ a napokra érvényes közös norma (kézi napi gépcél esetén az). A sávon a jelölő a 100%.',
      body: <Teams r={r} />,
    },
    {
      id: 'forecast',
      kicker: 'Előrejelzés',
      title: 'Várható termelés a következő 6 hónapban',
      short: 'Előrejelzés',
      Icon: TrendingUp,
      info: 'Szezonális becslés a tavalyi azonos hónapból, szükség esetén éves trendkorrekcióval. A sáv a visszamérés hibájából számolt bizonytalanság, a pontosság az elmúlt hónapokra visszamért találati arány. Alapanyag-igény = karszám-előrejelzés × az utolsó teljes hónapok kg/kar aránya.',
      body: <Forecast r={r} />,
    },
  ];
  return list;
}

// ---------------------------------------------------------------- építőelemek

function Delta({ value, label, invert = false }: { value: number | null; label: string; invert?: boolean }) {
  if (value === null) return <span className="exec-delta none">— {label}</span>;
  const flat = Math.abs(value) < 0.5,
    up = value > 0,
    good = flat ? null : invert ? !up : up;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={'exec-delta ' + (good === null ? 'flat' : good ? 'up' : 'down')} title={label}>
      <Icon size={13} />
      {up && !flat ? '+' : ''}
      {nf(value, 1)}% <em>{label}</em>
    </span>
  );
}

function KpiTile({ k, r }: { k: Kpi; r: Report }) {
  return (
    <div className={'exec-kpi exec-kpi-' + k.key}>
      <span className="exec-kpi-label">{k.label}</span>
      <strong>
        {k.value === null ? '—' : big(k.value)}
        <small>{k.unit}</small>
      </strong>
      <span className="exec-kpi-note">
        {k.perDay !== null ? `${nf(k.perDay, k.perDay < 10 ? 1 : 0)} ${k.unit} / nap` : (k.note ?? '')}
      </span>
      <div className="exec-kpi-deltas">
        <Delta value={r.previous.comparable ? k.previousPercent : null} label="előző időszak" />
        <Delta value={r.lastYear.comparable ? k.lastYearPercent : null} label="tavaly" />
      </div>
    </div>
  );
}

type Tip = { x: number; y: number; title: string; lines: string[] } | null;
function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="exec-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <strong>{tip.title}</strong>
      {tip.lines.map(l => (
        <span key={l}>{l}</span>
      ))}
    </div>
  );
}

/** Havi oszlopdiagram egy mérőszámra (egy tengely, vékony lekerekített oszlopok, egérrel értékek). */
function MonthBars({
  title,
  unit,
  data,
  r,
}: {
  title: string;
  unit: string;
  data: { month: string; value: number | null; partial: boolean }[];
  r: Report;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const W = 560,
    H = 210,
    padL = 44,
    padB = 26,
    padT = 14;
  const max = Math.max(1, ...data.map(d => d.value ?? 0)),
    step = niceStep(max),
    top = Math.ceil(max / step) * step,
    bw = (W - padL - 8) / data.length,
    y = (v: number) => padT + (H - padT - padB) * (1 - v / top);
  const inRange = (m: string) => m >= r.from.slice(0, 7) && m <= r.to.slice(0, 7);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return (
    <figure className="exec-chart">
      <figcaption>
        {title} <small>{unit}</small>
      </figcaption>
      <div className="exec-chart-box" onMouseLeave={() => setTip(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} havonta`}>
          {ticks.map(t => (
            <g key={t}>
              <line className="exec-grid" x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} />
              <text className="exec-axis" x={padL - 6} y={y(t) + 4} textAnchor="end">
                {big(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = padL + i * bw + bw * 0.2,
              w = Math.max(4, bw * 0.6),
              v = d.value ?? 0,
              h = H - padB - y(v);
            return (
              <g key={d.month}>
                {d.value !== null && (
                  <path
                    className={'exec-bar' + (inRange(d.month) ? ' focus' : '') + (d.partial ? ' partial' : '')}
                    d={roundedBar(x, y(v), w, h)}
                  />
                )}
                {d.value !== null && (
                  <text
                    className={'exec-val' + (inRange(d.month) ? ' focus' : '')}
                    x={x + w / 2}
                    y={y(v) - 4}
                    textAnchor="middle"
                  >
                    {compact(d.value)}
                  </text>
                )}
                <text className="exec-axis" x={x + w / 2} y={H - 8} textAnchor="middle">
                  {d.month.slice(5) === '01' || i === 0
                    ? monthLabel(d.month, true).replace('. ', "'").slice(2)
                    : monthLabel(d.month)}
                </text>
                <rect
                  className="exec-hit"
                  x={padL + i * bw}
                  y={padT}
                  width={bw}
                  height={H - padT - padB}
                  onMouseMove={e => {
                    const box = (e.currentTarget.ownerSVGElement!.parentElement as HTMLElement).getBoundingClientRect();
                    setTip({
                      x: e.clientX - box.left,
                      y: e.clientY - box.top,
                      title: monthLabel(d.month, true),
                      lines: [
                        d.value === null ? 'Nincs adat' : `${nf(d.value)} ${unit}`,
                        ...(d.partial ? ['Hiányos hónap'] : []),
                      ],
                    });
                  }}
                />
              </g>
            );
          })}
          <line className="exec-baseline" x1={padL} x2={W - 4} y1={H - padB} y2={H - padB} />
        </svg>
        <Tooltip tip={tip} />
      </div>
    </figure>
  );
}

function MachineSplit({ r }: { r: Report }) {
  if (r.machines.length < 2)
    return <p className="exec-foot">A gépek szerinti megoszlás az „Összes gép” szűrővel látható.</p>;
  const rows = [
    { label: 'Karszám', key: 'loadShare' as const, abs: 'loads' as const, unit: 'alkalom' },
    { label: 'Leöntött darab', key: 'productShare' as const, abs: 'products' as const, unit: 'db' },
  ];
  return (
    <figure className="exec-chart">
      <figcaption>Gépek megoszlása</figcaption>
      <div className="exec-legend">
        {r.machines.map((m, i) => (
          <span key={m.machine}>
            <i className={'sw s' + (i + 1)} /> {m.machine}
          </span>
        ))}
      </div>
      {rows.map(row => (
        <div key={row.key} className="exec-split">
          <span className="exec-split-label">{row.label}</span>
          <div className="exec-split-bar">
            {r.machines.map((m, i) =>
              m[row.key] > 0 ? (
                <div
                  key={m.machine}
                  className={'seg s' + (i + 1)}
                  style={{ width: m[row.key] + '%' }}
                  title={`${m.machine}: ${nf(m[row.abs])} ${row.unit} (${nf(m[row.key], 1)}%)`}
                >
                  {m[row.key] >= 12 ? (
                    <span>
                      {m.machine} · {nf(m[row.abs])} ({nf(m[row.key], 0)}%)
                    </span>
                  ) : (
                    m[row.key] >= 5 && <span>{nf(m[row.key], 0)}%</span>
                  )}
                </div>
              ) : null,
            )}
          </div>
        </div>
      ))}
    </figure>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const W = 90,
    H = 26,
    max = Math.max(1, ...values),
    pts = values.map((v, i) => `${(i / (values.length - 1)) * (W - 4) + 2},${H - 3 - (v / max) * (H - 6)}`);
  return (
    <svg className="exec-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={pts.join(' ')} />
      <circle cx={pts.at(-1)!.split(',')[0]} cy={pts.at(-1)!.split(',')[1]} r="2.5" />
    </svg>
  );
}

function TopProducts({ r }: { r: Report }) {
  if (!r.topProducts.length) return <p className="notice">Az időszakra nincs termékenkénti adat.</p>;
  const max = r.topProducts[0].qty;
  const rank = (p: TopProduct) =>
    p.previousRank === null ? (
      <span className="exec-rank new">új</span>
    ) : p.previousRank > p.rank ? (
      <span className="exec-rank up">▲ {p.previousRank - p.rank}</span>
    ) : p.previousRank < p.rank ? (
      <span className="exec-rank down">▼ {p.rank - p.previousRank}</span>
    ) : (
      <span className="exec-rank flat">=</span>
    );
  return (
    <>
      <div className="exec-rows">
        <div className="exec-row exec-row-head">
          <span>#</span>
          <span>Termék</span>
          <span>Darab · részesedés</span>
          <span>Változás</span>
          <span>Havi trend</span>
          <span title="A termék utolsó 3 havi részesedése × a darabszám-előrejelzés">Várható jövő hónap</span>
        </div>
        {r.topProducts.map(p => (
          <div key={p.name} className="exec-row">
            <span className="exec-num">{p.rank}.</span>
            <span className="exec-name" title={p.name}>
              {p.name} {rank(p)}
            </span>
            <span className="exec-barcell">
              <i style={{ width: (p.qty / max) * 100 + '%' }} />
              <b>
                {nf(p.qty)} db <em>{nf(p.share, 1)}%</em>
              </b>
            </span>
            <span>
              <Delta value={r.previous.comparable ? p.changePercent : null} label="" />
            </span>
            <span>
              <Spark values={p.monthly.map(m => m.qty)} />
            </span>
            <span className="exec-num">{p.nextMonth === null ? '—' : '≈ ' + nf(p.nextMonth) + ' db'}</span>
          </div>
        ))}
      </div>
      {(r.rising.length > 0 || r.falling.length > 0) && (
        <div className="exec-grid-2 exec-movers">
          <MoverList title="Legnagyobb növekedés" items={r.rising} up />
          <MoverList title="Legnagyobb csökkenés" items={r.falling} />
        </div>
      )}
    </>
  );
}

function MoverList({ title, items, up = false }: { title: string; items: Report['rising']; up?: boolean }) {
  return (
    <div className="exec-movers-list">
      <h3>
        {up ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />} {title}
      </h3>
      {items.length ? (
        <ol>
          {items.map(m => (
            <li key={m.name}>
              <span title={m.name}>{m.name}</span>
              <b className={up ? 'up' : 'down'}>
                {up ? '+' : ''}
                {nf(m.change)} db
              </b>
              <small>
                {nf(m.previous)} → {nf(m.qty)}
              </small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="exec-foot">Nincs ilyen termék.</p>
      )}
    </div>
  );
}

function People({ r }: { r: Report }) {
  const photos = useEmployeePhotos();
  const [sort, setSort] = useState<'products' | 'productsPerDay' | 'loads'>('products');
  if (!r.people.length) return <p className="notice">Nincs dolgozónkénti adat az időszakra.</p>;
  const list = [...r.people].sort((a, b) => b[sort] - a[sort]).slice(0, 15),
    max = Math.max(1, ...list.map(p => p[sort]));
  const value = (p: Person) =>
    sort === 'products'
      ? `${nf(p.products)} db`
      : sort === 'loads'
        ? `${nf(p.loads)} kar`
        : `${nf(p.productsPerDay, 1)} db/nap`;
  return (
    <>
      <div className="segmented exec-sort" role="radiogroup" aria-label="Rangsor alapja">
        {(
          [
            ['products', 'Leöntött darab'],
            ['productsPerDay', 'Darab / ledolgozott nap'],
            ['loads', 'Karszám'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="radio"
            aria-checked={sort === k}
            className={sort === k ? 'selected' : ''}
            onClick={() => setSort(k)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="exec-rows people">
        <div className="exec-row exec-row-head">
          <span>#</span>
          <span>Kolléga</span>
          <span>Teljesítmény</span>
          <span>Napok</span>
          <span>Változás</span>
          <span>Csapat · gép</span>
        </div>
        {list.map((p, i) => (
          <div key={p.name} className="exec-row">
            <span className="exec-num">{i + 1}.</span>
            <span className="exec-name exec-person">
              <EmployeeAvatar name={p.name} photos={photos} size="medium" />
              {p.name}
            </span>
            <span className="exec-barcell">
              <i style={{ width: (p[sort] / max) * 100 + '%' }} />
              <b>{value(p)}</b>
            </span>
            <span className="exec-num">{p.days}</span>
            <span>
              <Delta value={r.previous.comparable ? p.changePercent : null} label="" />
            </span>
            <span className="exec-muted">{[p.team, p.machines.join(', ')].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Teams({ r }: { r: Report }) {
  const photos = useEmployeePhotos();
  if (!r.teams.length)
    return <p className="notice">Nincs csapateredmény. Csapatok: Törzsadatok → Gépkezelő csapatok.</p>;
  const status = (p: number | null) =>
    p === null
      ? { cls: 'none', label: 'Nincs norma', Icon: Minus }
      : p >= 100
        ? { cls: 'good', label: 'Norma teljesítve', Icon: CircleCheck }
        : p >= 90
          ? { cls: 'warning', label: 'Norma közelében', Icon: TriangleAlert }
          : { cls: 'critical', label: 'Norma alatt', Icon: CircleAlert };
  const maxProducts = Math.max(1, ...r.teams.map(t => t.products)),
    maxLoads = Math.max(1, ...r.teams.map(t => t.loads)),
    byOutput = [...r.teams].sort((a, b) => b.products - a.products || b.loads - a.loads);
  return (
    <>
      {r.teamsRetro && (
        <p className="exec-note">
          A csapatok később kezdődnek, mint az időszak: visszamenőleg a jelenlegi összeállítással és normával számolva.
        </p>
      )}
      <div className="exec-team-chart" role="img" aria-label="Csapatok összesített termelése">
        <div className="exec-team-chart-legend">
          <span>
            <i className="p" /> Leöntött darab
          </span>
          <span>
            <i className="l" /> Karszám
          </span>
          <small>a két tag számai összesítve</small>
        </div>
        {byOutput.map(t => (
          <div key={'c' + t.name} className="exec-team-chart-row">
            <span className="exec-team-chart-name" title={t.members.join(' + ')}>
              <span className="exec-team-faces">
                {t.members.map(m => (
                  <EmployeeAvatar key={m} name={m} photos={photos} size="medium" />
                ))}
              </span>
              <span>{t.name}</span>
            </span>
            <div className="exec-team-chart-bars">
              <div>
                <b className="p" style={{ width: Math.max(1, (t.products / maxProducts) * 100) + '%' }} />
                <em>{nf(t.products)} db</em>
              </div>
              <div>
                <b className="l" style={{ width: Math.max(1, (t.loads / maxLoads) * 100) + '%' }} />
                <em>{nf(t.loads)} kar</em>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="exec-teams">
        {r.teams.map((t, i) => {
          const s = status(t.percent);
          return (
            <div key={t.name + i} className="exec-team">
              <div className="exec-team-head">
                <strong>
                  {i + 1}. {t.name}
                </strong>
                <span className="exec-muted">{t.machine}</span>
              </div>
              <div className="exec-team-pct">
                {t.percent === null ? '—' : nf(t.percent, 0) + '%'}
                <span className={'exec-status ' + s.cls}>
                  <s.Icon size={13} /> {s.label}
                </span>
              </div>
              <div className="exec-meter" aria-hidden="true">
                <i className={s.cls} style={{ width: Math.min(100, (t.percent ?? 0) / 1.2) + '%' }} />
                <b style={{ left: 100 / 1.2 + '%' }} title="100% norma" />
              </div>
              <dl>
                <div>
                  <dt>Karszám</dt>
                  <dd>{nf(t.loads)}</dd>
                </div>
                <div>
                  <dt>Darab</dt>
                  <dd>{nf(t.products)}</dd>
                </div>
                <div>
                  <dt>Napok</dt>
                  <dd>{t.days}</dd>
                </div>
                <div>
                  <dt>Előző</dt>
                  <dd>{t.previousPercent === null ? '—' : nf(t.previousPercent, 0) + '%'}</dd>
                </div>
              </dl>
              <small className="exec-muted">{t.members.join(', ')}</small>
            </div>
          );
        })}
      </div>
    </>
  );
}

const GROWTH_KEY = 'hd-forecast-growth';
const machineColors: Record<string, string> = { Ferry: '#2f7fd8', Orex: '#e0662f', RisingSun: '#1f9d6b' };
function Forecast({ r }: { r: Report }) {
  // várható gazdasági növekedés (%): az előrejelzett mennyiségeket ezzel arányosan módosítjuk
  const [growth, setGrowth] = useState(0);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(GROWTH_KEY));
      if (Number.isFinite(v)) setGrowth(v);
    } catch {
      /* nincs mentett érték */
    }
  }, []);
  const factor = 1 + growth / 100,
    adj = (v: number | null) => (v === null ? null : Math.round(v * factor)),
    months = r.forecast[0]?.points.map(p => p.month) ?? [],
    mf = r.machineForecast ?? [];
  const total = (key: string) => {
    const f = r.forecast.find(x => x.key === key);
    if (!f?.ready) return null;
    const vals = f.points.map(p => p.expected);
    return vals.some(v => v === null) ? null : vals.reduce<number>((n, v) => n + (v ?? 0), 0) * factor;
  };
  return (
    <>
      <div className="exec-forecast-tools">
        <label>
          Várható gazdasági növekedés
          <span>
            <input
              type="number"
              step="0.5"
              min="-50"
              max="100"
              value={growth}
              onChange={e => {
                const v = Number(e.target.value);
                setGrowth(Number.isFinite(v) ? v : 0);
                try {
                  localStorage.setItem(GROWTH_KEY, String(Number.isFinite(v) ? v : 0));
                } catch {
                  /* nem menthető */
                }
              }}
            />
            %
          </span>
        </label>
        <div className="exec-forecast-totals">
          {(
            [
              ['loads', 'Karszám · 6 hó', 'kar'],
              ['products', 'Darab · 6 hó', 'db'],
              ['kg', 'Alapanyag · 6 hó', 'kg'],
            ] as const
          ).map(([k, l, u]) => {
            const v = total(k);
            return v === null ? null : (
              <div key={k}>
                <span>{l}</span>
                <strong>
                  {big(v)} <small>{u}</small>
                </strong>
              </div>
            );
          })}
        </div>
      </div>
      {mf.length > 0 && mf.some(m => m.loads.some(v => v !== null)) ? (
        <div className="exec-grid-2">
          {(
            [
              ['loads', 'Várható karszám gépenként'],
              ['products', 'Várható leöntött darab gépenként'],
            ] as const
          ).map(([key, label]) => {
            const sums = months.map((_, i) => mf.reduce((n, m) => n + (adj(m[key][i]) ?? 0), 0)),
              max = Math.max(1, ...sums);
            return (
              <figure key={key} className="exec-chart exec-machine-forecast">
                <figcaption>{label}</figcaption>
                <div className="exec-mf-cols">
                  {months.map((month, i) => (
                    <div key={month} className="exec-mf-col">
                      <b>{nf(sums[i])}</b>
                      <div className="exec-mf-stack" style={{ height: (sums[i] / max) * 100 + '%' }}>
                        {mf.map(m => {
                          const v = adj(m[key][i]) ?? 0;
                          return v > 0 ? (
                            <i
                              key={m.machine}
                              style={{ flexGrow: v, background: machineColors[m.machine] }}
                              title={`${m.machine}: ${nf(v)}`}
                            />
                          ) : null;
                        })}
                      </div>
                      <span>{monthLabel(month, true)}</span>
                    </div>
                  ))}
                </div>
                <div className="exec-mf-legend">
                  {mf.map(m => (
                    <span key={m.machine}>
                      <i style={{ background: machineColors[m.machine] }} />
                      {m.machine} · {nf(m[key].reduce<number>((n, v) => n + (adj(v) ?? 0), 0))}
                    </span>
                  ))}
                </div>
              </figure>
            );
          })}
        </div>
      ) : (
        <div className={r.forecast.length > 2 ? 'exec-grid-3' : 'exec-grid-2'}>
          {r.forecast.map(f => (
            <ForecastChart key={f.key} f={f} />
          ))}
        </div>
      )}
    </>
  );
}

function ForecastChart({ f }: { f: ForecastSeries }) {
  const [tip, setTip] = useState<Tip>(null);
  if (!f.ready)
    return (
      <figure className="exec-chart">
        <figcaption>{f.label}</figcaption>
        <p className="exec-foot">
          Nincs elég adat:{' '}
          {f.derived ? 'legalább 3 teljes hónap alapanyag-importja kell.' : 'legalább 12 lezárt hónap kell.'}
        </p>
      </figure>
    );
  const hist = f.history.slice(-6),
    all = [
      ...hist.map(h => ({
        month: h.month,
        value: h.value,
        low: null as number | null,
        high: null as number | null,
        future: false,
      })),
      ...f.points.map(p => ({ month: p.month, value: p.expected, low: p.low, high: p.high, future: true })),
    ];
  const W = 420,
    H = 210,
    padL = 44,
    padB = 26,
    padT = 14,
    max = Math.max(1, ...all.map(d => d.high ?? d.value ?? 0)),
    step = niceStep(max),
    top = Math.ceil(max / step) * step,
    bw = (W - padL - 8) / all.length,
    y = (v: number) => padT + (H - padT - padB) * (1 - v / top),
    ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const next = f.points[0];
  return (
    <figure className="exec-chart">
      <figcaption>
        {f.label} <small>{f.unit}</small>
        {f.accuracy !== null && <span className="exec-badge">pontosság ≈ {nf(f.accuracy, 0)}%</span>}
        {f.derived && <span className="exec-badge">származtatott</span>}
      </figcaption>
      <div className="exec-forecast-next">
        <span>{monthLabel(next.month, true)}</span>
        <strong>≈ {next.expected === null ? '—' : nf(next.expected)}</strong>
        <small>{next.low !== null && next.high !== null ? `${nf(next.low)} – ${nf(next.high)} ${f.unit}` : ''}</small>
      </div>
      <div className="exec-chart-box" onMouseLeave={() => setTip(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${f.label}: tény és előrejelzés`}>
          {ticks.map(t => (
            <g key={t}>
              <line className="exec-grid" x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} />
              <text className="exec-axis" x={padL - 6} y={y(t) + 4} textAnchor="end">
                {big(t)}
              </text>
            </g>
          ))}
          <line
            className="exec-divider"
            x1={padL + hist.length * bw}
            x2={padL + hist.length * bw}
            y1={padT}
            y2={H - padB}
          />
          {all.map((d, i) => {
            const x = padL + i * bw + bw * 0.22,
              w = Math.max(4, bw * 0.56),
              v = d.value ?? 0;
            return (
              <g key={d.month}>
                {d.future && d.low !== null && d.high !== null && (
                  <line className="exec-range" x1={x + w / 2} x2={x + w / 2} y1={y(d.high)} y2={y(d.low)} />
                )}
                {d.value !== null && (
                  <path
                    className={'exec-bar' + (d.future ? ' forecast' : ' focus')}
                    d={roundedBar(x, y(v), w, H - padB - y(v))}
                  />
                )}
                {d.value !== null && (
                  <text
                    className="exec-val"
                    x={x + w / 2}
                    y={(d.future && d.high !== null ? y(d.high) : y(v)) - 4}
                    textAnchor="middle"
                  >
                    {compact(d.value)}
                  </text>
                )}
                <text className="exec-axis" x={x + w / 2} y={H - 8} textAnchor="middle">
                  {monthLabel(d.month)}
                </text>
                <rect
                  className="exec-hit"
                  x={padL + i * bw}
                  y={padT}
                  width={bw}
                  height={H - padT - padB}
                  onMouseMove={e => {
                    const box = (e.currentTarget.ownerSVGElement!.parentElement as HTMLElement).getBoundingClientRect();
                    setTip({
                      x: e.clientX - box.left,
                      y: e.clientY - box.top,
                      title: monthLabel(d.month, true) + (d.future ? ' · előrejelzés' : ' · tény'),
                      lines:
                        d.value === null
                          ? ['Nincs adat']
                          : [
                              `${d.future ? '≈ ' : ''}${nf(d.value)} ${f.unit}`,
                              ...(d.low !== null ? [`sáv: ${nf(d.low)} – ${nf(d.high ?? 0)}`] : []),
                            ],
                    });
                  }}
                />
              </g>
            );
          })}
          <line className="exec-baseline" x1={padL} x2={W - 4} y1={H - padB} y2={H - padB} />
          <text className="exec-axis" x={padL + hist.length * bw + 4} y={padT + 8}>
            előrejelzés →
          </text>
        </svg>
        <Tooltip tip={tip} />
      </div>
    </figure>
  );
}

function TableView({ head, rows, label = 'Adatok táblázatban' }: { head: string[]; rows: string[][]; label?: string }) {
  return (
    <details className="exec-table">
      <summary>{label}</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {head.map(h => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ---------------------------------------------------------------- segédek

function niceStep(max: number) {
  const raw = max / 4,
    p = 10 ** Math.floor(Math.log10(raw)),
    n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
/** Oszlop lekerekített (4px) tetővel, az alapvonalon szögletes. */
function roundedBar(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
