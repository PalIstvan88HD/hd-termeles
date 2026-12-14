'use client';
import Choice, { machineOptions } from './choice';
import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Package, CalendarDays, TrendingUp } from 'lucide-react';
import { dateAdd } from '../lib/model';
import SettingsSection from './settings-section';
import InfoDot from './info-dot';
import { validReportRange } from '../lib/report';
import type { SalesReport, SalesRow } from '../lib/sales-report';
const fmt = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU'));
const series = [
  { key: 'open', label: 'Nyitott rendelés', color: '#155e75' },
  { key: 'produced', label: 'Legyártva · tényidőszak', color: '#16a37a' },
  { key: 'planned', label: 'Öntésterv · előretekintés', color: '#3978df' },
  { key: 'estimate', label: 'Statisztikai becslés · előretekintés', color: '#eaa32a' },
] as const;
type Metric = (typeof series)[number]['key'];
export default function SalesReportPanel({
  from,
  to,
  asOf,
  dataVersion,
  compact = false,
}: {
  from: string;
  to: string;
  asOf: string;
  dataVersion: string;
  compact?: boolean;
}) {
  const [start, setStart] = useState(from),
    [end, setEnd] = useState(to > asOf ? asOf : to),
    [until, setUntil] = useState(dateAdd(asOf, 56)),
    [report, setReport] = useState<SalesReport | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [working, setWorking] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState(''),
    [sort, setSort] = useState<Metric | 'surplus'>('open'),
    [limit, setLimit] = useState(12),
    [selected, setSelected] = useState<string | null>(null),
    [all, setAll] = useState(false);
  useEffect(() => {
    setStart(from);
    setEnd(to > asOf ? asOf : to);
  }, [from, to, asOf]);
  const valid =
    validReportRange(start, end) &&
    end <= asOf &&
    validReportRange(asOf, until) &&
    until > asOf &&
    Date.parse(until) - Date.parse(asOf) <= 366 * 86400000;
  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
    setError('');
    if (!valid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(`/api/reports/sales?from=${start}&to=${end}&until=${until}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body = (await response.json()) as { report?: SalesReport; error?: string };
        if (!response.ok || !body.report) throw Error(body.error || 'A kimutatás nem tölthető be.');
        setReport(body.report);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [start, end, until, valid, dataVersion, refresh]);
  const rows = useMemo(() => {
    const term = search.toLocaleLowerCase('hu');
    return (report?.rows ?? [])
      .filter(r => !term || [r.name, ...r.skus].some(v => v.toLocaleLowerCase('hu').includes(term)))
      .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || a.name.localeCompare(b.name, 'hu'));
  }, [report, search, sort]);
  const focused = report?.rows.find(r => r.id === selected),
    shown = rows.slice(0, limit);
  return (
    <section
      className={'panel sales-report ' + (compact ? 'sales-report-compact' : '')}
      aria-label="Értékesítési és marketing kimutatás"
    >
      <div className="sales-report-head">
        <InfoDot text="Rendelt termékek fedelek és gumitömítések nélkül, a tényleges gyártás és a következő időszak kilátásai. Teljes üzem: a gépszűrő erre nem vonatkozik. A rendelés és a készlet a jelenlegi állapot; a tényidőszak a legyártott mennyiséget szűri." />
        <a
          className={'button primary ' + (!report || loading ? 'disabled' : '')}
          aria-disabled={!report || loading}
          href={
            report && !loading
              ? `/api/reports/sales/export?from=${report.from}&to=${report.to}&until=${report.until}`
              : undefined
          }
          download
        >
          <Download size={16} />
          Excel
        </a>
      </div>
      <SettingsSection title="Időszak és szűrés">
        <div className="sales-controls">
          <label>
            Tényadatok ettől
            <input type="date" value={start} max={end} onChange={e => setStart(e.target.value)} />
          </label>
          <label>
            Tényadatok eddig
            <input type="date" value={end} min={start} max={asOf} onChange={e => setEnd(e.target.value)} />
          </label>
          <label>
            Terv és becslés eddig
            <input
              type="date"
              value={until}
              min={dateAdd(asOf, 1)}
              max={dateAdd(asOf, 366)}
              onChange={e => setUntil(e.target.value)}
            />
          </label>
          <button className="button" disabled={loading || !valid} onClick={() => setRefresh(n => n + 1)}>
            <RefreshCw size={15} />
            Frissítés
          </button>
        </div>
      </SettingsSection>
      {!valid && (
        <div className="error" role="alert">
          Érvényes tényidőszakot és holnaptól legfeljebb egy évig tartó előretekintést válassz.
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && (
        <div className="notice" role="status">
          A rendelések, a termelési tények és a predikció összesítése…
        </div>
      )}
      {report && (
        <>
          <div className="sales-period">
            <span>
              <CalendarDays size={14} />
              Tény: {report.from} – {report.to}
            </span>
            <span>
              <TrendingUp size={14} />
              Terv / becslés: {report.forecastFrom} – {report.until}
            </span>
            <span>Utolsó termelési adat: {report.lastActual ?? 'nincs'}</span>
            <span>Készlet: {report.stockDate ?? 'nincs adat'}</span>
          </div>
          {!report.rows.length ? (
            <div className="notice">Nincs rendelési adat: Adatimport → Rendelések.</div>
          ) : compact ? (
            <p>
              {report.rows.length} összesített rendelt termék · {report.production.length} gyártási sor. Az Excel
              tartalmazza a termékáttekintőt, a részalkatrészeket és a kitölthető marketing-visszajelző lapot.
            </p>
          ) : (
            <>
              <SettingsSection title="Összesített mennyiségek">
                <div className="sales-kpis">
                  {series.map(s => {
                    const missing = report.rows.filter(r => r[s.key] === null).length,
                      total = report.rows.reduce((n, r) => n + (r[s.key] ?? 0), 0);
                    return (
                      <div key={s.key} style={{ borderTopColor: s.color }}>
                        <span>{s.label}</span>
                        <strong>
                          {missing === report.rows.length ? '—' : fmt(total)}
                          <small> db</small>
                        </strong>
                        <small>
                          {missing
                            ? `${missing} terméknél nincs megbízható adat`
                            : 'Releváns rendelt termékek összesítve'}
                        </small>
                      </div>
                    );
                  })}
                </div>
              </SettingsSection>
              <SettingsSection title="Termékkilátások · várható növekedés">
                <div className="sales-chart-controls">
                  <label className="sales-search">
                    Termék keresése
                    <input
                      type="search"
                      value={search}
                      onChange={e => {
                        setSearch(e.target.value);
                        setAll(false);
                      }}
                      placeholder="Terméknév vagy cikkszám…"
                    />
                  </label>
                  <div className="choice-field">
                    <span>Rendezés</span>
                    <Choice
                      label="Rendezés"
                      size="sm"
                      value={sort}
                      onChange={v => setSort(v as Metric | 'surplus')}
                      options={[
                        ...series.map(s => ({ value: s.key as string, label: s.label })),
                        { value: 'surplus', label: 'Többlet' },
                      ]}
                    />
                  </div>
                  <div className="choice-field">
                    <span>Grafikonon</span>
                    <Choice
                      label="Grafikonon"
                      size="sm"
                      value={limit}
                      onChange={setLimit}
                      options={[8, 12, 20, 40].map(n => ({ value: n, label: n + ' termék' }))}
                    />
                  </div>
                </div>
                {!rows.length ? (
                  <p>Nincs a keresésnek megfelelő termék.</p>
                ) : (
                  <SalesGrowthList rows={shown} selected={selected} onSelect={setSelected} />
                )}
                {focused && (
                  <div className="sales-focus">
                    <strong>{focused.name}</strong>
                    <span>
                      Készlet: {fmt(focused.stock)} db · Tervvel számolt többlet: {fmt(focused.surplus)} db · Becslési
                      sáv: {fmt(focused.low)}–{fmt(focused.high)} db
                    </span>
                    <p>{focused.note}</p>
                  </div>
                )}
                <p className="sales-chart-note">
                  Várható növekedés: az utolsó 12 hónap gyártása az előző évekhez mérve (átlagos éves változás).
                  Kattints egy termékre a részletekhez.
                </p>
              </SettingsSection>
              <SettingsSection title="Rendelt termékek részletes kimutatása">
                <div className="table-wrap sales-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Termék</th>
                        <th>Nyitott igény</th>
                        <th>Készlet / testkészlet*</th>
                        <th>Legyártva</th>
                        <th>Öntésterv</th>
                        <th>Becslés</th>
                        <th>Tervvel számolt többlet*</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(all ? rows : rows.slice(0, 30)).map(r => (
                        <tr key={r.id} className={selected === r.id ? 'sales-selected' : ''}>
                          <td>
                            <button className="text-button" onClick={() => setSelected(r.id)}>
                              {r.name}
                            </button>
                            <small>
                              Ért.: {r.skus.join(' / ')}
                              {r.productionSkus.length ? ' · Gy.: ' + r.productionSkus.join(' / ') : ''} · {r.kind}
                            </small>
                          </td>
                          {[r.open, r.stock, r.produced, r.planned, r.estimate, r.surplus].map((v, i) => (
                            <td key={i} className="num">
                              {fmt(v)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length > 30 && (
                  <button className="button" onClick={() => setAll(!all)}>
                    {all ? 'Kevesebb sor' : `Mind a ${rows.length} termék megjelenítése`}
                  </button>
                )}
                <p className="footnote">
                  * A készlet pillanatkép; a kapcsolt TEST termék készlete gyártási testet jelent, nem szerelt készárut.
                  A többlet a készlet és a terv alapján, az összes kapcsolódó gyártási igény levonásával számolt érték.
                  Üres / „—”: hiányzó vagy nem egyértelmű adat. Az export mindig az összes releváns terméket
                  tartalmazza, a kereséstől és a grafikon rendezésétől függetlenül.
                </p>
              </SettingsSection>
            </>
          )}
          <details className="sales-definitions">
            <summary>Adatforrások és értelmezés</summary>
            <p>
              Rendelés: {report.orderSource} · betöltve: {report.orderAt ?? 'nincs adat'}
            </p>
            {report.warnings.map(w => (
              <p key={w}>{w}</p>
            ))}
            <p>
              A marketing-visszajelző lapon jelölhető a prioritás, az akció indulása és a kívánt készlet. A visszajelzés
              alapján a termelés módosíthatja az öntéstervet.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
/** Tömör termékkilátás: nyitott igény, legyártva, becslés és a várható éves növekedés termékenként. */
function SalesGrowthList({
  rows,
  selected,
  onSelect,
}: {
  rows: SalesRow[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const max = Math.max(1, ...rows.map(r => Math.max(r.open, r.produced ?? 0, r.estimate ?? 0)));
  return (
    <div className="sales-growth">
      <div className="sales-growth-head">
        <span>Termék</span>
        <span>
          <i style={{ background: '#155e75' }} /> Nyitott · <i style={{ background: '#16a37a' }} /> Legyártva ·{' '}
          <i style={{ background: '#eaa32a' }} /> Becslés
        </span>
        <span>Várható növekedés</span>
      </div>
      {rows.map(r => (
        <button
          key={r.id}
          type="button"
          className={'sales-growth-row' + (selected === r.id ? ' on' : '')}
          onClick={() => onSelect(r.id)}
        >
          <span className="sales-growth-name" title={r.name}>
            <strong>{r.name}</strong>
            <small>{r.skus.join(' / ')}</small>
          </span>
          <span className="sales-growth-bars">
            {(
              [
                ['open', r.open, '#155e75'],
                ['produced', r.produced, '#16a37a'],
                ['estimate', r.estimate, '#eaa32a'],
              ] as const
            ).map(([k, v, c]) => (
              <span key={k} title={series.find(s => s.key === k)?.label + ': ' + fmt(v) + ' db'}>
                <b style={{ width: Math.max(v ? 1 : 0, ((v ?? 0) / max) * 100) + '%', background: c }} />
                <em>{fmt(v)}</em>
              </span>
            ))}
          </span>
          <span
            className={
              'sales-growth-pct ' + (r.growth == null ? 'none' : r.growth > 2 ? 'up' : r.growth < -2 ? 'down' : 'flat')
            }
          >
            {r.growth == null ? '—' : (r.growth > 0 ? '+' : '') + r.growth.toLocaleString('hu-HU') + '%'}
          </span>
        </button>
      ))}
    </div>
  );
}
export function SalesChart({
  rows,
  metrics,
  selected,
  onSelect,
}: {
  rows: SalesRow[];
  metrics: (typeof series)[number][];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const width = 1120,
    left = 300,
    right = 90,
    top = 45,
    rowHeight = metrics.length * 18 + 35,
    height = top + rows.length * rowHeight + 18,
    max = Math.max(1, ...rows.flatMap(r => metrics.map(s => r[s.key] ?? 0))),
    plot = width - left - right;
  return (
    <div className="sales-chart-scroll">
      <svg
        className="sales-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Rendelt termékek: nyitott rendelés, időszaki ténytermelés, jövőbeli öntésterv és statisztikai becslés összehasonlítása"
      >
        <title>Termékenkénti mennyiségek darabban</title>
        {[0, 1, 2, 3, 4].map(t => {
          const x = left + (plot * t) / 4;
          return (
            <g key={t}>
              <line
                x1={x}
                x2={x}
                y1={top - 8}
                y2={height - 8}
                stroke="#dfe8ef"
                strokeDasharray={t ? '3 4' : undefined}
              />
              <text x={x} y={22} textAnchor="middle" fill="#708494" fontSize="12">
                {fmt(Math.round((max * t) / 4))} db
              </text>
            </g>
          );
        })}
        {rows.map((r, index) => {
          const y = top + index * rowHeight;
          return (
            <g
              key={r.id}
              tabIndex={0}
              role="button"
              aria-label={`${r.name}, részletek megnyitása`}
              onClick={() => onSelect(r.id)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(r.id);
                }
              }}
              className="sales-chart-row"
            >
              <rect
                x={0}
                y={y - 3}
                width={width}
                height={rowHeight - 5}
                rx={7}
                fill={selected === r.id ? '#e7f3fc' : index % 2 ? '#f6f9fc' : '#fff'}
              />
              <text x={12} y={y + 18} fill="#163b50" fontSize="14" fontWeight="600">
                {r.name.length > 35 ? r.name.slice(0, 34) + '…' : r.name}
                <title>{r.name}</title>
              </text>
              <text x={12} y={y + 37} fill="#7c91a1" fontSize="11">
                {r.skus.join(' / ').slice(0, 40)}
              </text>
              {metrics.map((s, i) => {
                const value = r[s.key],
                  barWidth = value === null ? 0 : (plot * value) / max,
                  barY = y + i * 18;
                return (
                  <g key={s.key}>
                    <title>{`${r.name} · ${s.label}: ${fmt(value)} db`}</title>
                    <rect
                      x={left}
                      y={barY}
                      width={barWidth}
                      height={12}
                      rx={3}
                      fill={s.color}
                      opacity={s.key === 'estimate' ? 0.55 : 1}
                      stroke={s.key === 'estimate' ? '#b4730d' : undefined}
                      strokeDasharray={s.key === 'estimate' ? '4 2' : undefined}
                    />
                    <text
                      x={left + barWidth + 8}
                      y={barY + 10}
                      fill={s.key === 'estimate' ? '#96640d' : '#334e60'}
                      fontSize="11"
                      fontWeight="600"
                    >
                      {fmt(value)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
