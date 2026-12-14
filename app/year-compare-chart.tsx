'use client';
// Hónapok évenként: minden hónapban egymás mellett az évek oszlopai (karszám és leöntött termék).
import { useMemo, useState } from 'react';
import type { Actual } from '../lib/model';
import type { MaterialBatch } from '../lib/materials';
import { managementMonths } from '../lib/management-report';
import { MONTHS_SHORT as MONTHS } from '../lib/format';

const YEAR_COLORS = ['#9fb3c2', '#5d9bd1', '#2f7fd8', '#1f9d6b', '#e0662f'];
const nf = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 0 });

export default function YearCompareChart({
  records,
  materials,
  to,
  machine,
  arm,
}: {
  records: Actual[];
  materials: MaterialBatch[];
  to: string;
  machine: string;
  arm: string;
}) {
  const [tip, setTip] = useState<string>('');
  const data = useMemo(() => {
    const first = records.reduce((v, r) => (r.date < v ? r.date : v), to),
      lastYear = Number(to.slice(0, 4)),
      years = Array.from(
        { length: Math.min(5, lastYear - Number(first.slice(0, 4)) + 1) },
        (_, i) => lastYear - Math.min(4, lastYear - Number(first.slice(0, 4))) + i,
      );
    return years.map(y => {
      const end = `${y}-12-31` > to ? to : `${y}-12-31`;
      const rows = managementMonths(records, materials, `${y}-01-01`, end, machine, arm);
      const loads = Array<number | null>(12).fill(null),
        products = Array<number | null>(12).fill(null);
      for (const p of rows) {
        const m = Number(p.key.slice(5, 7)) - 1;
        loads[m] = p.loadsValue;
        products[m] = p.productsValue;
      }
      return { year: y, loads, products };
    });
  }, [records, materials, to, machine, arm]);
  if (!data.length) return null;
  return (
    <div className="yoy">
      <div className="yoy-legend">
        {data.map((d, i) => (
          <span key={d.year}>
            <i style={{ background: YEAR_COLORS[i + (5 - data.length)] }} />
            {d.year}
          </span>
        ))}
        {tip && <em>{tip}</em>}
      </div>
      {(
        [
          ['loads', 'Karszám (kemencébe küldött kar)'],
          ['products', 'Leöntött termék (db)'],
        ] as const
      ).map(([key, label]) => {
        const max = Math.max(1, ...data.flatMap(d => d[key].map(v => v ?? 0)));
        return (
          <figure key={key} className="yoy-chart">
            <figcaption>{label}</figcaption>
            <div className="yoy-months">
              {MONTHS.map((m, mi) => (
                <div key={m} className="yoy-month">
                  <div className="yoy-bars">
                    {data.map((d, i) => {
                      const v = d[key][mi];
                      return (
                        <span
                          key={d.year}
                          className="yoy-bar"
                          title={`${d.year}. ${m}: ${v === null ? 'nincs adat' : nf(v)}`}
                          onMouseEnter={() => setTip(`${d.year}. ${m} · ${label}: ${v === null ? '—' : nf(v)}`)}
                          onMouseLeave={() => setTip('')}
                        >
                          {v !== null && <em>{nf(v)}</em>}
                          <i
                            style={{
                              height: v === null ? 0 : Math.max(2, (v / max) * 78) + '%',
                              background: YEAR_COLORS[i + (5 - data.length)],
                            }}
                          />
                        </span>
                      );
                    })}
                  </div>
                  <span>{m}</span>
                </div>
              ))}
            </div>
          </figure>
        );
      })}
    </div>
  );
}
