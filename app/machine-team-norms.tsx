'use client';
import { useState, useRef } from 'react';
import type { State } from '../lib/model';
import {
  productionMachines,
  machineTeamNorm,
  validateProductionTeams,
  type NormShift,
  type ProductionMachine,
} from '../lib/production-teams';
const shiftRows: [NormShift, string][] = [
  ['Délelőtt', 'délelőtti'],
  ['Délután', 'délutáni'],
];
type Values = Record<ProductionMachine, string>;
const toNums = (v: Values) =>
  Object.fromEntries(productionMachines.map(m => [m, v[m] === '' ? null : Number(v[m])])) as Record<
    ProductionMachine,
    number | null
  >;
export default function MachineTeamNorms({
  data,
  today,
  busy,
  save,
}: {
  data: State;
  today: string;
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
}) {
  const [from, setFrom] = useState(today),
    [values, setValues] = useState<Record<NormShift, Values>>(() => {
      const read = (s: NormShift) =>
        Object.fromEntries(productionMachines.map(m => [m, String(machineTeamNorm(data, today, m, s) ?? '')])) as Values;
      return { Délelőtt: read('Délelőtt'), Délután: read('Délután') };
    }),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    lock = useRef(false);
  return (
    <section className="panel machine-team-norms">
      <h2>
        Norma gépenként, műszakonként <small>kar / csapat / műszak · napi norma = délelőtt + délután</small>
      </h2>
      <form
        className="norm-form"
        onSubmit={async e => {
          e.preventDefault();
          if (busy || lock.current) return;
          lock.current = true;
          setWorking(true);
          setError('');
          try {
            const am = toNums(values.Délelőtt),
              du = toNums(values.Délután),
              // üres délutáni mező = ugyanannyi, mint délelőtt (különben üres délutáni norma mentődne)
              pm = Object.fromEntries(productionMachines.map(m => [m, du[m] ?? am[m]])) as typeof am;
            // a délutáni csak akkor kerül külön mentésre, ha eltér a délelőttitől
            const entry = productionMachines.some(m => am[m] !== pm[m]) ? { from, values: am, pm } : { from, values: am };
            const next = {
              ...data,
              machineTeamNorms: [...(data.machineTeamNorms ?? []).filter(n => n.from !== from), entry],
            };
            validateProductionTeams(next);
            if (!(await save(next, 'Ferry, Orex és RisingSun műszaknormái (délelőtt / délután) mentve · ' + from)))
              throw Error('A normák mentése nem sikerült. A mezők megmaradtak.');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            lock.current = false;
            setWorking(false);
          }
        }}
      >
        {shiftRows.map(([s, adj], i) => (
        <div className="norm-row" key={s}>
          <span className="norm-shift">{s}</span>
          {productionMachines.map(m => (
            <label className="norm-cell" key={m}>
              <span>{m}</span>
              <input
                aria-label={m + ' ' + adj + ' normája'}
                type="number"
                step="0.01"
                min="0.01"
                max="10000"
                value={values[s][m]}
                disabled={busy || working}
                placeholder="—"
                onChange={e => setValues({ ...values, [s]: { ...values[s], [m]: e.target.value } })}
              />
            </label>
          ))}
          {i === 1 && (
            <>
          <label className="norm-cell norm-date">
            <span>Érvényes ettől</span>
            <input
              required
              type="date"
              value={from}
              disabled={busy || working}
              onChange={e => setFrom(e.target.value)}
            />
          </label>
          <button className="button primary" disabled={busy || working}>
            {working ? 'Mentés…' : 'Mentés'}
          </button>
            </>
          )}
        </div>
        ))}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <details>
          <summary>Korábbi normák</summary>
          {[...(data.machineTeamNorms ?? [])]
            .sort((a, b) => b.from.localeCompare(a.from))
            .map(n => (
              <p key={n.from}>
                {n.from} ·{' '}
                {productionMachines
                  .map(m => {
                    const am = n.values[m] ?? '—',
                      pm = n.pm ? (n.pm[m] ?? '—') : am;
                    return m + ': ' + (am === pm ? am + ' (DE = DU)' : 'DE ' + am + ' / DU ' + pm);
                  })
                  .join(' · ')}
              </p>
            ))}
        </details>
      </form>
    </section>
  );
}
