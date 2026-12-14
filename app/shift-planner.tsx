'use client';
import Choice from './choice';
import { Fragment, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Plus, X, ChevronLeft, ChevronRight, RefreshCw, Trash2, ArrowLeftRight } from 'lucide-react';
import { budapestToday, monday, dateAdd, weekDays, hu, type State, type Shift } from '../lib/model';
import { automaticShiftFill } from '../lib/auto-shifts';
import { approvalOf, leadDates, type Leave } from '../lib/lead';
import { groupShift } from '../lib/shift-groups';
import { shiftEligibility, validateProfileAssignments } from '../lib/employee-profiles';
import { activeEmployees, validateInactiveAssignments } from '../lib/employee-directory';
import { employeeKey } from '../lib/employees';
import { dayLabel, plannerDates } from '../lib/planner-calendar';
import { calendarDay, shiftWeekend, baseCalendar, type WorkCalendar } from '../lib/work-calendar';
import {
  shiftAreas,
  morningOnly,
  shiftLayout,
  shiftRowKey,
  shiftRowsFor,
  saveShiftDays,
  moveShift,
  changeShiftRow,
  validateShiftEdits,
  clearShiftWeek,
  moveTeamShifts,
} from '../lib/shift-planning';
import ReleasePanel from './release-panel';
import EmployeeAvatar from './employee-avatar';
import type { EmployeePhotos } from '../lib/employees';
import { stationColor, stationColors } from '../lib/station-colors';
/** A hét napjaira eső jóváhagyott szabadságok (Műszakvezetés) „nap:kolléga-kulcs” formában. */
async function approvedLeave(week: string) {
  const days = weekDays(week),
    out = new Set<string>(),
    list: { date: string; name: string; kind: 'Szabadság' | 'Beteg' }[] = [];
  for (const year of new Set(days.map(d => d.slice(0, 4)))) {
    const r = await fetch('/api/lead?view=leaves&year=' + year, { cache: 'no-store' });
    if (!r.ok) throw Error('A jóváhagyott szabadságok nem tölthetők be.');
    const { leaves, sick } = (await r.json()) as {
      leaves: { ref: string; date: string; data: Leave }[];
      sick?: { ref: string; date: string }[];
    };
    for (const s of sick ?? [])
      if (days.includes(s.date)) {
        out.add('sick:' + s.date + ':' + employeeKey(s.ref));
        list.push({ date: s.date, name: s.ref, kind: 'Beteg' });
      }
    for (const l of leaves)
      if (approvalOf(l.data) === 'approved')
        for (const d of leadDates(l.date, l.data.to))
          if (days.includes(d)) {
            out.add(d + ':' + employeeKey(l.ref));
            list.push({ date: d, name: l.ref, kind: 'Szabadság' });
          }
  }
  return { set: out, list };
}

export default function ShiftPlanner({
  data,
  save,
  busy,
  week,
  setWeek,
  revision,
  onIssued,
  employees,
  photos,
}: {
  data: State;
  save: (s: State, message: string) => Promise<boolean>;
  busy: boolean;
  week: string;
  setWeek: (w: string) => void;
  revision: number;
  onIssued: () => Promise<void>;
  employees: string[];
  photos: EmployeePhotos;
}) {
  const clearLock = useRef(false);
  const [clearWeekTarget, setClearWeekTarget] = useState<string | null>(null),
    [clearing, setClearing] = useState(false),
    [clearError, setClearError] = useState('');
  const [draft, setDraft] = useState<Shift | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState(''),
    [drag, setDrag] = useState<string | null>(null),
    [drop, setDrop] = useState(''),
    [calendar, setCalendar] = useState<Record<string, WorkCalendar>>({}),
    [calendarBusy, setCalendarBusy] = useState(false),
    [source, setSource] = useState(''),
    [deleteRow, setDeleteRow] = useState<{ area: string; row: number; shift: string } | null>(null),
    [teamMove, setTeamMove] = useState<string | null>(null),
    [autoReport, setAutoReport] = useState<ReturnType<typeof automaticShiftFill> | null>(null),
    [away, setAway] = useState<Awaited<ReturnType<typeof approvedLeave>>['list']>([]);
  const days = weekDays(week),
    years = [...new Set(days.map(d => d.slice(0, 4)))].join(',');
  const refresh = useCallback(
    async (force = false) => {
      setCalendarBusy(true);
      try {
        const result = await Promise.all(
          years.split(',').map(async year => {
            const r = await fetch('/api/work-calendar?year=' + year + (force ? '&refresh=1' : ''));
            const j = (await r.json()) as { calendar: WorkCalendar; error?: string };
            if (!r.ok) throw Error(j.error);
            return [year, j.calendar] as const;
          }),
        );
        setCalendar(Object.fromEntries(result));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setCalendarBusy(false);
      }
    },
    [years, data.workCalendarSources],
  );
  useEffect(() => {
    refresh();
  }, [refresh]);
  const weekShifts = data.shifts.filter(s => monday(s.date) === week);
  useEffect(() => {
    let live = true;
    setAway([]);
    approvedLeave(week)
      .then(r => live && setAway(r.list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [week]);
  useEffect(() => {
    setDraft(null);
    setSelected([]);
    setError('');
    setDrag(null);
    setAutoReport(null);
    setClearWeekTarget(null);
    setClearError('');
  }, [week]);
  const weekend = shiftWeekend(data, week, calendar),
    visible = plannerDates(week, weekend),
    automaticSaturday = calendarDay(days[5], calendar).type === 'working-saturday';
  const areas = shiftAreas(data.shifts, week),
    names = activeEmployees(data, employees);
  const layouts = useMemo(
    () =>
      Object.fromEntries(
        areas.flatMap(a =>
          ['Délelőtt', 'Délután'].map(shift => [
            shiftRowKey(week, a.area, shift),
            shiftLayout(data.shifts, week, a.area, shiftRowsFor(data, week, a.area, shift), shift),
          ]),
        ),
      ),
    [data.shifts, data.shiftRows, week],
  );
  function open(date: string, area: string, shift: string, row: number, record?: Shift) {
    setError('');
    setSelected([date]);
    setDraft(
      record
        ? { ...record, row, hours: Math.max(8, record.hours) }
        : {
            id: crypto.randomUUID(),
            date,
            area,
            shift,
            row,
            slot: row + 1 + '. hely',
            name: '',
            status: 'Beosztva',
            hours: 8,
            actual: null,
            moved: false,
          },
    );
  }
  const conflicts = (name: string) =>
    selected.filter(date =>
      data.shifts.some(
        s =>
          s.date === date &&
          s.id !== draft?.id &&
          employeeKey(s.name) === employeeKey(name) &&
          !(
            s.area === draft?.area &&
            s.shift === draft?.shift &&
            layouts[shiftRowKey(week, s.area, s.shift)]?.positions.get(s.id) === draft?.row &&
            employeeKey(s.name) === employeeKey(draft.name)
          ),
      ),
    );
  async function store(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    setError('');
    try {
      let next = saveShiftDays(data, draft, selected);
      validateInactiveAssignments(next.shifts, data.shifts, data.inactiveEmployees);
      validateProfileAssignments(next, data.shifts);
      const wd = { ...weekend };
      if (selected.includes(days[5])) wd.saturday = true;
      if (selected.includes(days[6])) wd.sunday = true;
      next = { ...next, shiftWorkdays: { ...data.shiftWorkdays, [week]: wd } };
      if (
        await save(
          next,
          `${draft.name} · ${draft.area} · ${draft.shift} beosztva: ${selected.join(', ')} · ${draft.hours} óra/nap`,
        )
      )
        setDraft(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function update(s: Shift, changes: Partial<Shift>) {
    setError('');
    const shifts = data.shifts.map(p => (p.id === s.id ? { ...p, ...changes, hours: Math.max(8, p.hours) } : p));
    try {
      validateShiftEdits(shifts, data.shifts);
      await save({ ...data, shifts }, s.name + ' · ' + s.date + ' státusza módosítva');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function remove(s: Shift) {
    await save(
      { ...data, shifts: data.shifts.filter(p => p.id !== s.id) },
      s.name + ' · ' + s.date + ' beosztás törölve',
    );
  }
  async function dropShift(date: string, area: string, shift: string, row: number) {
    setDrop('');
    if (!drag || busy) return;
    try {
      const next = moveShift(data, drag, date, area, shift, row);
      validateProfileAssignments(next, data.shifts);
      if (next !== data) await save(next, 'Beosztás áthelyezve / csempék helyet cseréltek');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDrag(null);
    }
  }
  async function copyPrevious() {
    setError('');
    const previous = dateAdd(week, -7),
      source = data.shifts.filter(s => monday(s.date) === previous);
    if (!source.length) {
      setError('Az előző hétre nincs beosztás.');
      return;
    }
    if (data.shifts.some(s => monday(s.date) === week)) {
      setError('A célhéten már van beosztás. A másolás nem írja felül.');
      return;
    }
    const copied = source.map(s => ({
      ...s,
      id: crypto.randomUUID(),
      date: dateAdd(s.date, 7),
      hours: Math.max(8, s.hours),
      actual: null,
    }));
    try {
      validateShiftEdits([...data.shifts, ...copied], data.shifts);
      validateInactiveAssignments([...data.shifts, ...copied], data.shifts, data.inactiveEmployees);
      const rows = { ...data.shiftRows };
      for (const [key, count] of Object.entries(data.shiftRows ?? {}))
        if (key.startsWith(previous + ':')) rows[week + key.slice(previous.length)] = count;
      await save(
        {
          ...data,
          shifts: [...data.shifts, ...copied],
          shiftRows: rows,
          shiftWorkdays: { ...data.shiftWorkdays, [week]: data.shiftWorkdays?.[previous] ?? {} },
        },
        'Előző hét műszakbeosztása másolva',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function clearCurrentWeek() {
    if (!clearWeekTarget || busy || clearLock.current) return;
    clearLock.current = true;
    setClearing(true);
    setClearError('');
    try {
      const target = clearWeekTarget,
        count = data.shifts.filter(s => weekDays(target).includes(s.date)).length;
      if (
        !(await save(
          clearShiftWeek(data, target),
          target + ' teljes heti műszakbeosztása törölve · ' + count + ' tétel · délelőtt és délután, minden munkakör',
        ))
      )
        throw Error('A hét törlése nem sikerült. A korábbi beosztás megmaradt.');
      setClearWeekTarget(null);
      setDraft(null);
      setSelected([]);
      setDrag(null);
      setDrop('');
      setAutoReport(null);
    } catch (e) {
      setClearError((e as Error).message);
    } finally {
      clearLock.current = false;
      setClearing(false);
    }
  }
  async function autoFill() {
    if (busy) return;
    setError('');
    try {
      const result = automaticShiftFill(data, week, employees, calendar, (await approvedLeave(week)).set);
      if (!result.created.length) {
        setAutoReport(result);
        return;
      }
      if (await save(result.state, `${week} automatikus műszakbeosztás · ${result.created.length} új beosztás`))
        setAutoReport(result);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const clashes = data.shifts.filter(
    s =>
      days.includes(s.date) &&
      data.shifts.some(o => o.id !== s.id && o.date === s.date && employeeKey(o.name) === employeeKey(s.name)),
  );
  return (
    <div className="shift-planner">
      <div className="week-toolbar">
        <div className="week-nav">
          <button className="icon-button" aria-label="Előző beosztási hét" onClick={() => setWeek(dateAdd(week, -7))}>
            <ChevronLeft size={18} />
          </button>
          <label>
            <strong>
              {hu(week)} – {hu(days[6])}
            </strong>
            <input
              type="date"
              aria-label="Beosztási hét dátuma"
              value={week}
              onChange={e => {
                if (e.target.value) setWeek(monday(e.target.value));
              }}
            />
          </label>
          <button
            className="icon-button"
            aria-label="Következő beosztási hét"
            onClick={() => setWeek(dateAdd(week, 7))}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <button
          className="button"
          onClick={() =>
            setWeek(monday(budapestToday()))
          }
        >
          Aktuális hét
        </button>
        <label className="check-field">
          <input
            type="checkbox"
            disabled={busy || automaticSaturday}
            checked={weekend.saturday}
            onChange={e =>
              save(
                {
                  ...data,
                  shiftWorkdays: { ...data.shiftWorkdays, [week]: { ...weekend, saturday: e.target.checked } },
                },
                'Szombati beosztás ' + (e.target.checked ? 'engedélyezve' : 'elrejtve'),
              )
            }
          />
          Szombat {automaticSaturday ? '· áthelyezett munkanap' : ''}
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            disabled={busy}
            checked={weekend.sunday}
            onChange={e =>
              save(
                { ...data, shiftWorkdays: { ...data.shiftWorkdays, [week]: { ...weekend, sunday: e.target.checked } } },
                'Vasárnapi beosztás ' + (e.target.checked ? 'engedélyezve' : 'elrejtve'),
              )
            }
          />
          Vasárnap
        </label>
        <label className="check-field">
          Műszakok
          <select
            aria-label="Műszakok száma az automatikus tervezéshez"
            disabled={busy}
            value={data.shiftModes?.[week] ?? 2}
            onChange={e =>
              save(
                { ...data, shiftModes: { ...data.shiftModes, [week]: Number(e.target.value) as 1 | 2 } },
                week + ' automatikus tervezés: ' + e.target.value + ' műszak',
              )
            }
          >
            <option value={1}>1 műszak (csak délelőtt)</option>
            <option value={2}>2 műszak</option>
          </select>
        </label>
      </div>
      <ReleasePanel
        kind="shifts"
        week={week}
        revision={revision}
        disabled={busy}
        onIssued={onIssued}
        current={weekShifts}
      />
      <div className="section-tools shift-unified-tools">
        <div>
          <button className="button primary" disabled={busy || calendarBusy} onClick={autoFill}>
            Automatikus kitöltés · üres helyek
          </button>
          <button className="button" disabled={busy} onClick={copyPrevious}>
            Előző hét másolása
          </button>
          <button
            type="button"
            className="button danger"
            disabled={busy}
            onClick={() => {
              setClearError('');
              setClearWeekTarget(week);
            }}
          >
            <Trash2 size={15} />
            Hét törlése
          </button>
          <button className="button" disabled={calendarBusy} onClick={() => refresh(true)}>
            <RefreshCw size={15} />
            Naptár frissítése
          </button>
        </div>
      </div>
      <p className="shift-group-week">
        A műszak: <strong>{groupShift(data, 'A', week)}</strong> · B műszak:{' '}
        <strong>{groupShift(data, 'B', week)}</strong> · C és D műszak: <strong>mindig délelőtt</strong> · a többi
        egyműszakos kolléga is délelőtt dolgozik
      </p>
      <div className="station-legend">
        {Object.entries(stationColors).map(([area, c]) => (
          <span key={area}>
            <i style={{ background: c.color }} />
            {c.label}
          </span>
        ))}
      </div>
      <p className="footnote">
        Naponta egy kolléga egy helyen szerepelhet. Elvárt beosztás: minimum 8 óra. Zöld: szabadság · Sárga: áthelyezve.
        A csempék foglalt helyre húzva helyet cserélnek.
      </p>
      {autoReport && (
        <div className="notice auto-shift-report" role="status">
          <strong>
            {autoReport.created.length} új napi beosztás mentve · {autoReport.vacancies} üres napi hely maradt.
          </strong>
          <p>
            A meglévő beosztásokat és szabadságokat megtartottuk. 1 műszak: délelőtt; 2 műszak: A/B csoport szerinti
            heti váltás; csoport nélkül a korábbi beosztás alapján.
          </p>
          {!autoReport.days.length && <p>Ezen a héten nincs kitölthető munkanap.</p>}
          {autoReport.groupConflicts.length > 0 && (
            <details open>
              <summary>
                {autoReport.groupConflicts.length} meglévő beosztás eltér az A/B csoport heti műszakjától
              </summary>
              <ul>
                {autoReport.groupConflicts.map((c, i) => (
                  <li key={i}>
                    {c.name} · {c.date} · jelenleg: {c.actual} · csoport szerint: {c.expected}
                  </li>
                ))}
              </ul>
              <p>A meglévő beosztásokat kézzel tudod módosítani.</p>
            </details>
          )}
          {autoReport.missingProfiles.length > 0 && (
            <details>
              <summary>{autoReport.missingProfiles.length} kollégának nincs munkaköre beállítva</summary>
              <p>{autoReport.missingProfiles.join(', ')}</p>
            </details>
          )}
          {autoReport.overflow.length > 0 && (
            <details open>
              <summary>{autoReport.overflow.length} kolléga a saját munkakörében nem fért el · Utómunkára került</summary>
              <ul>
                {autoReport.overflow.map(p => (
                  <li key={p.name}>
                    {p.name} · {p.shift} · {p.dates.map(d => d.slice(5)).join(', ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {autoReport.unplaced.length > 0 && (
            <details open>
              <summary>{autoReport.unplaced.length} kollégának nem jutott szabad hely</summary>
              <ul>
                {autoReport.unplaced.map(p => (
                  <li key={p.name}>
                    {p.name} · {p.shift} · {p.dates.map(d => d.slice(5)).join(', ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {clashes.length > 0 && (
        <div className="notice">
          A korábbi beosztásban ütköző kollégák vannak:{' '}
          {[...new Set(clashes.map(s => s.name + ' (' + s.date + ')'))].join(', ')}. Új ütköző beosztást a rendszer nem
          enged menteni.
        </div>
      )}
      {years.split(',').map(year => {
        const c = calendar[year] ?? baseCalendar(Number(year));
        return (
          <div key={year} className="shift-calendar-note">
            <span>
              {year} ·{' '}
              {c.checkedAt
                ? 'Naptár ellenőrizve: ' + new Date(c.checkedAt).toLocaleString('hu-HU')
                : 'Utolsó ismert naptár · online ellenőrzés folyamatban vagy nem sikerült'}
            </span>
            {c.warnings.map(w => (
              <small key={w}>{w}</small>
            ))}
            <a href={c.source} target="_blank" rel="noreferrer">
              Munkarend forrása ↗
            </a>
            {!c.changesVerified && (
              <details>
                <summary>Hivatalos éves munkarend megadása</summary>
                <p>Az adott év NJT-rendeletének hivatkozása után a „Naptár frissítése” tölti be az áthelyezéseket.</p>
                <input
                  aria-label="Éves munkarend NJT-hivatkozása"
                  value={source}
                  onChange={e => setSource(e.target.value)}
                  placeholder="https://njt.jog.gov.hu/jogszabaly/…"
                />
                <button
                  className="button"
                  disabled={busy || !/^https:\/\/(njt\.jog\.gov\.hu|njt\.hu)\/jogszabaly\/[0-9A-Za-z.-]+$/.test(source)}
                  onClick={() =>
                    save(
                      { ...data, workCalendarSources: { ...data.workCalendarSources, [year]: source } },
                      year + ' éves munkarend forrása mentve',
                    )
                  }
                >
                  Forrás mentése
                </button>
              </details>
            )}
          </div>
        );
      })}
      {data.shifts.some(s => days.includes(s.date) && !visible.includes(s.date)) && (
        <div className="notice">
          Az elrejtett hétvégén is van beosztás. A megfelelő hétvégi nap engedélyezésével látható.
        </div>
      )}
      <section className="panel sb-board" aria-label="Heti műszakbeosztás gépenként">
        <div className="shift-board-scroll">
          <div
            className="shift-board-grid"
            style={{ gridTemplateColumns: `minmax(150px, 190px) repeat(${visible.length}, minmax(150px, 1fr))` }}
          >
            <div className="sb-corner">Gép / munkakör</div>
            {visible.map(d => {
              const info = calendarDay(d, calendar);
              return (
                <div key={d} className={'sb-day shift-day-' + info.type}>
                  <strong>{dayLabel(d, true)}</strong>
                  <small>{hu(d)}</small>
                  {info.label && <span>{info.label}</span>}
                </div>
              );
            })}
            {areas.map(a => {
              const color = stationColor(a.area),
                people = new Set(
                  data.shifts.filter(s => s.area === a.area && visible.includes(s.date)).map(s => employeeKey(s.name)),
                ).size;
              return (
                <Fragment key={a.area}>
                  <div
                    className="sb-area"
                    style={
                      {
                        '--station-color': color.color,
                        '--station-background': color.background,
                      } as React.CSSProperties
                    }
                  >
                    <i aria-hidden="true" />
                    <strong>{a.label}</strong>
                    <span>{people ? people + ' kolléga a héten' : 'nincs beosztás'}</span>
                    {people > 0 && (
                      <button type="button" className="button" disabled={busy} onClick={() => setTeamMove(a.area)}>
                        <ArrowLeftRight size={15} />
                        Csapat áthelyezése
                      </button>
                    )}
                  </div>
                  {['Délelőtt', 'Délután'].flatMap(shift => {
                    const layout = layouts[shiftRowKey(week, a.area, shift)];
                    if (!layout.count && shift === 'Délután' && morningOnly(a.area)) return [];
                    if (!layout.count)
                      return [
                        <div key={shift + '-empty'} className="sb-pos-empty">
                          <span className={'sb-shift ' + (shift === 'Délelőtt' ? 'de' : 'du')}>
                            {shift === 'Délelőtt' ? 'DE' : 'DU'}
                          </span>
                          <button
                            type="button"
                            className="button"
                            disabled={busy}
                            onClick={() =>
                              save(changeShiftRow(data, week, a.area, -1, false, shift), a.label + ' új hely')
                            }
                          >
                            <Plus size={13} /> Hely
                          </button>
                        </div>,
                      ];
                    return Array.from({ length: layout.count }, (_, row) => (
                      <Fragment key={shift + row}>
                        <div
                          className={'sb-pos ' + (shift === 'Délelőtt' ? 'de' : 'du') + (row === 0 ? ' first' : '')}
                          style={{ '--station-color': color.color } as React.CSSProperties}
                        >
                          <span className={'sb-shift ' + (shift === 'Délelőtt' ? 'de' : 'du')}>
                            {shift === 'Délelőtt' ? 'DE' : 'DU'}
                          </span>
                          <small>{row + 1}. hely</small>
                          <span className="sb-pos-tools">
                            <button
                              className="icon-button"
                              title="Plusz hely e sor után"
                              aria-label={a.label + ' ' + shift + ' új hely'}
                              disabled={busy || layout.count >= 50}
                              onClick={() =>
                                save(
                                  changeShiftRow(data, week, a.area, row, false, shift),
                                  a.label + ' új beosztási hely',
                                )
                              }
                            >
                              <Plus size={12} />
                            </button>
                            <button
                              className="icon-button danger"
                              title="A hely heti beosztásának törlése ebben a műszakban"
                              aria-label={a.label + ' ' + shift + ' ' + (row + 1) + '. hely törlése'}
                              disabled={busy}
                              onClick={() => setDeleteRow({ area: a.area, row, shift })}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        </div>
                        {visible.map(date => {
                          const record = data.shifts.find(
                              s =>
                                s.date === date &&
                                s.shift === shift &&
                                s.area === a.area &&
                                layout.positions.get(s.id) === row,
                            ),
                            key = [date, a.area, shift, row].join(':');
                          return (
                            <div
                              key={date}
                              className={
                                'sb-cell shift-day-' +
                                calendarDay(date, calendar).type +
                                (shift === 'Délután' ? ' du' : '') +
                                (row === 0 ? ' first' : '') +
                                (drop === key ? ' shift-drop-target' : '')
                              }
                              onDragOver={e => {
                                if (drag && !busy) {
                                  e.preventDefault();
                                  setDrop(key);
                                }
                              }}
                              onDragLeave={e => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop('');
                              }}
                              onDrop={e => {
                                e.preventDefault();
                                if (e.dataTransfer.getData('application/x-rotatech-shift') === drag)
                                  dropShift(date, a.area, shift, row);
                              }}
                            >
                              {record ? (
                                <div
                                  className={
                                    'sb-tile ' +
                                    (record.status === 'Szabadság'
                                      ? 'on-leave'
                                      : record.status === 'Beteg'
                                        ? 'on-sick'
                                        : record.status !== 'Beosztva'
                                        ? 'other-status'
                                        : record.moved
                                          ? 'relocated'
                                          : '')
                                  }
                                  style={{ '--station-color': color.color } as React.CSSProperties}
                                  draggable={!busy}
                                  onDragStart={e => {
                                    if ((e.target as HTMLElement).closest('.shift-tile-remove,.sb-tile-status')) {
                                      e.preventDefault();
                                      return;
                                    }
                                    e.dataTransfer.setData('application/x-rotatech-shift', record.id);
                                    e.dataTransfer.effectAllowed = 'move';
                                    setDrag(record.id);
                                  }}
                                  onDragEnd={() => {
                                    setDrag(null);
                                    setDrop('');
                                  }}
                                >
                                  <button
                                    type="button"
                                    className="sb-tile-main"
                                    disabled={busy}
                                    title="Szerkesztés (állapot, óra, áthelyezés)"
                                    onClick={() => open(date, a.area, shift, row, record)}
                                  >
                                    <EmployeeAvatar name={record.name} photos={photos} />
                                    <span>
                                      <strong>{record.name}</strong>
                                      <small>
                                        {record.status === 'Beosztva'
                                          ? Math.max(8, record.hours) + ' óra' + (record.moved ? ' · áthelyezve' : '')
                                          : record.status}
                                        {record.actual !== null ? ' · tény: ' + record.actual + ' ó' : ''}
                                      </small>
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    className="shift-tile-remove"
                                    disabled={busy}
                                    aria-label={record.name + ' beosztás törlése ' + date}
                                    onClick={() => remove(record)}
                                  >
                                    <X size={12} />
                                  </button>
                                  <div className="sb-tile-status">
                                    <label>
                                      <input
                                        type="checkbox"
                                        disabled={busy}
                                        checked={record.status === 'Szabadság'}
                                        onChange={e =>
                                          update(record, { status: e.target.checked ? 'Szabadság' : 'Beosztva' })
                                        }
                                      />
                                      Szabadság
                                    </label>
                                    <label>
                                      <input
                                        type="checkbox"
                                        disabled={busy}
                                        checked={record.status === 'Beteg'}
                                        onChange={e =>
                                          update(record, { status: e.target.checked ? 'Beteg' : 'Beosztva' })
                                        }
                                      />
                                      Betegszabadság
                                    </label>
                                    <label>
                                      <input
                                        type="checkbox"
                                        disabled={busy}
                                        checked={record.moved ?? false}
                                        onChange={e => update(record, { moved: e.target.checked })}
                                      />
                                      Áthelyezve
                                    </label>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  className="sb-add"
                                  disabled={busy}
                                  aria-label={a.label + ' ' + shift + ' ' + (row + 1) + '. hely ' + date + ' beosztás'}
                                  onClick={() => open(date, a.area, shift, row)}
                                >
                                  <Plus size={14} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </Fragment>
                    ));
                  })}
                </Fragment>
              );
            })}
            {(() => {
              // jóváhagyott szabadság / betegnap (Műszakvezetés) + a beosztásban így jelölt napok
              const rows = [
                ...away,
                ...weekShifts
                  .filter(s => s.status === 'Szabadság' || s.status === 'Beteg')
                  .map(s => ({ date: s.date, name: s.name, kind: s.status as 'Szabadság' | 'Beteg' })),
              ].filter(
                (r, i, all) => all.findIndex(o => o.date === r.date && employeeKey(o.name) === employeeKey(r.name)) === i,
              );
              return (
                <>
                  <div className="sb-area sb-away-head">
                    <i aria-hidden="true" />
                    <strong>Szabadságos beosztás</strong>
                    <span>automatikusan · zöld: szabadság, sárga: beteg</span>
                  </div>
                  <div className="sb-pos first">
                    <small>Távol</small>
                  </div>
                  {visible.map(d => (
                    <div key={'away-' + d} className="sb-cell sb-away-cell">
                      {rows
                        .filter(r => r.date === d)
                        .map(r => (
                          <div
                            key={r.name}
                            className={'sb-away ' + (r.kind === 'Beteg' ? 'sick' : 'leave')}
                            title={r.kind === 'Beteg' ? 'Betegszabadság' : 'Szabadság'}
                          >
                            <EmployeeAvatar name={r.name} photos={photos} />
                            <span>{r.name}</span>
                          </div>
                        ))}
                    </div>
                  ))}
                </>
              );
            })()}
          </div>
        </div>
      </section>
      {clearWeekTarget && (
        <ClearShiftWeekDialog
          week={clearWeekTarget}
          count={data.shifts.filter(s => weekDays(clearWeekTarget).includes(s.date)).length}
          busy={busy || clearing}
          error={clearError}
          issued={data.weeks['shifts:' + clearWeekTarget]?.status === 'Kiadott'}
          onCancel={() => {
            if (!clearLock.current) setClearWeekTarget(null);
          }}
          onConfirm={() => void clearCurrentWeek()}
        />
      )}
      {draft && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="shift-edit-title">
            <div className="modal-heading">
              <h2 id="shift-edit-title">Heti beosztás szerkesztése</h2>
              <button className="icon-button" onClick={() => setDraft(null)} aria-label="Bezárás">
                <X />
              </button>
            </div>
            <form onSubmit={store}>
              <p>
                {draft.area} · {(draft.row ?? 0) + 1}. hely
              </p>
              <fieldset className="plan-day-picker">
                <legend>Beosztási napok</legend>
                <div className="plan-day-buttons">
                  {days.map(d => (
                    <button
                      type="button"
                      key={d}
                      className={selected.includes(d) ? 'selected' : ''}
                      aria-pressed={selected.includes(d)}
                      onClick={() =>
                        setSelected(selected.includes(d) ? selected.filter(v => v !== d) : [...selected, d].sort())
                      }
                    >
                      <strong>{['H', 'K', 'SZ', 'CS', 'P', 'SZ', 'V'][days.indexOf(d)]}</strong>
                      <small>{dayLabel(d, true)}</small>
                      <small>{d.slice(5)}</small>
                    </button>
                  ))}
                </div>
                <p>
                  {selected.length} kijelölt nap · A foglalt helyeket nem írjuk felül más kollégával. A kijelölt hétvégi
                  nap automatikusan megjelenik.
                </p>
              </fieldset>
              <div className="choice-field">
                <span>Műszak</span>
                <Choice
                  label="Műszak"
                  size="sm"
                  value={draft.shift}
                  onChange={shift => setDraft({ ...draft, shift })}
                  options={['Délelőtt', 'Délután']}
                />
              </div>
              <label className="field">
                <span>Kolléga · a már beosztottak nem választhatók</span>
                <select required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}>
                  <option value="">Válassz kollégát…</option>
                  {names.map(name => {
                    const taken = conflicts(name),
                      issue = shiftEligibility(data, name, draft.area, draft.shift);
                    return (
                      <option key={name} value={name} disabled={!!taken.length || !!issue}>
                        {name}
                        {data.employeeProfiles?.[employeeKey(name)]?.shiftCount === 2 &&
                        data.employeeProfiles?.[employeeKey(name)]?.shiftGroup
                          ? ' · ' + data.employeeProfiles[employeeKey(name)].shiftGroup + ' műszak'
                          : ''}
                        {issue ? ' — ' + issue : ''}
                        {taken.length
                          ? ' — beosztva: ' + taken.map(d => dayLabel(d) + ' ' + d.slice(5)).join(', ')
                          : ''}
                      </option>
                    );
                  })}
                </select>
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Tervezett óra / nap · minimum 8</span>
                  <input
                    required
                    type="number"
                    min="8"
                    max="24"
                    step="0.5"
                    value={draft.hours}
                    onChange={e => setDraft({ ...draft, hours: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Tényleges óra · csak a kiinduló napra</span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    step="0.5"
                    value={draft.actual ?? ''}
                    onChange={e =>
                      setDraft({ ...draft, actual: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </label>
                <div className="choice-field">
                  <span>Állapot</span>
                  <Choice
                    label="Állapot"
                    size="sm"
                    value={draft.status}
                    onChange={status => setDraft({ ...draft, status })}
                    options={['Beosztva', 'Szabadság', 'Beteg', 'Próbanap']}
                  />
                </div>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={draft.moved ?? false}
                    onChange={e => setDraft({ ...draft, moved: e.target.checked })}
                  />
                  Áthelyezve · sárga jelölés
                </label>
              </div>
              {error && <div className="error">{error}</div>}
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setDraft(null)}>
                  Mégse
                </button>
                <button
                  className="button primary"
                  disabled={
                    busy ||
                    !selected.length ||
                    !draft.name ||
                    conflicts(draft.name).length > 0 ||
                    !!shiftEligibility(data, draft.name, draft.area, draft.shift)
                  }
                >
                  Mentés · {selected.length} nap
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {teamMove && (
        <TeamMoveDialog
          data={data}
          week={week}
          from={teamMove}
          areas={areas}
          dates={visible}
          busy={busy}
          photos={photos}
          onCancel={() => setTeamMove(null)}
          onConfirm={async (names, to, dates, swap) => {
            const r = moveTeamShifts(data, week, names, teamMove, to, dates, swap);
            validateProfileAssignments(r.state, data.shifts);
            const label = (area: string) => areas.find(x => x.area === area)?.label ?? area;
            if (
              await save(
                r.state,
                `Csapat áthelyezve: ${names.join(' + ')} · ${label(teamMove)} → ${label(to)} · ${dates.length} nap` +
                  (r.swapped ? ` · csere: ${r.swapped} beosztás a másik gépről ide került` : ''),
              )
            )
              setTeamMove(null);
          }}
        />
      )}
      {deleteRow && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true">
            <h2>Beosztási hely törlése</h2>
            <p>
              {deleteRow.area} · {deleteRow.shift} · {deleteRow.row + 1}. hely. A hely teljes heti beosztása törlődik,
              csak ebben a műszakban, az elrejtett hétvégén is. A másik műszak helyei és beosztása megmaradnak.
            </p>
            <div className="modal-actions">
              <button className="button" onClick={() => setDeleteRow(null)}>
                Mégse
              </button>
              <button
                className="button danger"
                disabled={busy}
                onClick={async () => {
                  if (
                    await save(
                      changeShiftRow(data, week, deleteRow.area, deleteRow.row, true, deleteRow.shift),
                      'Heti beosztási hely törölve',
                    )
                  )
                    setDeleteRow(null);
                }}
              >
                Hely törlése
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
function ClearShiftWeekDialog({
  week,
  count,
  busy,
  error,
  issued,
  onCancel,
  onConfirm,
}: {
  week: string;
  count: number;
  busy: boolean;
  error: string;
  issued: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => previous?.focus?.();
  }, []);
  return (
    <div className="modal-backdrop">
      <section
        ref={dialog}
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-shift-week-title"
        onKeyDown={e => {
          if (e.key === 'Escape' && !busy) onCancel();
          if (e.key === 'Tab') {
            const controls = dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
            if (!controls?.length) {
              e.preventDefault();
              return;
            }
            const first = controls[0],
              last = controls[controls.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <h2 id="clear-shift-week-title">Teljes heti műszakbeosztás törlése</h2>
        <p>
          <strong>
            {hu(week)} – {hu(weekDays(week)[6])}
          </strong>
        </p>
        <p>
          {count} napi beosztás törlődik: minden munkakör, délelőtt és délután, a rejtett szombati és vasárnapi
          tételekkel együtt. A hét egyedi helyszámai és hétvégi beállításai alaphelyzetbe állnak.
        </p>
        <p>Más hetek, a kollégák törzsadatai és az öntésterv megmaradnak.</p>
        {issued && (
          <p className="notice">
            A korábban kiadott PDF és TV-változat megmarad. Az új beosztást elkészítés után külön kell kiadni.
          </p>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button ref={cancel} type="button" className="button" disabled={busy} onClick={onCancel}>
            Mégse
          </button>
          <button type="button" className="button danger" disabled={busy} onClick={onConfirm}>
            {busy ? 'Törlés mentése…' : 'Igen, törlöm a hét összes beosztását'}
          </button>
        </div>
      </section>
    </div>
  );
}

/** Komplett csapat áthelyezése másik gépre: kollégák (párosok egy kattintással), célgép, napok, csere. */
function TeamMoveDialog({
  data,
  week,
  from,
  areas,
  dates,
  busy,
  photos,
  onCancel,
  onConfirm,
}: {
  data: State;
  week: string;
  from: string;
  areas: { area: string; label: string }[];
  dates: string[];
  busy: boolean;
  photos: EmployeePhotos;
  onCancel: () => void;
  onConfirm: (names: string[], to: string, dates: string[], swap: boolean) => Promise<void>;
}) {
  const here = data.shifts.filter(s => s.area === from && dates.includes(s.date));
  const people = [...new Map(here.map(s => [employeeKey(s.name), s])).values()].sort(
    (a, b) => a.shift.localeCompare(b.shift) || (a.row ?? 0) - (b.row ?? 0) || a.name.localeCompare(b.name, 'hu'),
  );
  const teams = (data.productionTeams ?? []).filter(
    t =>
      t.from <= dates.at(-1)! &&
      (!t.to || t.to >= dates[0]) &&
      t.members.some(m => people.some(p => employeeKey(p.name) === employeeKey(m))),
  );
  const [names, setNames] = useState<string[]>([]),
    [to, setTo] = useState(
      areas.find(a => a.area !== from && ['Ferry', 'Orex', 'RisingSun'].includes(a.area))?.area ?? '',
    ),
    [days, setDays] = useState<string[]>(dates),
    [swap, setSwap] = useState(true),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false);
  const toggle = (list: string[]) => {
    const all = list.every(n => names.includes(n));
    setNames(all ? names.filter(n => !list.includes(n)) : [...new Set([...names, ...list])]);
  };
  const affected = here.filter(
    s => days.includes(s.date) && names.some(n => employeeKey(n) === employeeKey(s.name)),
  ).length;
  const label = (area: string) => areas.find(a => a.area === area)?.label ?? area;
  return (
    <div className="modal-backdrop">
      <section className="modal team-move" role="dialog" aria-modal="true" aria-labelledby="team-move-title">
        <div className="modal-heading">
          <h2 id="team-move-title">Csapat áthelyezése · {label(from)}</h2>
          <button className="icon-button" onClick={onCancel} aria-label="Bezárás">
            <X />
          </button>
        </div>
        {teams.length > 0 && (
          <fieldset className="team-move-group">
            <legend>Csapatok (egy kattintással mindkét tag)</legend>
            <div className="team-move-chips">
              {teams.map(t => {
                const members = t.members.filter(m => people.some(p => employeeKey(p.name) === employeeKey(m)));
                const on = members.every(m => names.includes(m));
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={'team-chip' + (on ? ' selected' : '')}
                    aria-pressed={on}
                    onClick={() => toggle(members)}
                  >
                    {members.map(m => (
                      <EmployeeAvatar key={m} name={m} photos={photos} />
                    ))}
                    <span>{members.join(' + ')}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <fieldset className="team-move-group">
          <legend>Kollégák ezen a gépen a héten</legend>
          <div className="team-move-chips">
            {people.map(p => {
              const on = names.includes(p.name);
              return (
                <button
                  key={p.name}
                  type="button"
                  className={'team-chip' + (on ? ' selected' : '')}
                  aria-pressed={on}
                  onClick={() => toggle([p.name])}
                >
                  <EmployeeAvatar name={p.name} photos={photos} />
                  <span>
                    {p.name}
                    <small>{p.shift}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="field">
          <span>Hová kerüljön</span>
          <select value={to} onChange={e => setTo(e.target.value)}>
            {areas
              .filter(a => a.area !== from)
              .map(a => (
                <option key={a.area} value={a.area}>
                  {a.label}
                </option>
              ))}
          </select>
        </label>
        <fieldset className="plan-day-picker">
          <legend>Napok</legend>
          <div className="plan-day-buttons">
            {dates.map(d => (
              <button
                type="button"
                key={d}
                className={days.includes(d) ? 'selected' : ''}
                aria-pressed={days.includes(d)}
                onClick={() => setDays(days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort())}
              >
                <strong>{dayLabel(d, true)}</strong>
                <small>{d.slice(5)}</small>
              </button>
            ))}
          </div>
          <button type="button" className="button" onClick={() => setDays(days.length === dates.length ? [] : dates)}>
            {days.length === dates.length ? 'Egyik nap sem' : 'Egész hét'}
          </button>
        </fieldset>
        <label className="check-field">
          <input type="checkbox" checked={swap} onChange={e => setSwap(e.target.checked)} />
          Csere: aki a(z) {label(to)} gépen ugyanabban a műszakban dolgozik, ide kerül át
        </label>
        <p className="footnote">
          A kollégák a saját műszakjukban (délelőtt / délután) maradnak. Komplett csapat áthelyezése nem kap sárga
          „áthelyezve” jelölést, csak ha egyetlen kollégát helyezel át. {affected} napi beosztás mozdul.
        </p>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onCancel}>
            Mégse
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy || working || !names.length || !days.length || !to || !affected}
            onClick={async () => {
              setWorking(true);
              setError('');
              try {
                await onConfirm(names, to, days, swap);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setWorking(false);
              }
            }}
          >
            Áthelyezés · {label(to)}
          </button>
        </div>
      </section>
    </div>
  );
}
