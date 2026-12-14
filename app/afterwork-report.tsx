'use client';
import Choice, { machineOptions } from './choice';
import PinnedChart from './pinned-chart';
import { afterworkExportRows } from '../lib/export-rows';
import { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts';
import EmployeeAvatar from './employee-avatar';
import { useEmployeePhotos } from './use-employee-photos';
import type { Actual } from '../lib/model';
import { afterworkRows, afterworkSeries } from '../lib/afterwork';
import { validReportRange } from '../lib/report';
import { isActiveEmployee } from '../lib/employee-directory';
export default function AfterworkReport({
  from,
  to,
  dataVersion,
  defaultGroup = 'date',
}: {
  from: string;
  to: string;
  dataVersion: string;
  defaultGroup?: 'date' | 'employee' | 'phase';
}) {
  const photos = useEmployeePhotos();
  const [records, setRecords] = useState<Actual[]>([]),
    [inactive, setInactive] = useState<string[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [employee, setEmployee] = useState(''),
    [phase, setPhase] = useState(''),
    [group, setGroup] = useState<'date' | 'employee' | 'phase'>(defaultGroup),
    [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setRecords([]);
    if (!validReportRange(from, to)) return;
    setLoading(true);
    fetch(`/api/reports/afterwork?from=${from}&to=${to}`, { signal: controller.signal })
      .then(async r => {
        const j = (await r.json()) as { records: Actual[]; inactive?: string[]; error?: string };
        if (!r.ok) throw Error(j.error);
        setRecords(j.records);
        setInactive(j.inactive ?? []);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [from, to, dataVersion]);
  useEffect(() => setPage(0), [from, to, employee, phase, records]);
  const rows = useMemo(() => afterworkRows(records, from, to, employee, phase), [records, from, to, employee, phase]);
  // dolgozónkénti nézet: csak a jelenlegi kollégák
  const active = isActiveEmployee({ inactiveEmployees: inactive });
  const series = afterworkSeries(group === 'employee' ? rows.filter(r => active(r.employee)) : rows, group),
    points = group === 'date' ? [...series].sort((a, b) => b.label.localeCompare(a.label)) : series;
  const total = rows.reduce((n, r) => n + r.qty, 0);
  const missing = rows.filter(r => !r.employee?.trim()).length;
  async function download() {
    try {
      const { downloadExcel } = await import('../lib/excel');
      downloadExcel(afterworkExportRows(rows), `rotatech-utomunka-${from}-${to}.xlsx`);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="panel afterwork-report">
      <div className="panel-head">
        <div>
          <h2>Utómunka · Utómunka-1</h2>
          <p>
            {from} – {to} · A dátumszűrést követi; a gép- és öntőkarszűrés nem érinti.
          </p>
        </div>
        <strong>
          {loading
            ? 'Betöltés…'
            : error
              ? '—'
              : rows.length
                ? total.toLocaleString('hu-HU') + ' rögzített db'
                : 'Nincs adat'}
        </strong>
      </div>
      <div className="report-local-controls">
        <label>
          Dolgozó
          <select value={employee} onChange={e => setEmployee(e.target.value)}>
            <option value="">Minden dolgozó</option>
            {[...new Set(records.filter(r => active(r.employee)).map(r => r.employee!.trim()))].sort().map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Munkafázis
          <select value={phase} onChange={e => setPhase(e.target.value)}>
            <option value="">Minden munkafázis</option>
            {[...new Set(records.map(r => r.phase || r.kind))].sort().map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="choice-field">
          <span>Oszlopdiagram bontása</span>
          <Choice
            label="Oszlopdiagram bontása"
            size="sm"
            value={group}
            onChange={v => setGroup(v as typeof group)}
            options={[
              { value: 'date', label: 'Naponta' },
              { value: 'employee', label: 'Dolgozónként' },
              { value: 'phase', label: 'Munkafázisonként' },
            ]}
          />
        </div>
        <button className="button" disabled={loading || !!error || !rows.length} onClick={download}>
          Utómunka Excel letöltése
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {missing > 0 && (
        <div className="notice">
          {missing} összesített sorban hiányzik a dolgozó neve. Beosztásból nem következtetünk a gyártóra.
        </div>
      )}
      <p className="footnote">
        A munkabejegyzésnél rögzített dolgozó és nap látható. Több munkafázis összege munkafázis-darabszám; ugyanaz a
        termék több műveletnél is szerepelhet.
      </p>
      {!loading && !error && points.length > 0 && group === 'employee' && (
        <ul className="people-bars">
          {points.map((p, i) => (
            <li key={p.label}>
              <span className="people-bars-rank">{i + 1}.</span>
              <EmployeeAvatar name={p.label} photos={photos} size="medium" />
              <span className="people-bars-name">{p.label}</span>
              <span className="people-bars-track">
                <b style={{ width: Math.max(1, (p.value / Math.max(1, points[0].value)) * 100) + '%' }} />
              </span>
              <strong>{p.value.toLocaleString('hu-HU')} db</strong>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && points.length > 0 && group !== 'employee' && (
        <PinnedChart width={Math.max(600, points.length * 95)} height={320} axisWidth={70}>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={points} margin={{ top: 20, right: 20, left: 10, bottom: 60 }} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" interval={0} angle={-30} textAnchor="end" height={85} tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} />
              <Tooltip formatter={v => [Number(v).toLocaleString('hu-HU'), 'Rögzített db']} />
              <Bar dataKey="value" fill="#1479bb" maxBarSize={48} isAnimationActive={false}>
                <LabelList dataKey="value" position="top" fontSize={11} fill="currentColor" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </PinnedChart>
      )}
      <details className="afterwork-rows">
        <summary>Tételes lista · {rows.length.toLocaleString('hu-HU')} sor</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nap</th>
                <th>Dolgozó</th>
                <th>Munkafázis</th>
                <th>Termék / munkalap</th>
                <th className="num">Rögzített db</th>
                <th className="num">Selejt</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(page * 100, (page + 1) * 100).map((r, i) => (
                <tr key={i}>
                  <td>{r.date}</td>
                  <td>{r.employee || 'Nincs megadva'}</td>
                  <td>{r.phase || r.kind}</td>
                  <td>{r.product || 'Nincs megadva'}</td>
                  <td className="num">{r.qty.toLocaleString('hu-HU')}</td>
                  <td className="num">{r.scrap.toLocaleString('hu-HU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 100 && (
          <div className="photo-actions">
            <button className="button" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
              Előző
            </button>
            <span>
              {page + 1} / {Math.ceil(rows.length / 100)} oldal · {rows.length} sor
            </span>
            <button className="button" disabled={(page + 1) * 100 >= rows.length} onClick={() => setPage(p => p + 1)}>
              Következő
            </button>
          </div>
        )}
      </details>
      {!rows.length && !loading && !error && (
        <div className="empty">Erre az időszakra és szűrésre nincs Utómunka-1 munkabejegyzés.</div>
      )}
    </section>
  );
}
