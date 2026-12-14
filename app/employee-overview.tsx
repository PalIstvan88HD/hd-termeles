'use client';
import Choice, { machineOptions } from './choice';
import { useEffect, useMemo, useState } from 'react';
import PinnedChart from './pinned-chart';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList, Legend } from 'recharts';
import { CalendarDays, ChevronLeft, ChevronRight, Users, Camera, RefreshCw, Target, Plus } from 'lucide-react';
import { dateAdd, type Actual, type Shift } from '../lib/model';
import { employeeKey, type EmployeeDayResult, type EmployeePhotos } from '../lib/employees';
import {
  machineNorms,
  targetMachine,
  workerAssessment,
  workersWithTargets,
  machineAssessment,
  assessmentLabels,
  targetId,
  type EmployeeTarget,
  type TargetChange,
  type TargetMachine,
} from '../lib/targets';
import EmployeeAvatar from './employee-avatar';
import OverviewSection from './overview-section';
import { rosterAssignments, activeRosterTargets, workersWithRoster, activeRoster } from '../lib/roster';
import EmployeeTargetEditor from './employee-target-editor';
const number = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 3 });
export default function EmployeeOverview({
  records,
  month,
  machine,
  photos,
  onManagePhotos,
  onOpenRoster,
  employees,
  shifts,
  targets,
  targetHistory,
  onSaveTarget,
  saving,
  dataVersion,
}: {
  records: Actual[];
  month: string;
  machine: string;
  photos: EmployeePhotos;
  onManagePhotos: () => void;
  onOpenRoster: (date: string) => void;
  employees: string[];
  shifts: Shift[];
  targets: EmployeeTarget[];
  targetHistory: TargetChange[];
  onSaveTarget: (target: EmployeeTarget) => Promise<boolean>;
  saving: boolean;
  dataVersion: string;
}) {
  const dates = useMemo(
    () => [...new Set(records.filter(r => r.date.startsWith(month)).map(r => r.date))].sort(),
    [records, month],
  );
  const [date, setDate] = useState(dates.at(-1) ?? month + '-01'),
    [result, setResult] = useState<EmployeeDayResult | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [person, setPerson] = useState('Mind'),
    [metric, setMetric] = useState<'loads' | 'products'>('loads'),
    [retry, setRetry] = useState(0),
    [editing, setEditing] = useState<{ name: string; machine: TargetMachine } | null>(null);
  const dailyFingerprint = useMemo(() => JSON.stringify(records.filter(r => r.date === date)), [records, date]);
  useEffect(() => {
    setDate(dates.at(-1) ?? month + '-01');
    setPerson('Mind');
  }, [month]);
  useEffect(() => {
    setResult(null);
    setError('');
    setPerson('Mind');
    if (!/^20\d\d-\d\d-\d\d$/.test(date)) {
      setBusy(false);
      return;
    }
    const abort = new AbortController();
    setBusy(true);
    fetch('/api/employees/stats?date=' + encodeURIComponent(date) + '&machine=' + encodeURIComponent(machine), {
      signal: abort.signal,
    })
      .then(async r => {
        const j = (await r.json()) as EmployeeDayResult & { error?: string };
        if (!r.ok) throw Error(j.error || 'A dolgozói kimutatás nem tölthető be.');
        if (!abort.signal.aborted) setResult(j);
      })
      .catch(e => {
        if (!abort.signal.aborted) setError((e as Error).message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setBusy(false);
      });
    return () => abort.abort();
  }, [date, machine, retry, dataVersion, dailyFingerprint]);
  const assignments = rosterAssignments(shifts, date, machine);
  const scopedTargets = activeRosterTargets(targets, shifts, date, machine);
  const allWorkers = result ? workersWithRoster(result, scopedTargets, assignments, machine) : [];
  const workers = allWorkers.filter(w => person === 'Mind' || w.key === person);
  const available = metric === 'loads' ? result?.totals.hasLoads : result?.totals.hasProducts;
  const assessments = new Map(
    workers.map(w => [
      w.key,
      workerAssessment(
        w,
        scopedTargets,
        date,
        !!result?.totals.hasLoads,
        assignments.filter(a => a.key === w.key).map(a => a.machine),
      ),
    ]),
  );
  const values = workers.map(w => ({
    name: w.name,
    value: available && w.hasData ? w[metric] : null,
    expected: metric === 'loads' ? assessments.get(w.key)?.expected : null,
  }));
  const metricLabel = metric === 'loads' ? 'Karszám' : 'Termékdarabszám';
  const summaryLoads = person === 'Mind' ? (result?.totals.loads ?? 0) : workers.reduce((n, w) => n + w.loads, 0),
    summaryProducts = person === 'Mind' ? (result?.totals.products ?? 0) : workers.reduce((n, w) => n + w.products, 0);
  const value = (n: number, kind: 'loads' | 'products') =>
    (kind === 'loads' ? result?.totals.hasLoads : result?.totals.hasProducts) ? number(n) : '—';
  function edit(name: string, m?: string) {
    setEditing({
      name,
      machine: targetMachine(m ?? '') ? (m as TargetMachine) : targetMachine(machine) ? machine : 'Ferry',
    });
  }
  return (
    <section className="employee-section">
      <div className="employee-section-heading">
        <div>
          <span className="eyebrow">NAPI DOLGOZÓI NÉZET</span>
          <h2>Napi beosztás és teljesítés</h2>
          <p>
            A gép és a műszak a beosztásból érkezik. Ez a nézet a NormaX-ban belépett dolgozó nyers adatait mutatja; a
            gépkezelő párosok közös eredménye a Csapatteljesítmény részben található.
          </p>
        </div>
        <div className="employee-heading-actions">
          <button
            className="button primary"
            disabled={!date}
            onClick={() => edit(person === 'Mind' ? '' : (workers[0]?.name ?? ''))}
          >
            <Plus size={16} />
            Napi cél kiírása
          </button>
          <button className="button" onClick={onManagePhotos}>
            <Camera size={16} />
            Dolgozói képek
          </button>
        </div>
      </div>
      <div className="filters employee-filters">
        <button
          className="icon-button"
          aria-label="Dolgozói statisztika előző napja"
          disabled={!date}
          onClick={() => {
            if (date) setDate(dateAdd(date, -1));
          }}
        >
          <ChevronLeft size={17} />
        </button>
        <label>
          Kiválasztott nap
          <input
            type="date"
            aria-label="Dolgozói kimutatás napja"
            value={date}
            onChange={e => setDate(e.target.value)}
          />
        </label>
        <button
          className="icon-button"
          aria-label="Dolgozói statisztika következő napja"
          onClick={() => {
            if (date) setDate(dateAdd(date, 1));
          }}
        >
          <ChevronRight size={17} />
        </button>
        <label>
          Dolgozó
          <select aria-label="Dolgozói kimutatás személye" value={person} onChange={e => setPerson(e.target.value)}>
            <option value="Mind">Összes dolgozó</option>
            {allWorkers.map(w => (
              <option key={w.key} value={w.key}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <span className="badge blue">{machine === 'Mind' ? 'Összes gép és munkaterület' : machine}</span>
        <button className="text-button" onClick={() => setDate(dates.at(-1) ?? month + '-01')}>
          A hónap utolsó adatos napja
        </button>
        <button className="text-button" onClick={() => onOpenRoster(date)}>
          <CalendarDays size={14} />
          Műszakbeosztás
        </button>
      </div>
      <details className="norm-reference-fold">
        <summary>Alapnormák és számítási szabályok</summary>
        <div className="norm-reference">
          <Target size={17} />
          <strong>Karonkénti teljes napi alap:</strong>
          {Object.entries(machineNorms).map(([name, norm]) => (
            <span key={name}>
              {name}: <b>{norm.perArm}</b> / öntőkar · {norm.referenceShifts} műszak együtt
            </span>
          ))}
          <small>
            A gép és a műszakszám automatikusan a beosztásból érkezik; a gépen belüli karfelelősség és a napi elvárás
            pontosítható.
          </small>
        </div>
      </details>
      {error && (
        <div className="error" role="alert">
          {error}
          <button className="text-button" onClick={() => setRetry(v => v + 1)}>
            <RefreshCw size={15} />
            Újrapróbálás
          </button>
        </div>
      )}
      {busy && (
        <div className="panel empty" role="status">
          A napi dolgozói adatok betöltése…
        </div>
      )}
      {result && !busy && (
        <>
          {result.source === 'unavailable' && (
            <div className="notice">
              Ez a napi import nem tartalmaz visszaellenőrizhető dolgozóneveket. A dolgozói bontáshoz töltsd fel újra a
              teljes napi exportot az „Alkalmazott” oszloppal együtt.
            </div>
          )}
          {result.unassignedRows > 0 && (
            <div className="notice">
              Névhez nem rendelt munkabejegyzések is vannak: {value(result.unassigned.loads, 'loads')} kar,{' '}
              {value(result.unassigned.products, 'products')} termék. Ezeket nem osztjuk szét a beosztás alapján.
            </div>
          )}
          <div className="employee-day-summary">
            <div>
              <Users size={18} />
              <strong>{result.source === 'unavailable' ? '—' : workers.filter(w => w.hasData).length}</strong>
              <span>Névvel rögzítő kolléga</span>
            </div>
            <div>
              <strong>{value(summaryLoads, 'loads')}</strong>
              <span>Kemencébe küldött kar · alkalom</span>
            </div>
            <div>
              <strong>{value(summaryProducts, 'products')}</strong>
              <span>Leöntött termék · db</span>
            </div>
          </div>
          {workers.length > 0 ? (
            <>
              <OverviewSection
                id="employee-day-chart"
                title="Napi dolgozói oszlopdiagram"
                description="Tény és elvárt karszám vagy termékdarabszám"
              >
                <section className="panel employee-chart">
                  <div className="panel-head">
                    <div>
                      <h2>
                        Dolgozónkénti {metric === 'loads' ? 'tény és elvárt karszám' : 'termékdarabszám'} · {date}
                      </h2>
                      <p>{machine === 'Mind' ? 'Összes gép és munkaterület' : machine} · Név szerinti sorrend</p>
                    </div>
                    <div className="choice-field">
                      <span>Mutató</span>
                      <Choice
                        label="Mutató"
                        size="sm"
                        value={metric}
                        onChange={v => setMetric(v as 'loads' | 'products')}
                        options={[
                          { value: 'loads', label: 'Karszám' },
                          { value: 'products', label: 'Darabszám' },
                        ]}
                      />
                    </div>
                  </div>
                  {available || (metric === 'loads' && values.some(v => v.expected !== null)) ? (
                    <PinnedChart width={Math.max(580, workers.length * 135)} height={345} axisWidth={70}>
                      <ResponsiveContainer width="100%" height={345}>
                        <BarChart
                          data={values}
                          margin={{ top: 28, right: 20, left: 10, bottom: 55 }}
                          accessibilityLayer
                        >
                          <CartesianGrid vertical={false} stroke="#e5edf3" />
                          <XAxis
                            dataKey="name"
                            interval={0}
                            tick={{ fontSize: 11, fill: '#607787' }}
                            angle={-22}
                            textAnchor="end"
                            height={65}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals
                            tick={{ fontSize: 11, fill: '#71818c' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Legend verticalAlign="top" height={28} iconSize={9} wrapperStyle={{ fontSize: 11 }} />
                          <Bar
                            dataKey="value"
                            name={metric === 'loads' ? 'Rögzített karszám' : metricLabel}
                            fill="#1479bb"
                            maxBarSize={45}
                            radius={[4, 4, 0, 0]}
                            isAnimationActive={false}
                          >
                            <LabelList dataKey="value" position="top" style={{ fontSize: 12, fill: '#36556a' }} />
                          </Bar>
                          {metric === 'loads' && (
                            <Bar
                              dataKey="expected"
                              name="Elvárt karszám"
                              fill="#a5bfd1"
                              maxBarSize={45}
                              radius={[4, 4, 0, 0]}
                              isAnimationActive={false}
                            >
                              <LabelList
                                dataKey="expected"
                                position="top"
                                formatter={v => (v === null || v === undefined ? '' : number(Number(v)))}
                                style={{ fontSize: 12, fill: '#607787' }}
                              />
                            </Bar>
                          )}
                        </BarChart>
                      </ResponsiveContainer>
                    </PinnedChart>
                  ) : (
                    <div className="empty">
                      Erre a napra nincs rögzített {metric === 'loads' ? 'Kemencébe küldés' : 'Szerszám szerelés'}{' '}
                      fázis.
                    </div>
                  )}
                  <p className="footnote">
                    Az elvárás karszámra vonatkozik. Hiányzó vagy nem teljes gépcél helyén nem rajzolunk becsült
                    elvárást.
                  </p>
                </section>
              </OverviewSection>
              <OverviewSection
                id="employee-day-list"
                title="Dolgozók részletei és napi céljai"
                description={`${workers.length} kolléga · beosztás és rögzített gépek`}
              >
                <div className="employee-disclosures">
                  {workers.map(worker => {
                    const assessment = assessments.get(worker.key)!;
                    const own = scopedTargets.filter(t => employeeKey(t.employee) === worker.key);
                    const assigned = assignments.filter(a => a.key === worker.key);
                    const plannedRoles = activeRoster(shifts, date).filter(s => employeeKey(s.name) === worker.key);
                    const machineNames = [
                      ...new Set([
                        ...assigned.map(a => a.machine),
                        ...worker.machines.map(m => m.name),
                        ...own.map(t => t.machine),
                      ]),
                    ];
                    return (
                      <details className="employee-detail" key={worker.key}>
                        <summary>
                          <EmployeeAvatar name={worker.name} photos={photos} size="medium" />
                          <div className="employee-detail-name">
                            <strong>{worker.name}</strong>
                            <span className="roster-planned-label">
                              Beosztás:{' '}
                              {assigned.length
                                ? assigned.map(a => a.machine + ' (' + a.shiftNames.join(' + ') + ')').join(' · ')
                                : plannedRoles.length
                                  ? [...new Set(plannedRoles.map(s => s.area + ' · ' + s.shift))].join(' / ')
                                  : 'Nincs rögzítve'}
                            </span>
                            <span>
                              NormaX:{' '}
                              {worker.machines.length
                                ? worker.machines.map(m => m.name).join(' · ')
                                : 'Még nincs munkabejegyzés'}
                            </span>
                            {assigned.some(a => a.conflict) && (
                              <span className="roster-conflict-label">Beosztási ütközés · pontosítás szükséges</span>
                            )}
                          </div>
                          <span className={'target-status target-status-' + assessment.state}>
                            {assessmentLabels[assessment.state]}
                          </span>
                          <div className="employee-detail-count">
                            <strong>{worker.hasData ? value(worker.loads, 'loads') : '—'}</strong>
                            <span>tény kar</span>
                          </div>
                          <div className="employee-detail-count">
                            <strong>{assessment.expected === null ? '—' : number(assessment.expected)}</strong>
                            <span>elvárt kar</span>
                          </div>
                          <div className="employee-detail-count">
                            <strong>{worker.hasData ? value(worker.products, 'products') : '—'}</strong>
                            <span>termék</span>
                          </div>
                          <ChevronRight size={18} className="employee-detail-arrow" />
                        </summary>
                        <div className="employee-detail-body">
                          <div className="target-detail-tools">
                            <span>A gép és a műszakszám a napi műszakbeosztásból érkezik.</span>
                            <button
                              className="button"
                              disabled={saving}
                              onClick={() =>
                                edit(worker.name, assigned[0]?.machine ?? machineNames.find(targetMachine))
                              }
                            >
                              <Target size={15} />
                              Napi cél beállítása
                            </button>
                          </div>
                          <div className="table-wrap">
                            <table>
                              <thead>
                                <tr>
                                  <th>Gép / öntőkar</th>
                                  <th className="num">Tény kar</th>
                                  <th className="num">Elvárt kar</th>
                                  <th className="num">Teljesítés</th>
                                  <th className="num">Termék (db)</th>
                                  <th>Állapot</th>
                                </tr>
                              </thead>
                              <tbody>
                                {machineNames.map(name => (
                                  <MachineRows
                                    key={name}
                                    name={name}
                                    data={worker.machines.find(m => m.name === name)}
                                    target={own.find(t => t.machine === name)}
                                    showLoads={!!result.totals.hasLoads}
                                    showProducts={!!result.totals.hasProducts}
                                    scheduled={assigned.some(a => a.machine === name && !a.conflict)}
                                    onEdit={() => edit(worker.name, name)}
                                  />
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {own.length > 0 && (
                            <div className="saved-target-notes">
                              {own.map(t => (
                                <p key={t.id}>
                                  <strong>{t.machine}:</strong>{' '}
                                  {t.armIds.length ? t.armIds.join(', ') : 'Közvetlen napi cél'} ·{' '}
                                  {number(t.workedShifts)} műszak · {t.manual ? 'egyedi elvárás' : 'számított cél'}
                                  {t.note ? ' · ' + t.note : ''}
                                  <small>
                                    {t.updatedAt ? 'Mentve: ' + new Date(t.updatedAt).toLocaleString('hu-HU') : ''}
                                    {t.updatedBy ? ' · ' + t.updatedBy : ''}
                                  </small>
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </OverviewSection>
            </>
          ) : (
            <div className="panel empty">
              <CalendarDays size={25} />
              <p>
                {result.hasData
                  ? 'Nincs névhez rendelhető dolgozói bejegyzés ezen a napon.'
                  : 'Ezen a napon nincs betöltött munkabejegyzés vagy kiírt dolgozói cél a kiválasztott körre.'}
              </p>
            </div>
          )}
          <p className="footnote">
            A célérték és annak alapjai a kiválasztott napra mentődnek, későbbi módosításuk naplózott. Hiányzó
            tényadatból nem állapítunk meg sikertelen teljesítést. Több gép esetén az állapot az egyes gépcélok
            teljesítését vizsgálja; az egyik gép túlteljesítése nem fedezi a másik hiányát.
          </p>
        </>
      )}
      {editing && (
        <EmployeeTargetEditor
          key={date}
          date={date}
          initialName={editing.name}
          initialMachine={editing.machine}
          targets={targets}
          shifts={shifts}
          history={targetHistory}
          onSave={onSaveTarget}
          onClose={() => setEditing(null)}
          onOpenRoster={() => {
            setEditing(null);
            onOpenRoster(date);
          }}
          busy={saving}
        />
      )}
    </section>
  );
}
function MachineRows({
  name,
  data,
  target,
  showLoads,
  showProducts,
  scheduled,
  onEdit,
}: {
  name: string;
  data: EmployeeDayResult['workers'][number]['machines'][number] | undefined;
  target: EmployeeTarget | undefined;
  showLoads: boolean;
  showProducts: boolean;
  scheduled: boolean;
  onEdit: () => void;
}) {
  const assessment = machineAssessment(data, target, showLoads);
  return (
    <>
      <tr className="machine-subtotal">
        <td>
          {name}
          {targetMachine(name) && scheduled && (
            <button type="button" className="text-button" onClick={onEdit}>
              Cél átírása
            </button>
          )}
        </td>
        <td className="num">{showLoads && data?.hasData ? number(data.loads) : '—'}</td>
        <td className="num">{target ? number(target.expected) : '—'}</td>
        <td className="num">
          {assessment.percent === null
            ? '—'
            : assessment.percent.toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + '%'}
        </td>
        <td className="num">{showProducts && data?.hasData ? number(data.products) : '—'}</td>
        <td>
          {targetMachine(name) ? (
            <span className={'target-status target-status-' + assessment.state}>
              {assessmentLabels[assessment.state]}
            </span>
          ) : (
            'Nem karos munkaterület'
          )}
        </td>
      </tr>
      {data?.arms.map(a => (
        <tr key={a.arm}>
          <td className="employee-arm-cell">{a.arm}</td>
          <td className="num">{showLoads ? number(a.loads) : '—'}</td>
          <td className="num">—</td>
          <td className="num">—</td>
          <td className="num">{showProducts ? number(a.products) : '—'}</td>
          <td>
            <small>Az egyéni cél gépszinten rögzített.</small>
          </td>
        </tr>
      ))}
    </>
  );
}
