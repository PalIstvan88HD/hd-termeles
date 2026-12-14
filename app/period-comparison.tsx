'use client';
import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import {
  managementMetrics,
  metricDifference,
  type managementMonths,
  type ManagementMetric,
} from '../lib/management-report';
type Point = ReturnType<typeof managementMonths>[number];
const format = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU', { maximumFractionDigits: 1 }));
export default function PeriodComparison({ points, annual }: { points: Point[]; annual: boolean }) {
  const [selected, setSelected] = useState<string[]>([]),
    [open, setOpen] = useState(false);
  const dialog = useRef<HTMLElement>(null),
    first = points.find(p => p.key === selected[0]),
    second = points.find(p => p.key === selected[1]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') {
        const close = dialog.current?.querySelector<HTMLButtonElement>('button');
        if (close) {
          e.preventDefault();
          close.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [open]);
  function choose(key: string) {
    if (selected.includes(key)) {
      setSelected(selected.filter(k => k !== key));
      setOpen(false);
      return;
    }
    if (selected.length >= 2) return;
    const next = points.filter(p => [...selected, key].includes(p.key)).map(p => p.key);
    setSelected(next);
    if (next.length === 2) setOpen(true);
  }
  return (
    <div className="period-picker">
      <strong>{annual ? 'Két év különbsége' : 'Két hónap különbsége'}</strong>
      <p>
        Jelölj ki két {annual ? 'évet' : 'hónapot'}; a különbségek ablaka automatikusan megnyílik. Az első időszak az
        összehasonlítás alapja.
      </p>
      <div className="period-choices">
        {points.map(p => (
          <label key={p.key} className={selected.includes(p.key) ? 'selected' : ''}>
            <input
              type="checkbox"
              checked={selected.includes(p.key)}
              disabled={selected.length === 2 && !selected.includes(p.key)}
              onChange={() => choose(p.key)}
            />
            {p.key}
          </label>
        ))}
      </div>
      {points.length < 2 && <p>Két adatperiódus szükséges az összehasonlításhoz.</p>}
      {selected.length === 2 && (
        <div className="photo-actions">
          <button className="button primary" onClick={() => setOpen(true)}>
            Különbségek megnyitása
          </button>
          <button
            className="button"
            onClick={() => {
              setSelected([]);
              setOpen(false);
            }}
          >
            Kijelölés törlése
          </button>
        </div>
      )}
      {open && first && second && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <section
            ref={dialog}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="period-comparison-title"
            className="modal period-comparison"
          >
            <div className="panel-head">
              <div>
                <h2 id="period-comparison-title">
                  {first.key} → {second.key} · különbségek
                </h2>
                <p>A változás iránya: második időszak mínusz első időszak.</p>
              </div>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Összehasonlítás bezárása">
                <X size={20} />
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mutató</th>
                    <th className="num">{first.key}</th>
                    <th className="num">{second.key}</th>
                    <th className="num">Eltérés</th>
                    <th className="num">Változás</th>
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(managementMetrics) as ManagementMetric[]).map(k => {
                    const info = managementMetrics[k],
                      a = first[(k + 'Value') as 'loadsValue'],
                      b = second[(k + 'Value') as 'loadsValue'],
                      delta = metricDifference(a, b);
                    return (
                      <tr key={k}>
                        <td>
                          <strong>{info.name}</strong>
                          <small className="block">
                            {info.unit}
                            {k === 'kg' || k === 'afterwork' ? ' · teljes üzem' : ''}
                          </small>
                        </td>
                        <td className="num">{format(a)}</td>
                        <td className="num">{format(b)}</td>
                        <td
                          className={
                            'num ' +
                            (delta.difference === null
                              ? ''
                              : delta.difference > 0
                                ? 'difference-up'
                                : delta.difference < 0
                                  ? 'difference-down'
                                  : '')
                          }
                        >
                          {delta.difference !== null && delta.difference > 0 ? '+' : ''}
                          {format(delta.difference)}
                        </td>
                        <td className="num">
                          {delta.percent === null
                            ? a === 0 && b !== null && b > 0
                              ? 'Új érték, 0-ról'
                              : '—'
                            : (delta.percent > 0 ? '+' : '') + format(delta.percent) + '%'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="comparison-coverage">
              <p>
                <strong>{first.key}:</strong> {first.from} – {first.to} · {first.days} öntési adatnap ·{' '}
                {first.materialDays} alapanyaggal lefedett nap
              </p>
              <p>
                <strong>{second.key}:</strong> {second.from} – {second.to} · {second.days} öntési adatnap ·{' '}
                {second.materialDays} alapanyaggal lefedett nap
              </p>
            </div>
            <p className="footnote">
              Eltérő adatlefedettség és részidőszak befolyásolhatja a különbséget. „—”: hiányzó adat; nem nulla. Az
              utómunka műveleti darabszám.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
