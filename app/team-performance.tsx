'use client';
import { useState, useEffect } from 'react';
import type { TeamReport } from '../lib/team-report';
import type { TeamScore } from '../lib/production-teams';
import EmployeeAvatar from './employee-avatar';
import { useEmployeePhotos } from './use-employee-photos';
const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString('hu-HU', { maximumFractionDigits: 1 }));
export function TeamBars({ teams }: { teams: TeamScore[] }) {
  const photos = useEmployeePhotos();
  const max = Math.max(1, ...teams.map(t => Math.max(t.loads, t.expected ?? 0)));
  return (
    <div className="team-bars">
      {teams.map(t => (
        <div key={t.id} className="team-bar-row">
          <div>
            <span className="team-bar-head">
              <span className="exec-team-faces">
                {t.members.map(m => (
                  <EmployeeAvatar key={m} name={m} photos={photos} size="medium" />
                ))}
              </span>
              <strong>{t.name}</strong>
            </span>
            <small>
              {t.machine} · {t.members.join(' + ')}
            </small>
            <small>
              {fmt(t.products)} db · {t.kg === null ? 'Alapanyag: nincs csapatadat' : fmt(t.kg) + ' kg'} · {t.defects}{' '}
              db kézi hibabejegyzés
            </small>
          </div>
          <div className="team-bar-track">
            <i style={{ width: Math.max(0, (t.loads / max) * 100) + '%' }} />
            <span>
              {fmt(t.loads)} kar{t.expected !== null ? ' / ' + fmt(t.expected) + ' elvárt' : ''}
            </span>
            {t.expected !== null && (
              <b style={{ left: Math.min(100, (t.expected / max) * 100) + '%' }} title={'Norma' + (t.shifts?.length ? ' (' + t.shifts.join(' / ') + ')' : '') + ': ' + fmt(t.expected)} />
            )}
          </div>
          <strong className={'team-norm ' + (t.percent !== null && t.percent >= 100 ? 'norm-met' : 'norm-pending')}>
            {t.percent === null ? 'Nincs teljes norma' : fmt(t.percent) + '%'}
            {t.expected !== null && (
              <small>
                Elvárt: {fmt(t.expected)} kar{t.shifts?.length ? ' (' + t.shifts.join(' / ') + ')' : ''} ·{' '}
                {t.loads - t.expected >= 0 ? '+' : '−'}
                {fmt(Math.abs(t.loads - t.expected))}
              </small>
            )}
          </strong>
        </div>
      ))}
    </div>
  );
}
export function TeamMetrics({ team }: { team: TeamScore }) {
  return (
    <>
      <p>
        {team.members.join(' + ')} · {team.machine}
      </p>
      <div className="performance-metrics">
        {[
          ['Karszám', fmt(team.loads), 'alkalom'],
          ['Termék', fmt(team.products), 'db'],
          ['Normateljesítés', team.percent === null ? '—' : fmt(team.percent) + '%', ''],
          ['Alapanyag', fmt(team.kg), 'kg'],
          ['Kézi hibabejegyzés', fmt(team.defects), 'db'],
        ].map(([label, value, unit]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>
              {value} <small>{unit}</small>
            </strong>
          </div>
        ))}
      </div>
      <p>
        Öntőkarok: {team.arms.join(' · ') || 'nincs adat'} · {team.days} termelési adatnap
      </p>
      {team.kg === null && (
        <p className="footnote">Alapanyag: nincs minden termelési napra csapathoz rendelt felhasználás.</p>
      )}
    </>
  );
}
export default function TeamPerformance({ date, version }: { date?: string; version: string }) {
  const [selected, setSelected] = useState(date ?? ''),
    [report, setReport] = useState<TeamReport | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setError('');
    setReport(null);
    fetch('/api/reports/teams' + (selected ? '?date=' + selected : ''), { signal: c.signal, cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as { report: TeamReport; error?: string };
        if (!r.ok) throw Error(j.error);
        setReport(j.report);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => c.abort();
  }, [selected, version]);
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Napi és havi csapatteljesítmény</h2>
          <p>A párosok teljesítménye közös; a mennyiségeket nem duplázzuk meg.</p>
        </div>
        <label className="field">
          Adatnap
          <input type="date" value={selected} onChange={e => setSelected(e.target.value)} />
        </label>
        <button className="button" onClick={() => setSelected('')}>
          Legfrissebb adatnap
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {report ? (
        <>
          <h3>{report.date} · napi eredmények</h3>
          <TeamBars teams={report.daily.teams} />
          {!report.daily.teams.length && (
            <p className="notice">A kiválasztott naphoz még nincs érvényes csapatbesorolás.</p>
          )}
          <p className="footnote">
            Csapathoz nem rendelhető termelés: {fmt(report.daily.unassignedLoads)} kar ·{' '}
            {fmt(report.daily.unassignedProducts)} db.
          </p>
          <details className="team-source-breakdown">
            <summary>A két kolléga egyesített NormaX-adatai · gépenként</summary>
            {report.daily.teams.map(t => (
              <section key={t.id}>
                <h3>{t.name}</h3>
                <div className="team-members-equation">
                  {t.memberTotals?.map((m, i) => (
                    <span key={m.name}>
                      {i > 0 && <b> + </b>}
                      <strong>{m.name}</strong> {fmt(m.loads)} kar · {fmt(m.products)} db
                    </span>
                  ))}
                  <span>
                    <b> = </b>
                    <strong>Közösen</strong> {fmt(t.loads)} kar · {fmt(t.products)} db
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Gép</th>
                        <th>Karszám</th>
                        <th>Termék db</th>
                        <th>Norma{t.shifts?.length ? ' (' + t.shifts.join(' / ') + ')' : ''}</th>
                        <th>Teljesítés</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.machines?.map(m => (
                        <tr key={m.machine}>
                          <td>{m.machine}</td>
                          <td>{fmt(m.loads)}</td>
                          <td>{fmt(m.products)}</td>
                          <td>{fmt(m.expected)}</td>
                          <td>{m.percent === null ? '—' : fmt(m.percent) + '%'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </details>
          <h3>Havi legjobb csapat · {report.month.slice(0, 7)}</h3>
          {report.leader ? (
            <>
              <h2>{report.leader.name}</h2>
              <TeamMetrics team={report.leader} />
            </>
          ) : (
            <p className="notice">Teljes napi normák nélkül nem állítunk fel normateljesítési rangsort.</p>
          )}
          <p className="footnote">{report.normBasis}</p>
        </>
      ) : (
        !error && <p className="notice">Csapatteljesítmény betöltése…</p>
      )}
    </section>
  );
}
