'use client';
import { useEffect, useState } from 'react';
import LidReport from './lid-report';
import type { LidReport as LidReportData, RankList } from '../lib/toplists';
import { validReportRange } from '../lib/report';
import EmployeeAvatar from './employee-avatar';
import { useEmployeePhotos } from './use-employee-photos';
const PEOPLE = new Set(['employees', 'afterwork-employees', 'employee-loads', 'tool-employees']),
  TEAMS = new Set(['team-products', 'team-loads', 'team-tools']);
export default function ReportToplists({
  from,
  to,
  machine,
  arm,
  dataVersion,
  mode = 'toplists',
  only,
  titled = false,
}: {
  /** a kártyák címe látszik (Top nézet) */
  titled?: boolean;
  mode?: 'toplists' | 'lids';
  /** csak ezek a toplisták (pl. 'afterwork-products', 'afterwork-employees', 'arms') */
  only?: string[];
  from: string;
  to: string;
  machine: string;
  arm: string;
  dataVersion: string;
}) {
  const photos = useEmployeePhotos();
  const [lids, setLids] = useState<LidReportData | null>(null);
  const [lists, setLists] = useState<RankList[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setLists([]);
    setLids(null);
    setError('');
    if (!validReportRange(from, to)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(
      `/api/reports/toplists?from=${from}&to=${to}&machine=${encodeURIComponent(machine)}&arm=${encodeURIComponent(arm)}`,
      { cache: 'no-store', signal: c.signal },
    )
      .then(async r => {
        const j = (await r.json()) as { lists: RankList[]; lids: LidReportData; error?: string };
        if (!r.ok) throw Error(j.error || 'A toplisták nem tölthetők be.');
        setLists(j.lists);
        setLids(j.lids);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [from, to, machine, arm, dataVersion, mode]);
  if (mode === 'lids')
    return (
      <>
        {loading && <p role="status">Betöltés…</p>}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {!loading && !error && lids && <LidReport data={lids} />}
      </>
    );
  return (
    <>
      {loading && <p role="status">Betöltés…</p>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className={'toplist-grid' + (titled ? ' toplist-titled' : '')}>
        {lists
          .filter(l => !only || only.includes(l.id))
          .sort((a, b) => (only ? only.indexOf(a.id) - only.indexOf(b.id) : 0))
          .map((list, index) => (
            <section className="panel toplist-card" key={list.id}>
              <div className="panel-head">
                <div>
                  <h3>{list.title}</h3>
                  <p>{list.unit}</p>
                </div>
              </div>
              {list.items.length ? (
                <ol>
                  {list.items.map(item => (
                    <li key={item.name}>
                      <span className="rank-number">{item.rank}</span>
                      {PEOPLE.has(list.id) && <EmployeeAvatar name={item.name} photos={photos} size="medium" />}
                      {TEAMS.has(list.id) && (
                        <span className="exec-team-faces">
                          {item.name.split(' + ').map(m => (
                            <EmployeeAvatar key={m} name={m} photos={photos} size="medium" />
                          ))}
                        </span>
                      )}
                      <div>
                        <div className="rank-label">
                          <strong>{item.name}</strong>
                          <b>{item.qty.toLocaleString('hu-HU', { maximumFractionDigits: 1 })}</b>
                        </div>
                        <div className="rank-track">
                          <i
                            style={{
                              width: Math.max(1, (item.qty / list.items[0].qty) * 100) + '%',
                              background: [
                                '#20976b',
                                '#d48622',
                                '#2275b7',
                                '#9252aa',
                                '#187e84',
                                '#8653a1',
                                '#c0504d',
                                '#3a8fb7',
                              ][index % 8],
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>Nincs rangsorolható adat ebben az időszakban.</p>
              )}
              {list.missingQty > 0 && (
                <p className="footnote">
                  Név nélkül: {list.missingQty.toLocaleString('hu-HU')} {list.unit}
                </p>
              )}
            </section>
          ))}
      </div>
    </>
  );
}
