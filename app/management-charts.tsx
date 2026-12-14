'use client';
import Choice, { machineOptions } from './choice';
import { useEffect, useState, useMemo } from 'react';
import type { Actual } from '../lib/model';
import type { MaterialBatch } from '../lib/materials';
import PeriodComparison from './period-comparison';
import {
  managementMonths,
  managementDays,
  managementYears,
  sameMonthYears,
  managementMetrics,
  type ManagementMetric,
} from '../lib/management-report';
const n = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU', { maximumFractionDigits: 1 }));
const months = [
  'Január',
  'Február',
  'Március',
  'Április',
  'Május',
  'Június',
  'Július',
  'Augusztus',
  'Szeptember',
  'Október',
  'November',
  'December',
];
type Point = ReturnType<typeof managementMonths>[number];
// oszlopfelirat: sok oszlopnál ezresben (pl. 3,5e), hogy ne fedjék egymást
const short = (v: number, count: number) =>
  count > 14 && Math.abs(v) >= 1000
    ? (v / 1000).toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + 'e'
    : n(Math.abs(v) >= 100 ? Math.round(v) : v);
const metricValue = (p: Point, k: ManagementMetric) => p[(k + 'Value') as 'loadsValue'];
function MetricChart({
  points,
  metric,
  selected,
  onSelect,
}: {
  points: Point[];
  metric: ManagementMetric;
  selected: string;
  onSelect: (key: string) => void;
}) {
  const info = managementMetrics[metric],
    values = points.map(p => metricValue(p, metric)),
    max = Math.max(1, ...values.map(v => v ?? 0)) * 1.12,
    min = Math.min(0, ...values.map(v => v ?? 0)) * 1.12,
    // fix szélességű rajzlap: a diagram mindig kitölti a saját ablakát, vízszintes görgetés nélkül
    W = 720,
    H = 340,
    left = 62,
    right = 18,
    top = 32,
    bottom = 290,
    step = (W - left - right) / Math.max(1, points.length),
    y = (v: number) => bottom - ((v - min) / (max - min)) * (bottom - top),
    zero = y(0),
    every = Math.max(1, Math.ceil(points.length / 7));
  return (
    <section className="metric-chart-card" style={{ borderTopColor: info.color }}>
      <header>
        <h3>{info.name}</h3>
        <span>
          {info.unit}
          {metric === 'kg' || metric === 'afterwork' ? ' · teljes üzem' : ''}
        </span>
      </header>
      <div className="metric-chart-fit">
        <svg
          data-metric-chart={metric}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={info.name + ' önálló skálával, ' + info.unit + '. Pontos értékhez válassz egy időszakot.'}
        >
          {[0, 1, 2, 3].map(i => {
            const value = min + ((max - min) * i) / 3,
              Y = y(value);
            return (
              <g key={i}>
                <line x1={left} x2={W - right} y1={Y} y2={Y} stroke="#dfe8ef" />
                <text x={left - 9} y={Y + 4} textAnchor="end" fontSize={10} fill="#8096a4">
                  {n(Math.round(value))}
                </text>
              </g>
            );
          })}
          {points.map((p, i) => {
            const value = values[i],
              x = left + step * (i + 0.5),
              barY = value === null ? zero : y(value),
              label = p.key.length === 4 ? p.key : p.key.slice(0, 4) + '. ' + months[Number(p.key.slice(5)) - 1];
            return (
              <g
                key={p.key}
                tabIndex={0}
                role="button"
                aria-label={label + ' · ' + info.name + ': ' + n(value) + ' ' + info.unit}
                onClick={() => onSelect(p.key)}
                onFocus={() => onSelect(p.key)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(p.key);
                  }
                }}
              >
                {value !== null ? (
                  <rect
                    x={x - step * 0.32}
                    y={Math.min(barY, zero)}
                    width={step * 0.64}
                    height={Math.max(value === 0 ? 2 : 3, Math.abs(zero - barY))}
                    rx={3}
                    fill={info.color}
                    opacity={selected === p.key ? 1 : 0.78}
                    stroke={selected === p.key ? '#163f58' : undefined}
                    strokeWidth={2}
                  />
                ) : (
                  <text x={x} y={zero - 7} textAnchor="middle" fill="#97aab6" fontSize={11}>
                    —
                  </text>
                )}
                {value !== null && (
                  <text
                    x={x}
                    y={Math.min(barY, zero) - 6}
                    fontSize={points.length > 24 ? 8 : points.length > 14 ? 9 : 10.5}
                    textAnchor="middle"
                    fontWeight={700}
                    fill={info.color}
                  >
                    {short(value, points.length)}
                  </text>
                )}
                {(i % every === 0 || i === points.length - 1) && (
                  <text x={x} y={bottom + 22} fontSize={10} textAnchor="middle" fill="#6b8595">
                    {p.key.length === 10 ? p.key.slice(5).replace('-', '.') + '.' : p.key}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
export default function ManagementCharts({
  records,
  materials,
  from,
  to,
  machine,
  arm,
}: {
  records: Actual[];
  materials: MaterialBatch[];
  from: string;
  to: string;
  machine: string;
  arm: string;
}) {
  // egy hónapnál (vagy rövid időszaknál) napi oszlopok az alapértelmezés
  const short = Date.parse(to) - Date.parse(from) <= 62 * 86400000;
  const [mode, setMode] = useState(short ? 'days' : 'timeline');
  // időszakváltáskor (pl. „Előző hónap”) automatikusan napi / havi bontásra áll
  useEffect(() => {
    setMode(m => (m === 'days' || m === 'timeline' ? (short ? 'days' : 'timeline') : m));
  }, [short]);
  const [metric, setMetric] = useState<ManagementMetric | 'all'>('all'),
    [month, setMonth] = useState(Number(to.slice(5, 7))),
    [day, setDay] = useState(31),
    [selected, setSelected] = useState('');
  const points = useMemo(
    () =>
      mode === 'days'
        ? managementDays(records, materials, from, to, machine, arm)
        : mode === 'timeline'
          ? managementMonths(records, materials, from, to, machine, arm)
          : mode === 'years'
            ? managementYears(records, materials, from, to, machine, arm)
            : sameMonthYears(records, materials, from, to, month, day, machine, arm),
    [records, materials, from, to, machine, arm, mode, month, day],
  );
  const displayPoints = mode === 'days' ? points : [...points].sort((a, b) => b.key.localeCompare(a.key));
  const keys = (metric === 'all' ? ['loads', 'products', 'kg', 'afterwork'] : [metric]) as ManagementMetric[],
    focus = points.find(p => p.key === selected) ?? points.at(-1);
  return (
    <section className="panel management-charts">
      <div className="panel-head">
        <div>
          <h2>
            {mode === 'days'
              ? 'Napi termelés'
              : mode === 'timeline'
                ? 'Havi termelési alakulás · minden év'
                : mode === 'years'
                  ? 'Éves termelés összehasonlítása'
                  : 'Azonos hónap összehasonlítása évenként'}
          </h2>
        </div>
        <span className="badge neutral">
          {from} – {to}
        </span>
      </div>
      <details className="chart-options">
        <summary title="Mutató, havi vagy éves nézet és azonos hónapok összehasonlításának beállítása">
          Nézet és összehasonlítás
        </summary>
        <div className="report-local-controls">
          <div className="choice-field">
            <span>Nézet</span>
            <Choice
              label="Nézet"
              size="sm"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'days', label: 'Napi' },
                { value: 'timeline', label: 'Minden hónap' },
                { value: 'compare', label: 'Azonos hónap évente' },
                { value: 'years', label: 'Évek' },
              ]}
            />
          </div>
          <div className="choice-field">
            <span>Mutatók</span>
            <Choice
              label="Mutatók"
              size="sm"
              value={metric}
              onChange={v => setMetric(v as typeof metric)}
              options={[
                { value: 'all', label: 'Mind' },
                ...Object.entries(managementMetrics).map(([k, v]) => ({ value: k, label: v.name })),
              ]}
            />
          </div>
          {mode === 'compare' && (
            <>
              <label>
                Hónap
                <select value={month} onChange={e => setMonth(Number(e.target.value))}>
                  {months.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Időszak
                <select value={day} onChange={e => setDay(Number(e.target.value))}>
                  <option value={31}>Teljes hónap</option>
                  {Array.from({ length: 30 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      1–{i + 1}. nap
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
        <PeriodComparison
          key={[mode, from, to, machine, arm, month, day].join(':')}
          points={points}
          annual={mode === 'years'}
        />
      </details>
      {points.length ? (
        <>
          <div className="metric-charts-grid">
            {keys.map(k => (
              <MetricChart
                key={k}
                points={displayPoints}
                metric={k}
                selected={focus?.key ?? ''}
                onSelect={setSelected}
              />
            ))}
          </div>
          {focus && (
            <div className="metric-readout" aria-live="polite">
              <strong>{focus.key}</strong>
              {keys.map(k => (
                <span key={k}>
                  <i style={{ background: managementMetrics[k].color }} />
                  {managementMetrics[k].name}
                  <b>
                    {n(metricValue(focus, k))} {managementMetrics[k].unit}
                  </b>
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="empty">Nincs megjeleníthető időszak.</div>
      )}
      <details className="management-values">
        <summary title="Havi pontos értékek és a termelési, illetve alapanyag-adatlefedettség táblázata">
          Pontos havi értékek és adatlefedettség
        </summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Időszak</th>
                {keys.map(k => (
                  <th className="num" key={k}>
                    {managementMetrics[k].name} ({managementMetrics[k].unit})
                  </th>
                ))}
                <th>Alapanyag-lefedettség</th>
              </tr>
            </thead>
            <tbody>
              {points.map(p => (
                <tr key={p.key}>
                  <td>
                    {p.key} · {p.from} – {p.to}
                  </td>
                  {keys.map(k => (
                    <td key={k} className="num">
                      {n(metricValue(p, k))}
                    </td>
                  ))}
                  <td>
                    {p.hasKg ? p.materialDays + ' nap' + (p.materialPartial ? ' · részleges' : '') : 'Nincs import'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="footnote">
          A karszám és a termék a választott gépkörre vonatkozik. Az alapanyag és az utómunka teljes üzemi adat. A
          hiányzó adat „—”, nem nulla. A grafikonok skálája és mértékegysége különböző; a pontos értékeket hasonlítsd
          össze.
        </p>
      </details>
    </section>
  );
}
