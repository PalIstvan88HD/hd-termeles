'use client';
// Alapanyagkészlet grafikonon: színcsoportok összesen + anyagonkénti vízszintes oszlopok (kg).
import { useState } from 'react';
import { ChartColumn, ChevronDown, ChevronRight } from 'lucide-react';
import { readFlag, saveFlag } from './material-stock-manager';
import type { State } from '../lib/model';
import { norm } from '../lib/model';
import { inventorySummary } from '../lib/material-stock';

const groupOf = (color: string) => {
  const c = norm(color).trim();
  return c === 'fekete' || c === 'black'
    ? 'Fekete'
    : ['feher', 'white', 'natur', 'natural'].includes(c)
      ? 'Fehér / natúr'
      : 'Színes';
};
const swatch: Record<string, string> = {
  natur: '#d9cfb8',
  feher: '#e6ecef',
  fekete: '#4a5560',
  narancs: '#e8873a',
  sarga: '#e6c23a',
  zold: '#3aa86b',
  kek: '#3a7fd6',
  szurke: '#8f9aa3',
  piros: '#d6453a',
  barna: '#8a5a3a',
  granit: '#a39a8f',
};
const groupColor: Record<string, string> = { Fekete: '#4a5560', 'Fehér / natúr': '#d9cfb8', Színes: '#e8873a' };
const fmt = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 0 });

export default function MaterialStockChart({ data }: { data: State }) {
  const summary = inventorySummary(data);
  const [open, setOpen] = useState(() => readFlag('hd-alapanyag-grafikon', true));
  if (!summary.source) return null;
  const rows = summary.rows
    .filter(r => r.qty !== null && r.qty > 0 && r.unit === 'kg')
    .sort((a, b) => (b.qty ?? 0) - (a.qty ?? 0));
  if (!rows.length) return null;
  const total = rows.reduce((n, r) => n + (r.qty ?? 0), 0),
    max = rows[0].qty ?? 1,
    groups = Object.entries(
      rows.reduce<Record<string, number>>((acc, r) => {
        const g = groupOf(r.color);
        acc[g] = (acc[g] ?? 0) + (r.qty ?? 0);
        return acc;
      }, {}),
    ).sort((a, b) => b[1] - a[1]);
  return (
    <section className="panel stock-chart">
      <div className="panel-head">
        <div>
          <h2>
            <button
              type="button"
              className="text-button"
              aria-expanded={open}
              onClick={() => setOpen(saveFlag('hd-alapanyag-grafikon', !open))}
            >
              {open ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
            </button>
            <ChartColumn size={22} /> Készlet anyagonként
          </h2>
          <p>
            {summary.source.date} · összesen <strong>{fmt(total)} kg</strong> · {rows.length} anyag készleten
          </p>
        </div>
      </div>
      {open && (
        <>
          <div className="stock-chart-groups" role="img" aria-label="Készlet színcsoportonként">
            {groups.map(([g, kg]) => (
              <div
                key={g}
                className="stock-chart-seg"
                style={{ flexGrow: kg, background: groupColor[g] }}
                title={`${g}: ${fmt(kg)} kg`}
              />
            ))}
          </div>
          <ul className="stock-chart-legend">
            {groups.map(([g, kg]) => (
              <li key={g}>
                <i style={{ background: groupColor[g] }} />
                {g} · <strong>{fmt(kg)} kg</strong> ({Math.round((kg / total) * 100)}%)
              </li>
            ))}
          </ul>
          <ul className="stock-chart-bars">
            {rows.map(r => (
              <li key={r.id}>
                <span className="stock-chart-name" title={r.sku}>
                  <i style={{ background: swatch[norm(r.color).trim()] ?? '#7d8b96' }} />
                  {r.name}
                </span>
                <span className="stock-chart-track">
                  <b
                    style={{
                      width: Math.max(1, ((r.qty ?? 0) / max) * 100) + '%',
                      background: groupColor[groupOf(r.color)],
                    }}
                  />
                </span>
                <span className="stock-chart-kg">{fmt(r.qty ?? 0)} kg</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
