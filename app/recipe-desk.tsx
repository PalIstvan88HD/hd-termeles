'use client';
// Gép · Minőségügy · Receptúra-ellenőrzés: a PDA-s reggeli körbejárás eredménye karonként, az öntéstervvel összevetve.
// Eltérés pirossal, a tervben szereplő, de nem ellenőrzött kar sárgával („Nincs ellenőrizve”).
import { useCallback, useEffect, useState } from 'react';
import { budapestToday, arms } from '../lib/model';
import type { LeadRecord, RecipeCheck } from '../lib/lead';

type PlanRow = { date: string; arm: string; side: string; product: string; mold: string };
const today = budapestToday;
const huDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short' });
const armOrder = new Map(arms.map((a, i) => [a.id, i]));
const val = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('hu-HU'));

export default function RecipeDesk() {
  const [from, setFrom] = useState(today),
    [to, setTo] = useState(today),
    [onlyIssues, setOnlyIssues] = useState(false),
    [data, setData] = useState<{ plans: PlanRow[]; records: LeadRecord<RecipeCheck>[] } | null>(null),
    [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/lead?view=recipe&from=${from}&to=${to}`, { cache: 'no-store' });
      const j = (await r.json()) as { plans: PlanRow[]; records: LeadRecord<RecipeCheck>[]; error?: string };
      if (!r.ok) throw Error(j.error);
      setData(j);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Nem tölthető be.');
    }
  }, [from, to]);
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  // soronként egy nap + kar: terv és/vagy ellenőrzés
  const rows = new Map<string, { date: string; arm: string; plans: PlanRow[]; rec?: LeadRecord<RecipeCheck> }>();
  for (const p of data?.plans ?? []) {
    const k = p.date + '|' + p.arm;
    rows.set(k, { date: p.date, arm: p.arm, plans: [...(rows.get(k)?.plans ?? []), p] });
  }
  for (const r of data?.records ?? []) {
    const k = r.date + '|' + r.ref;
    rows.set(k, { date: r.date, arm: r.ref, plans: rows.get(k)?.plans ?? [], rec: r });
  }
  const list = [...rows.values()]
    .filter(r => !onlyIssues || !r.rec || r.rec.data.result === 'deviation')
    .filter(r => r.rec || r.date <= today()) // jövőbeli tervet csak a napján kell ellenőrizni
    .sort((a, b) => b.date.localeCompare(a.date) || (armOrder.get(a.arm) ?? 99) - (armOrder.get(b.arm) ?? 99));
  const all = [...rows.values()].filter(r => r.date <= today());
  const missing = all.filter(r => !r.rec && r.plans.length).length,
    dev = all.filter(r => r.rec?.data.result === 'deviation').length,
    checked = all.filter(r => r.rec).length;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Receptúra-ellenőrzés</h2>
          <p>
            Reggeli körbejárás a PDA-n (<b>/m</b> → MEO feladatok → Receptúra-ellenőrzés). A termék az öntéstervből jön; minden nap minden
            tervezett karon el kell végezni.
          </p>
        </div>
      </div>
      <div className="filters">
        <label className="field">
          <span>Időszak eleje</span>
          <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Vége</span>
          <input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} />
        </label>
        <button type="button" className="button" onClick={() => (setFrom(today()), setTo(today()))}>
          Ma
        </button>
        <label className="check-field">
          <input type="checkbox" checked={onlyIssues} onChange={e => setOnlyIssues(e.target.checked)} /> Csak eltérés és hiány
        </label>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {data && (
        <div className="stats ops-stats">
          {(
            [
              ['Ellenőrzött kar', checked, 'kar·nap'],
              ['Eltérés', dev, 'kar·nap'],
              ['Nincs ellenőrizve', missing, 'tervezett kar·nap'],
            ] as const
          ).map(([k, v, u]) => (
            <div key={k} className={'stat' + ((k === 'Eltérés' || k === 'Nincs ellenőrizve') && v ? ' rc-alert' : '')}>
              <span className="stat-top">
                <span>{k}</span>
              </span>
              <span className="stat-value">
                {v}
                <small>{u}</small>
              </span>
            </div>
          ))}
        </div>
      )}
      {data && !list.length && <p className="footnote">Nincs megjeleníthető sor.</p>}
      {!!list.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nap</th>
                <th>Kar</th>
                <th>Termék (öntésterv)</th>
                <th>Eredmény</th>
                <th className="num">1. idő (perc)</th>
                <th className="num">2. idő (perc)</th>
                <th className="num">Kis forgás</th>
                <th className="num">Nagy forgás</th>
                <th>Megjegyzés</th>
                <th>Ellenőrizte</th>
              </tr>
            </thead>
            <tbody>
              {list.map(r => {
                const d = r.rec?.data;
                return (
                  <tr key={r.date + r.arm} className={!r.rec ? 'rc-row-missing' : d!.result === 'deviation' ? 'rc-row-dev' : ''}>
                    <td>{huDate(r.date)}</td>
                    <td>{r.arm}</td>
                    <td>{r.plans.map(p => p.product).join(' + ') || d?.product || '—'}</td>
                    <td>
                      <b>{!r.rec ? 'Nincs ellenőrizve' : d!.result === 'ok' ? 'Megfelelő' : 'Eltérés'}</b>
                    </td>
                    <td className="num">{val(d?.t1)}</td>
                    <td className="num">{val(d?.t2)}</td>
                    <td className="num">{val(d?.rotSmall)}</td>
                    <td className="num">{val(d?.rotLarge)}</td>
                    <td>{d?.note}</td>
                    <td>
                      {r.rec
                        ? `${r.rec.by} · ${new Date(r.rec.updatedAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
