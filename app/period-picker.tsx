'use client';
// Időszakválasztó: gyors választás chipekkel, egyedi dátum csak kérésre.
import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthStart = (y: number, m: number) => iso(new Date(Date.UTC(y, m, 1)));
const monthEnd = (y: number, m: number) => iso(new Date(Date.UTC(y, m + 1, 0)));

/** A legfrissebb adatnaphoz igazított gyors időszakok. */
export function quickPeriods(first: string, latest: string) {
  const y = Number(latest.slice(0, 4)),
    m = Number(latest.slice(5, 7)) - 1;
  const clamp = (f: string) => (f < first ? first : f);
  return [
    { key: 'last-month', label: 'Előző hónap', from: clamp(monthStart(y, m - 1)), to: monthEnd(y, m - 1) },
    { key: 'this-month', label: 'Ez a hónap', from: clamp(monthStart(y, m)), to: latest },
    { key: '3m', label: '3 hónap', from: clamp(monthStart(y, m - 2)), to: latest },
    { key: 'ytd', label: 'Idén', from: clamp(`${y}-01-01`), to: latest },
    { key: 'last-year', label: 'Tavaly', from: clamp(`${y - 1}-01-01`), to: `${y - 1}-12-31` },
    { key: 'all', label: 'Teljes', from: first, to: latest },
  ].filter(p => p.from <= p.to);
}

export default function PeriodPicker({
  from,
  to,
  first,
  latest,
  onChange,
}: {
  from: string;
  to: string;
  first: string;
  latest: string;
  onChange: (from: string, to: string, preset: string | null) => void;
}) {
  const fromInput = useRef<HTMLInputElement>(null);
  const presets = quickPeriods(first, latest),
    active = presets.find(p => p.from === from && p.to === to)?.key ?? 'custom';
  return (
    <div className="period-picker">
      <div className="choice choice-md" role="radiogroup" aria-label="Időszak">
        {presets.map(p => (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={active === p.key}
            className={active === p.key ? 'on' : ''}
            title={`${p.from} – ${p.to}`}
            onClick={() => onChange(p.from, p.to, p.key)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={active === 'custom'}
          className={active === 'custom' ? 'on' : ''}
          onClick={() => fromInput.current?.showPicker?.() ?? fromInput.current?.focus()}
          title="Egyedi dátumtól–dátumig"
        >
          <CalendarDays size={14} /> Egyedi
        </button>
      </div>
      <span className="period-dates" data-custom={active === 'custom' || undefined}>
        <input
          ref={fromInput}
          aria-label="Dátumtól"
          type="date"
          value={from}
          onChange={e => onChange(e.target.value, to, null)}
        />
        <span>–</span>
        <input aria-label="Dátumig" type="date" value={to} onChange={e => onChange(from, e.target.value, null)} />
      </span>
    </div>
  );
}
