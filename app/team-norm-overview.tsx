'use client';
// Áttekintés: csapatteljesítmény a napi normához képest. Csapatonként a legutóbbi rögzített nap és a hónap eleje óta
// kemencébe küldött kar a normához (a páros műszakja szerinti DE / DU gépnorma) képest, és az ebből adódó lemaradás.
import { useEffect, useState } from 'react';
import type { TeamReport } from '../lib/team-report';
import type { TeamScore } from '../lib/production-teams';

const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
/** csak a teljesen ismert normájú, termelő csapatok számítanak bele az összesítésbe */
const known = (teams: TeamScore[]) => teams.filter(t => t.expected !== null && t.expected > 0 && t.days > 0);
const sum = (teams: TeamScore[]) => {
  const k = known(teams),
    loads = k.reduce((n, t) => n + t.loads, 0),
    expected = k.reduce((n, t) => n + (t.expected ?? 0), 0);
  return { loads, expected, diff: loads - expected, percent: expected ? (loads / expected) * 100 : null };
};

/** Összesítés (hónap, utolsó nap) és a csapatsorok, a legnagyobb havi lemaradás elöl. */
export function normSummary(report: Pick<TeamReport, 'monthly' | 'daily'>) {
  const daily = new Map(report.daily.teams.map(t => [t.id, t]));
  const gap = (t: TeamScore) => (t.expected ? t.loads - t.expected : 0);
  return {
    month: sum(report.monthly.teams),
    day: sum(report.daily.teams),
    daily,
    rows: report.monthly.teams.filter(t => t.days > 0 || daily.has(t.id)).sort((a, b) => gap(a) - gap(b)),
  };
}

export default function TeamNormOverview({ onOpen }: { onOpen: () => void }) {
  const [report, setReport] = useState<TeamReport | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    fetch('/api/reports/teams', { signal: c.signal, cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as { report?: TeamReport; error?: string };
        if (!r.ok || !j.report) throw Error(j.error);
        setReport(j.report);
      })
      .catch(e => !c.signal.aborted && setError((e as Error).message || 'A csapatteljesítmény nem tölthető be.'));
    return () => c.abort();
  }, []);
  if (error) return <div className="error">{error}</div>;
  if (!report) return <p className="footnote">Betöltés…</p>;
  const { month, day, daily, rows } = normSummary(report);
  const Diff = ({ n }: { n: number }) => <strong className={n < 0 ? 'tn-neg' : 'tn-pos'}>{signed(n)}</strong>;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Csapatteljesítmény a napi normához képest</h2>
          <p>
            Kemencébe küldött kar a páros műszakja szerinti gépnormához képest. Hónap: {report.month.slice(0, 7)}, utolsó
            rögzített nap: {report.date}.
          </p>
        </div>
        <button className="text-button" onClick={onOpen}>
          Csapatok és normák →
        </button>
      </div>
      <div className="tn-stats">
        <div>
          <span>Havi {!month.expected ? 'eltérés' : month.diff < 0 ? 'lemaradás' : 'előny'}</span>
          {month.expected ? <Diff n={month.diff} /> : <strong>—</strong>}
          <small>
            {month.expected ? `${fmt(month.loads)} / ${fmt(month.expected)} kar · ${fmt(month.percent!)}%` : 'Nincs ismert normájú csapat a hónapban'}
          </small>
        </div>
        <div>
          <span>Utolsó nap ({report.date})</span>
          {day.expected ? <Diff n={day.diff} /> : <strong>—</strong>}
          <small>{day.expected ? `${fmt(day.loads)} / ${fmt(day.expected)} kar · ${fmt(day.percent!)}%` : 'Nincs adat erre a napra'}</small>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Csapat</th>
              <th>Gép</th>
              <th className="num">Utolsó nap (kar / norma)</th>
              <th className="num">Napi eltérés</th>
              <th className="num">Hónap (kar / norma)</th>
              <th className="num">Teljesítés</th>
              <th className="num">Havi eltérés</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(t => {
              const d = daily.get(t.id);
              return (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                  </td>
                  <td>{t.machine}</td>
                  <td className="num">{d?.days ? `${fmt(d.loads)} / ${d.expected !== null ? fmt(d.expected) : '?'}` : '—'}</td>
                  <td className="num">{d?.days && d.expected ? <Diff n={d.loads - d.expected} /> : '—'}</td>
                  <td className="num">{t.days ? `${fmt(t.loads)} / ${t.expected !== null ? fmt(t.expected) : '?'}` : '—'}</td>
                  <td className="num">{t.percent !== null ? fmt(t.percent) + '%' : '—'}</td>
                  <td className="num">{t.days && t.expected ? <Diff n={t.loads - t.expected} /> : '—'}</td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={7}>Ebben a hónapban még nincs csapathoz rendelhető termelés.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {report.monthly.unassignedLoads > 0 && (
        <p className="footnote">Csapathoz nem rendelhető termelés a hónapban: {fmt(report.monthly.unassignedLoads)} kar.</p>
      )}
      <p className="footnote">
        A „?” norma nélküli napot jelent: az a csapat nem számít bele az összesített lemaradásba. A normát a Műszak és
        személyzet → Csapatok és normák alatt lehet megadni.
      </p>
    </section>
  );
}
