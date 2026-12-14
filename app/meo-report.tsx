'use client';
// Kimutatások → Minőség · MEO (SharePoint: JavSelAzonosito, UtomunkaEsJavitas): a választott időszak selejtje és
// javítandója darabban és értékben, hibánként és termékenként, valamint az utómunka (ugyanaz a számítás, mint a TV-n).
import { useEffect, useMemo, useState } from 'react';
import type { State } from '../lib/model';
import type { FieldItem, QualityCheck } from '../lib/field';
import { meoSummary } from '../lib/tv-field';
import { afterworkSummary, type AfterworkRow } from '../lib/sp-meo-map';
import { num as nf } from '../lib/format';

const ft = (n: number | null) => (n === null ? '—' : nf(Math.round(n)) + ' Ft');

export default function MeoReport({ data, from, to }: { data: State; from: string; to: string }) {
  const [items, setItems] = useState<FieldItem<QualityCheck>[] | null>(null),
    [afterwork, setAfterwork] = useState<AfterworkRow[]>([]),
    [error, setError] = useState('');
  const days = Math.min(400, Math.max(1, Math.ceil((Date.now() - Date.parse(from + 'T00:00:00Z')) / 864e5) + 1));
  useEffect(() => {
    let alive = true;
    fetch('/api/meo?days=' + days, { cache: 'no-store' })
      .then(r =>
        r.json().then(j => ({
          ok: r.ok,
          j: j as { items?: FieldItem<QualityCheck>[]; afterwork?: AfterworkRow[]; error?: string },
        })),
      )
      .then(({ ok, j }) => {
        if (!alive) return;
        if (!ok) throw Error(j.error);
        setItems(j.items ?? []);
        setAfterwork(j.afterwork ?? []);
        setError('');
      })
      .catch(e => alive && setError((e as Error).message || 'A MEO-adatok nem tölthetők be.'));
    return () => {
      alive = false;
    };
  }, [days]);
  if (error) return <p className="error">{error}</p>;
  if (!items) return <p className="footnote">Betöltés…</p>;
  return <MeoSummaryView data={data} items={items} afterwork={afterwork} from={from} to={to} />;
}

/** Az időszak MEO-összesítője a megadott tételekből (a MEO nézet és a havi kimutatás közös része). */
export function MeoSummaryView({
  data,
  items,
  afterwork,
  from,
  to,
}: {
  data: State;
  items: FieldItem<QualityCheck>[];
  afterwork: AfterworkRow[];
  from: string;
  to: string;
}) {
  const s = useMemo(
    () =>
      meoSummary(
        items,
        data.catalog ?? [],
        from,
        to,
        (data.productionTeams ?? []).map(t => ({ name: t.name, members: t.members })),
      ),
    [items, data.catalog, data.productionTeams, from, to],
  );
  const a = useMemo(() => afterworkSummary(afterwork, from, to), [afterwork, from, to]);
  const teams = s.teams.some(t => t.name !== '—');
  return (
    <div className="meo-report">
      <div className="stats ops-stats">
        {(
          [
            ['Ellenőrzött', nf(s.checked), 'db'],
            ['Megfelelt', s.okRate === null ? '—' : nf(s.okRate, 1) + '%', nf(s.ok) + ' db'],
            ['Selejt', nf(s.scrap), 'db · ' + ft(s.scrapValue)],
            ['Javítandó', nf(s.repair), 'db · ' + ft(s.repairValue)],
            ['Hibás súly', nf(Math.round(s.kg)), 'kg'],
          ] as const
        ).map(([k, v, u]) => (
          <div key={k} className={'stat' + (k === 'Selejt' && s.scrap ? ' rc-alert' : '')}>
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
      <div className="meo-report-grid">
        {teams && (
          <div>
            <h3>Csapatonként (legtöbb hibás darab elöl)</h3>
            <Table
              head={['Csapat / gyártó', 'Selejt', 'Javítandó', 'Selejt értéke']}
              rows={s.teams.map(t => [t.name, nf(t.scrap), nf(t.repair), ft(t.value)])}
            />
          </div>
        )}
        <div>
          <h3>Hibaokok</h3>
          <Table head={['Hiba', 'Darab']} rows={s.defects.map(d => [d.name, nf(d.qty)])} />
        </div>
        <div>
          <h3>Termékenként</h3>
          <Table
            head={['Termék', 'Hibás db', 'Súly (kg)', 'Érték']}
            rows={s.products.map(p => [p.name, nf(p.qty), p.kg ? nf(Math.round(p.kg)) : '—', ft(p.value)])}
          />
        </div>
        <div>
          <h3>
            Utómunka és javítás · {nf(a.afterwork)} utómunka, {nf(a.repair)} javítás
            {a.minutes > 0 ? ', ' + nf(a.minutes / 60, 1) + ' óra' : ''}
          </h3>
          <Table
            head={['Termék', 'Darab', 'Munkaidő (perc)']}
            rows={a.products.map(p => [p.name, nf(p.qty), nf(p.minutes)])}
          />
          {a.afterwork + a.repair > 0 && (
            <p className="footnote">
              Eredmény: megfelelt {nf(a.ok)}, újra javításra {nf(a.again)}, selejt {nf(a.scrap)}.
            </p>
          )}
        </div>
      </div>
      <p className="footnote ld-wrap">
        Forrás: a SharePoint „JavSelAzonosito” és „UtomunkaEsJavitas” listája, a rögzítés napja szerint (az
        értékcsökkent darab a javítandók között). Az érték a cikktörzs nettó eladási ára (ERP, ennek hiányában
        webáruházas nettó ár) × darab.
        {s.unpriced > 0 && ` ${nf(s.unpriced)} hibás darabnak nincs ára, az értékben nem szerepel.`}
      </p>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  if (!rows.length) return <p className="footnote">Nincs hibás darab az időszakban.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={i ? 'num' : ''}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 15).map(r => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} className={i ? 'num' : ''}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
