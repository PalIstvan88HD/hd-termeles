'use client';
// PDA Műszakvezetés: műszakátadás-ellenőrzés, jelenlét (beosztásból), öntésterv-visszajelzés + munkalapkérés,
// szabadságkérelem. Alapból mindig a mai nap és az aktuális műszak; dátum és műszak választható.
// Ha a gépen PIN van beállítva, előbb azt kell megadni (ezen a készüléken a PIN megváltoztatásáig érvényes).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { budapestToday, dateAdd, arms } from '../lib/model';
import {
  approvalLabels,
  approvalOf,
  type LeaveApproval,
  attendanceLabels,
  changeLabels,
  currentShift,
  handoverItems,
  isPersonName,
  isWorkday,
  leadAreas,
  leadDates,
  leadShifts,
  type Attendance,
  type AttendanceStatus,
  type ChangeType,
  type Handover,
  type LeadArea,
  type LeadInput,
  type LeadRecord,
  type LeadShift,
  type Leave,
  type PlanChange,
  type Worksheet,
} from '../lib/lead';
import type { Meta } from './field-ui';
import SuggestInput from './suggest-input';
import { MONTHS } from '../lib/format';

export type LeadView = 'l-handover' | 'l-roster' | 'l-plan' | 'l-leave' | 'l-absence';
export const leadViews: { key: LeadView; label: string; hint: string; icon: string; tone: string }[] = [
  { key: 'l-handover', label: 'Műszakbeosztás és átadás', hint: 'Jelenlét (csak eltérés), áthelyezés, átadás területenként', icon: '⇄', tone: 'blue' },
  { key: 'l-plan', label: 'Öntésterv', hint: 'Kar kiesett, szerszámcsere, munkalapkérés', icon: '▦', tone: 'red' },
  { key: 'l-leave', label: 'Szabadságkérelem', hint: 'Rögzítés és hátralévő napok', icon: '☀', tone: 'yellow' },
  { key: 'l-absence', label: 'Szabadságok', hint: 'A gépen rögzített szabadság: keret, felhasznált, havi / éves', icon: '☼', tone: 'green' },
];

type Roster = { name: string; shift: string; area: string; tab: LeadArea; status: string; hours: number };
type PlanRow = { id: string; arm: string; side: string; product: string; mold: string; qty: number | null; change: boolean; note: string; row: number };
type Balance = { name: string; allowance: number | null; used: number; planned: number; pending: number; left: number | null };
type Day = {
  roster: Roster[];
  rosterNext?: Roster[];
  nextDate?: string;
  /** a betöltött nap: az űrlapok csak a saját napjuk adataival indulnak (dátumváltáskor ne a régivel) */
  loadedFor?: string;
  plans: PlanRow[];
  issued: boolean;
  afterwork: { id: string; name: string; qty: number; assignee: string; status: string; note: string }[];
  records: LeadRecord[];
  leave: Balance[];
  leaves: LeadRecord<Leave>[];
};

const todayStr = budapestToday;
const addDays = dateAdd;
const addDay = (d: string) => addDays(d, 1);
const huDate = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short' });
// a választott nap/műszak/terület a csempék között megmarad, de újratöltéskor mindig a mai nap
const pick = { date: '', shift: '' as LeadShift | '', area: 'Ferry' as LeadArea };

async function post<T>(body: object): Promise<T> {
  const r = await fetch('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; locked?: boolean };
  if (!r.ok) throw Object.assign(Error(j.error ?? 'A mentés nem sikerült.'), { locked: !!j.locked });
  return j as T;
}

export default function LeadPda({ view: raw, meta }: { view: LeadView; meta: Meta }) {
  // a régi „Műszakbeosztás” menü az egyesített Műszakbeosztás és átadás része
  const view: LeadView = raw === 'l-roster' ? 'l-handover' : raw;
  const [date, setDateRaw] = useState(() => pick.date || todayStr()),
    [shift, setShiftRaw] = useState<LeadShift>(() => pick.shift || currentShift()),
    [area, setAreaRaw] = useState<LeadArea>(pick.area),
    [data, setData] = useState<Day | null>(null),
    [locked, setLocked] = useState(false),
    [error, setError] = useState(''),
    [flash, setFlash] = useState('');
  const setDate = (d: string) => setDateRaw((pick.date = d || todayStr()));
  const setShift = (s: LeadShift) => setShiftRaw((pick.shift = s));
  const setArea = (a: LeadArea) => setAreaRaw((pick.area = a));
  const load = useCallback(async () => {
    setError('');
    try {
      const r = await fetch('/api/lead?date=' + date, { cache: 'no-store' });
      const j = (await r.json().catch(() => ({}))) as { error?: string; locked?: boolean };
      if (r.status === 403 && j.locked) return setLocked(true);
      if (!r.ok) throw Error(j.error ?? 'Nem tölthető be.');
      setLocked(false);
      setData({ ...(j as Day), loadedFor: date });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [date]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async (record: LeadInput) => {
    try {
      const r = await post<{ record: LeadRecord; synced: number }>({ op: 'save', record });
      await load();
      return r;
    } catch (e) {
      if ((e as { locked?: boolean }).locked) setLocked(true);
      throw e;
    }
  };
  const remove = async (id: string) => {
    await post({ op: 'delete', id });
    await load();
  };

  if (locked) return <PinGate onOk={() => void load()} />;
  const isToday = date === todayStr();
  return (
    <div className="fx-form">
      {view !== 'l-leave' && view !== 'l-absence' && (
      <div className="fx-card ld-when">
        <div className="fx-row">
          <button type="button" className="fx-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Előző nap">
            ◀
          </button>
          <input className="fx-input" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Nap" />
          <button type="button" className="fx-btn" onClick={() => setDate(addDays(date, 1))} aria-label="Következő nap">
            ▶
          </button>
        </div>
        {(
          <div className="fx-segment">
            {leadShifts.map(s => (
              <button key={s} type="button" className={s === shift ? 'on' : ''} onClick={() => setShift(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {!isToday && (
          <p className="fx-warn">
            Nem a mai nap: {huDate(date)} ·{' '}
            <button type="button" className="fx-link" onClick={() => setDate(todayStr())}>
              vissza a mai napra
            </button>
          </p>
        )}
      </div>
      )}
      {view !== 'l-leave' && view !== 'l-absence' && <AreaTabs area={area} onChange={setArea} counts={view === 'l-handover' && data ? rosterCounts(data, shift) : undefined} />}
      {error && <p className="fx-error">{error}</p>}
      {flash && view === 'l-handover' && <p className="fx-ok">{flash}</p>}
      {!data && !error && view !== 'l-absence' && <p className="fx-muted">Betöltés…</p>}
      {view === 'l-absence' && <AbsenceOverview />}
      {data && view === 'l-handover' && (
        <RosterList
          key={'r' + date + shift + area}
          shift={shift}
          people={data.roster.filter(p => p.shift === shift && p.tab === area)}
          records={data.records.filter(r => r.kind === 'attendance' && r.shift === shift && r.area === area) as LeadRecord<Attendance>[]}
          employees={meta.employees.map(e => e.name)}
          onSave={(name, a) => save({ kind: 'attendance', date, shift, area, ref: name, data: a })}
          onMove={async (name, to, toShift) => {
            await post({ op: 'move', date, name, shift: toShift, area: to });
            await load();
          }}
        />
      )}
      {data && view === 'l-handover' && data.loadedFor === date && (
        <HandoverForm
          key={date + shift + area}
          area={area}
          shift={shift}
          day={data}
          meta={meta}
          date={date}
          rec={data.records.find(r => r.kind === 'handover' && r.shift === shift && r.area === area) as LeadRecord<Handover> | undefined}
          onSave={async d => {
            await save({ kind: 'handover', date, shift, area, data: d });
            const next = shift === 'Délelőtt' ? { date, shift: 'Délután' as LeadShift } : { date: data.nextDate || addDay(date), shift: 'Délelőtt' as LeadShift };
            setFlash(`${area} · ${huDate(date)} ${shift.toLowerCase()} rögzítve. Következik: ${huDate(next.date)} ${next.shift.toLowerCase()}.`);
            setShift(next.shift);
            setDate(next.date);
          }}
        />
      )}
      {data && view === 'l-plan' && (
        <PlanView
          area={area}
          day={data}
          shift={shift}
          meta={meta}
          onSave={r => save({ ...r, date, shift, area } as LeadInput)}
          onRemove={remove}
        />
      )}
      {data && view === 'l-leave' && (
        <LeaveView day={data} date={date} onDate={setDate} onSave={(name, to, note) => save({ kind: 'leave', date, shift: '', area: '', ref: name, data: { to, note } })} onRemove={remove} />
      )}
      <button
        type="button"
        className="fx-link"
        onClick={() => void post({ op: 'lock' }).then(() => setLocked(true))}
      >
        Műszakvezetés zárolása ezen a készüléken
      </button>
    </div>
  );
}

type Absences = {
  leaves: { ref: string; date: string; data: Leave }[];
  sick: { ref: string; date: string }[];
  shiftDays: { ref: string; date: string; status: string }[];
  allowances: Record<string, number>;
  sickAllowances: Record<string, number>;
};

/**
 * A gépi Szabadság és betegállomány naptárban rögzített napok kollégánként: keret, felhasznált, maradt, betegnapok.
 * Éves nézet vagy egy hónap; egy kollégára szűrve a napok listája is.
 */
function AbsenceOverview() {
  const [year, setYear] = useState(() => todayStr().slice(0, 4)),
    [month, setMonth] = useState(''), // '' = éves nézet, különben '01'..'12'
    [person, setPerson] = useState(''),
    [abs, setAbs] = useState<Absences | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setAbs(null);
    fetch(`/api/lead?view=absences&month=${year}-01`, { cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as Absences & { error?: string };
        if (!r.ok) throw Error(j.error);
        if (live) (setAbs(j), setError(''));
      })
      .catch(e => live && setError((e as Error).message || 'Nem tölthető be.'));
    return () => {
      live = false;
    };
  }, [year]);
  const rows = useMemo(() => {
    if (!abs) return [];
    const from = month ? `${year}-${month}-01` : `${year}-01-01`,
      to = month ? `${year}-${month}-31` : `${year}-12-31`;
    const leave = new Map<string, Set<string>>(),
      sick = new Map<string, Set<string>>();
    const add = (m: Map<string, Set<string>>, k: string, d: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(d);
    for (const l of abs.leaves) if (approvalOf(l.data) === 'approved') for (const d of leadDates(l.date, l.data.to)) add(leave, l.ref, d);
    for (const s of abs.sick) add(sick, s.ref, s.date);
    for (const s of abs.shiftDays) add(s.status === 'Beteg' ? sick : leave, s.ref, s.date);
    return Object.keys(abs.allowances)
      .filter(isPersonName)
      .sort((a, b) => a.localeCompare(b, 'hu'))
      .map(name => {
        const all = [...(leave.get(name) ?? [])].filter(d => d.startsWith(year) && isWorkday(d)).sort();
        const sk = [...(sick.get(name) ?? [])].filter(d => d.startsWith(year)).sort();
        const allowance = abs.allowances[name];
        return {
          name,
          allowance,
          used: all.filter(d => d <= to).length, // év elejétől az időszak végéig
          period: all.filter(d => d >= from && d <= to),
          left: allowance - all.length, // az egész évre rögzítettek után
          sickAllowance: abs.sickAllowances[name] ?? 0,
          sickPeriod: sk.filter(d => d >= from && d <= to),
        };
      });
  }, [abs, year, month]);
  const shown = person ? rows.filter(r => r.name === person) : rows;
  const label = month ? MONTHS[Number(month) - 1] : 'egész év';
  return (
    <>
      <div className="fx-card ld-when">
        <div className="fx-row">
          <button type="button" className="fx-btn" onClick={() => setYear(String(Number(year) - 1))} aria-label="Előző év">
            ‹
          </button>
          <strong>{year}</strong>
          <button type="button" className="fx-btn" onClick={() => setYear(String(Number(year) + 1))} aria-label="Következő év">
            ›
          </button>
          <select className="fx-input" value={month} onChange={e => setMonth(e.target.value)} aria-label="Hónap">
            <option value="">Éves nézet</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1).padStart(2, '0')}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <select className="fx-input" value={person} onChange={e => setPerson(e.target.value)} aria-label="Kolléga">
          <option value="">Minden kolléga</option>
          {rows.map(r => (
            <option key={r.name} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="fx-error">{error}</p>}
      {!abs && !error && <p className="fx-muted">Betöltés…</p>}
      {abs &&
        shown.map(r => (
          <div key={r.name} className="fx-card ld-abs">
            <strong>{r.name}</strong>
            <div className="ld-abs-nums">
              <span>
                Keret <b>{r.allowance}</b>
              </span>
              <span>
                Felhasznált <b>{r.used}</b>
                {month && <small> (hónapban {r.period.length})</small>}
              </span>
              <span className={r.left < 0 ? 'neg' : ''}>
                Maradt <b>{r.left}</b>
              </span>
              <span>
                Beteg <b>{r.sickPeriod.length}</b> / {r.sickAllowance}
              </span>
            </div>
            {person && (
              <p className="fx-muted">
                Szabadság ({label}): {r.period.length ? r.period.map(huDate).join(' · ') : 'nincs'}
                <br />
                Betegállomány ({label}): {r.sickPeriod.length ? r.sickPeriod.map(huDate).join(' · ') : 'nincs'}
              </p>
            )}
          </div>
        ))}
      <p className="fx-muted">
        Felhasznált: év elejétől {month ? 'a hónap végéig' : 'az év végéig'} rögzített szabadnapok. Maradt: a keretből az egész
        évre rögzítettek után. Rögzíteni a gépen, a Szabadság és betegállomány naptárban lehet.
      </p>
    </>
  );
}

function rosterCounts(d: Day, shift: string) {
  const out: Partial<Record<LeadArea, number>> = {};
  for (const p of d.roster) if (p.shift === shift) out[p.tab] = (out[p.tab] ?? 0) + 1;
  return out;
}

function AreaTabs({ area, onChange, counts }: { area: LeadArea; onChange: (a: LeadArea) => void; counts?: Partial<Record<LeadArea, number>> }) {
  return (
    <div className="ld-tabs" role="tablist">
      {leadAreas.map(a => (
        <button
          key={a.key}
          type="button"
          role="tab"
          aria-selected={a.key === area}
          className={'ld-tab ld-' + a.tone + (a.key === area ? ' on' : '')}
          onClick={() => onChange(a.key)}
        >
          {a.label}
          {counts && <small>{counts[a.key] ?? 0} fő</small>}
        </button>
      ))}
    </div>
  );
}

function PinGate({ onOk }: { onOk: () => void }) {
  const [pin, setPin] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <form
      className="fx-card"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await post({ op: 'unlock', pin });
          onOk();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
          setPin('');
        }
      }}
    >
      <label className="fx-label" htmlFor="ld-pin">
        Műszakvezetői PIN-kód
      </label>
      <input
        id="ld-pin"
        className="fx-input"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        value={pin}
        onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
        autoFocus
      />
      {error && <p className="fx-error">{error}</p>}
      <button className="fx-btn fx-primary" disabled={busy || pin.length < 4}>
        Belépés
      </button>
      <p className="fx-muted">A PIN-t a gépen, a Műszakvezetés menüben lehet beállítani. Ezen a készüléken a PIN megváltoztatásáig érvényes.</p>
    </form>
  );
}

function Saved({ rec }: { rec?: LeadRecord }) {
  return rec ? (
    <p className="fx-muted">
      Mentve: {rec.by} · {new Date(rec.updatedAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}
    </p>
  ) : null;
}
function useSaver<T>(onSave: (d: T) => Promise<unknown>) {
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const run = async (d: T, ok = 'Mentve.') => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await onSave(d);
      setMsg(ok);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, error, run };
}

// ---------------- Műszakátadás ----------------
const uniq = (a: string[]) => [...new Set(a)];
function HandoverForm({
  area,
  shift,
  day,
  meta,
  rec,
  date,
  onSave,
}: {
  area: LeadArea;
  shift: LeadShift;
  day: Day;
  meta: Meta;
  rec?: LeadRecord<Handover>;
  date: string;
  onSave: (d: Handover) => Promise<unknown>;
}) {
  // átadó: a választott műszak a területen (az átvevőt a következő műszak saját átadásánál jelöli a műszakvezető)
  const shiftRoster = day.roster.filter(p => p.shift === shift && p.status !== 'Szabadság' && p.status !== 'Beteg');
  const giverRoster = uniq(shiftRoster.filter(p => p.tab === area).map(p => p.name));
  const [h, setH] = useState<Handover>(() =>
    rec?.data ? { ...rec.data, giver: rec.data.giver ?? [] } : { checks: {}, note: '', done: false, giver: giverRoster },
  );
  const s = useSaver(onSave);
  const items = handoverItems[area];
  const marked = items.filter(i => h.checks[i]).length,
    bad = items.filter(i => h.checks[i] === 'bad').length;
  const mark = (i: string, v: 'ok' | 'bad') =>
    setH(p => {
      const checks = { ...p.checks };
      if (checks[i] === v) delete checks[i];
      else checks[i] = v;
      return { ...p, checks };
    });
  return (
    <>
      <div className="fx-card">
        {!rec && giverRoster.length > 0 && <p className="fx-muted">A kollégák a műszakbeosztásból betöltve; módosítható.</p>}
        <PeoplePicker title={`Átadó: ${shift.toLowerCase()}i műszak`} area={area} meta={meta} shiftRoster={shiftRoster} value={h.giver ?? []} onChange={giver => setH(p => ({ ...p, giver }))} />
      </div>
      <div className="fx-card">
        <p className="fx-muted">
          {marked}/{items.length} ellenőrizve{bad ? ` · ${bad} hiányosság` : ''}
        </p>
        <div className="ld-checks">
          {items.map(i => (
            <div key={i} className={'ld-check' + (h.checks[i] ? ' ' + h.checks[i] : '')}>
              <span>{i}</span>
              <button type="button" className={'ld-mark ok' + (h.checks[i] === 'ok' ? ' on' : '')} aria-label={i + ': rendben'} onClick={() => mark(i, 'ok')}>
                ✓
              </button>
              <button type="button" className={'ld-mark bad' + (h.checks[i] === 'bad' ? ' on' : '')} aria-label={i + ': hiányos'} onClick={() => mark(i, 'bad')}>
                ✗
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="fx-btn" onClick={() => setH(p => ({ ...p, checks: Object.fromEntries(items.map(i => [i, p.checks[i] ?? 'ok'])) }))}>
          Minden más rendben
        </button>
        <label className="fx-label" htmlFor="ld-hnote">
          Megjegyzés (mi hiányzik, kinek szóltál)
        </label>
        <textarea id="ld-hnote" className="fx-input" rows={3} maxLength={1000} value={h.note} onChange={e => setH(p => ({ ...p, note: e.target.value }))} />
        {s.error && <p className="fx-error">{s.error}</p>}
        {s.msg && <p className="fx-ok">{s.msg}</p>}
        <button type="button" className="fx-btn fx-primary" disabled={s.busy} onClick={() => void s.run({ ...h, done: true })}>
          {rec ? 'Módosítás mentése' : 'Rögzítés és lezárás'}
        </button>
        <Saved rec={rec} />
      </div>
      <HandoverHistory area={area} until={date} stamp={rec?.updatedAt ?? ''} />
    </>
  );
}
/**
 * Kolléga-kijelölés egyesével, csak névvel. Elöl a választott műszak beosztottjai gépenként (a saját terület az első),
 * a többi kolléga lenyitható részben, alapból rejtve.
 */
function PeoplePicker({
  title,
  area,
  meta,
  shiftRoster,
  value,
  onChange,
}: {
  title: string;
  area: LeadArea;
  meta: Meta;
  /** a választott nap és műszak beosztása (szabadság és betegség nélkül), minden gép */
  shiftRoster: Roster[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [all, setAll] = useState(false);
  const on = new Set(value);
  const toggle = (n: string) => onChange(on.has(n) ? value.filter(x => x !== n) : [...value, n]);
  const tile = (n: string) => (
    <button key={n} type="button" className={'ld-pick' + (on.has(n) ? ' on' : '')} aria-pressed={on.has(n)} onClick={() => toggle(n)}>
      <strong>{n}</strong>
    </button>
  );
  // elöl csak az erre a gépre / területre beosztottak; minden más kolléga az összecsukott részben
  const groups = leadAreas
    .filter(a => a.key === area)
    .map(a => ({ label: a.label, names: uniq(shiftRoster.filter(p => p.tab === a.key).map(p => p.name)) }))
    .filter(g => g.names.length);
  const rostered = new Set(groups.flatMap(g => g.names));
  const picked = value.filter(n => !rostered.has(n));
  const others = uniq([...shiftRoster.map(p => p.name), ...meta.employees.map(e => e.name)]).filter(
    n => !rostered.has(n) && !on.has(n),
  );
  return (
    <div className="ld-people">
      <p className="fx-label">
        {title} · {value.length} fő
      </p>
      {groups.map(g => (
        <div key={g.label} className="ld-people">
          <small className="fx-muted">{g.label} · beosztva</small>
          <div className="ld-picks">{g.names.map(tile)}</div>
        </div>
      ))}
      {!groups.length && <p className="fx-muted">Erre a műszakra nincs beosztás.</p>}
      {picked.length > 0 && (
        <div className="ld-people">
          <small className="fx-muted">Kijelölve, nincs beosztva</small>
          <div className="ld-picks">{picked.map(tile)}</div>
        </div>
      )}
      {others.length > 0 && (
        <button type="button" className="fx-link" aria-expanded={all} onClick={() => setAll(v => !v)}>
          {all ? '▴ Többi kolléga elrejtése' : `▾ Többi kolléga (${others.length})`}
        </button>
      )}
      {all && <div className="ld-picks">{others.map(tile)}</div>}
    </div>
  );
}
/** A terület korábbi, elmentett átadásai: mindig látszanak, visszamenőleg is (60 nap). */
function HandoverHistory({ area, until, stamp }: { area: LeadArea; until: string; stamp: string }) {
  const [recs, setRecs] = useState<LeadRecord<Handover>[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/lead?view=handovers&area=${encodeURIComponent(area)}&until=${until}`, { cache: 'no-store' })
      .then(r => (r.ok ? (r.json() as Promise<{ records: LeadRecord<Handover>[] }>) : null))
      .then(j => live && j && setRecs(j.records))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [area, until, stamp]);
  if (!recs) return null;
  return (
    <div className="fx-card">
      <p className="fx-label">Elmentett átadások · {area} (utolsó 60 nap)</p>
      {recs.length === 0 && <p className="fx-muted">Még nincs mentett átadás.</p>}
      {recs.map(r => {
        const bad = Object.entries(r.data.checks).filter(([, v]) => v === 'bad').map(([k]) => k);
        return (
          <details key={r.id} className={'ld-hist' + (bad.length ? ' bad' : '')}>
            <summary>
              <strong>
                {huDate(r.date)} · {r.shift}
              </strong>
              <span>{r.data.done ? 'lezárva' : 'nyitott'}{bad.length ? ` · ${bad.length} hiányosság` : ''}</span>
            </summary>
            <p>Átadó: {r.data.giver?.length ? r.data.giver.join(', ') : '—'}</p>
            {!!r.data.taker?.length && <p>Átvevő: {r.data.taker.join(', ')}</p>}
            {bad.length > 0 && <p>Hiányos: {bad.join('; ')}</p>}
            {r.data.note && <p>Megjegyzés: {r.data.note}</p>}
            <p className="fx-muted">
              Mentette: {r.by} · {new Date(r.updatedAt).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          </details>
        );
      })}
    </div>
  );
}

// ---------------- Jelenlét ----------------
const emptyAtt: Attendance = { status: null, lateMin: 0, starter: false, ppe: null, note: '' };
function RosterList({
  shift,
  people,
  records,
  employees,
  onSave,
  onMove,
}: {
  shift: LeadShift;
  people: Roster[];
  records: LeadRecord<Attendance>[];
  employees: string[];
  onSave: (name: string, a: Attendance) => Promise<unknown>;
  onMove: (name: string, area: string, shift: LeadShift) => Promise<void>;
}) {
  const [extra, setExtra] = useState<string[]>([]);
  // a beosztásban nem szereplő, de már rögzített (vagy most felvett) kollégák is látszanak
  const names = [...new Set([...people.map(p => p.name), ...records.map(r => r.ref), ...extra])];
  return (
    <div className="fx-list">
      <p className="fx-label">Jelenlét · {shift.toLowerCase()} · alapból mindenki időben érkezett, csak az eltérést kell rögzíteni</p>
      {!names.length && <p className="fx-empty">Erre a műszakra és területre nincs beosztott kolléga.</p>}
      {names.map(n => (
        <PersonCard
          key={n}
          name={n}
          shift={shift}
          roster={people.find(p => p.name === n)}
          rec={records.find(r => r.ref === n)}
          onSave={a => onSave(n, a)}
          onMove={(to, toShift) => onMove(n, to, toShift)}
        />
      ))}
      {/* natív lista: a datalist telefonon nem nyílt le, asztalon a kártya mellé lógott */}
      <select
        className="fx-input"
        aria-label="Kolléga hozzáadása (beugró)"
        value=""
        onChange={e => e.target.value && setExtra(x => [...x, e.target.value])}
      >
        <option value="">+ Kolléga hozzáadása (beugró)</option>
        {employees
          .filter(e => !names.includes(e))
          .map(e => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
      </select>
    </div>
  );
}
const moveAreas = ['Ferry', 'Orex', 'RisingSun', 'Utómunka', 'Raktár', 'Karbantartás', 'Műszakvezető'];
function PersonCard({
  name,
  shift,
  roster,
  rec,
  onSave,
  onMove,
}: {
  name: string;
  shift: LeadShift;
  roster?: Roster;
  rec?: LeadRecord<Attendance>;
  onSave: (a: Attendance) => Promise<unknown>;
  onMove: (area: string, shift: LeadShift) => Promise<void>;
}) {
  const [a, setA] = useState<Attendance>(rec?.data ?? emptyAtt),
    [dirty, setDirty] = useState(false),
    [open, setOpen] = useState(false),
    [to, setTo] = useState<{ area: string; shift: LeadShift }>({ area: '', shift }),
    [moving, setMoving] = useState(false),
    [moveError, setMoveError] = useState('');
  const s = useSaver(onSave);
  const set = (p: Partial<Attendance>) => {
    setA(x => ({ ...x, ...p }));
    setDirty(true);
  };
  const st = (k: AttendanceStatus) => set({ status: a.status === k ? null : k });
  const leave = roster && roster.status !== 'Beosztva' && roster.status !== 'Próbanap';
  // alapból „Időben”: csak eltérésnél kell lenyitni (a lezárt átadás az eltérés nélkülieket „Időben”-ként rögzíti)
  if (!open && !dirty)
    return (
      <div className={'fx-card ld-person ld-person-row' + (a.status && a.status !== 'ontime' ? ' st-' + a.status : '')}>
        <div className="ld-person-head">
          <strong>{name}</strong>
          <small>
            {shift}
            {leave ? ' · ' + roster!.status : ''} · {a.status ? attendanceLabels[a.status] : 'Időben'}
            {a.note ? ' · ' + a.note : ''}
          </small>
        </div>
        <button type="button" className="fx-btn" onClick={() => setOpen(true)}>
          Eltérés ▾
        </button>
      </div>
    );
  return (
    <div className={'fx-card ld-person' + (a.status ? ' st-' + a.status : '')}>
      <div className="ld-person-head">
        <strong>{name}</strong>
        <small>{shift}</small>
        <button type="button" className="fx-link" onClick={() => setOpen(false)}>
          ▴ bezár
        </button>
      </div>
      {leave && <p className="fx-muted">A beosztás szerint: {roster!.status}</p>}
      <div className="fx-chips">
        {(Object.keys(attendanceLabels) as AttendanceStatus[]).map(k => (
          <button key={k} type="button" className={'fx-chip' + (a.status === k ? ' on' : '')} aria-pressed={a.status === k} onClick={() => st(k)}>
            {attendanceLabels[k]}
          </button>
        ))}
      </div>
      {a.status === 'late' && (
        <label className="ld-inline">
          Késés (perc)
          <input className="fx-input" type="number" inputMode="numeric" min={0} max={720} value={a.lateMin || ''} onChange={e => set({ lateMin: Math.max(0, Math.min(720, Math.round(Number(e.target.value) || 0))) })} />
        </label>
      )}
      <div className="fx-chips">
        <button type="button" className={'fx-chip' + (a.starter ? ' on' : '')} aria-pressed={a.starter} onClick={() => set({ starter: !a.starter })}>
          Gépindító
        </button>
        <button type="button" className={'fx-chip' + (a.ppe === 'ok' ? ' on' : '')} aria-pressed={a.ppe === 'ok'} onClick={() => set({ ppe: a.ppe === 'ok' ? null : 'ok' })}>
          Védőeszköz rendben
        </button>
        <button type="button" className={'fx-chip ld-chip-bad' + (a.ppe === 'bad' ? ' on' : '')} aria-pressed={a.ppe === 'bad'} onClick={() => set({ ppe: a.ppe === 'bad' ? null : 'bad' })}>
          Védőeszköz hiányzott
        </button>
      </div>
      <input className="fx-input" placeholder="Megjegyzés" maxLength={1000} value={a.note} onChange={e => set({ note: e.target.value })} />
      {a.status === 'sick' && <p className="fx-muted">Mentéskor a műszakbeosztásban is „Beteg” lesz erre a napra.</p>}
      <div className="fx-row ld-move">
        <select className="fx-input" aria-label="Áthelyezés más gépre / területre" value={to.area} onChange={e => setTo({ ...to, area: e.target.value })}>
          <option value="">Áthelyezés máshova…</option>
          {moveAreas.map(x => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <select className="fx-input" aria-label="Műszak" value={to.shift} onChange={e => setTo({ ...to, shift: e.target.value as LeadShift })}>
          {leadShifts.map(x => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          type="button"
          className="fx-btn"
          disabled={moving || !to.area || (to.area === roster?.area && to.shift === shift)}
          onClick={() => {
            setMoving(true);
            setMoveError('');
            onMove(to.area, to.shift)
              .catch(e => setMoveError((e as Error).message))
              .finally(() => setMoving(false));
          }}
        >
          Áthelyez
        </button>
      </div>
      {moveError && <p className="fx-error">{moveError}</p>}
      {s.error && <p className="fx-error">{s.error}</p>}
      {dirty && (
        <button
          type="button"
          className="fx-btn fx-primary"
          disabled={s.busy}
          onClick={() => void s.run(a).then(ok => ok && setDirty(false))}
        >
          Mentés
        </button>
      )}
      {!dirty && <Saved rec={rec} />}
    </div>
  );
}

// ---------------- Öntésterv ----------------
function PlanView({
  area,
  day,
  shift,
  meta,
  onSave,
  onRemove,
}: {
  area: LeadArea;
  day: Day;
  shift: string;
  meta: Meta;
  onSave: (r: { kind: 'change'; data: PlanChange } | { kind: 'worksheet'; data: Worksheet }) => Promise<unknown>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [form, setForm] = useState<{ arm: string; mode: ChangeType | 'worksheet' } | null>(null);
  const machineArms = arms.filter(a => a.machine === area);
  const changes = day.records.filter(r => r.kind === 'change') as LeadRecord<PlanChange>[];
  const formFor = (arm: string) =>
    form && form.arm === arm && (
          <ChangeForm
            key={form.arm + form.mode}
            arm={form.arm}
            mode={form.mode}
            plans={day.plans.filter(p => p.arm === form.arm)}
            armIds={arms.filter(a => a.machine === area && a.id !== form.arm).map(a => a.id).concat(arms.filter(a => a.machine !== area).map(a => a.id))}
            meta={meta}
            onCancel={() => setForm(null)}
            onSave={async r => {
              await onSave(r);
              setForm(null);
            }}
          />
      );
  const sheets = day.records.filter(r => r.kind === 'worksheet' && r.area === area) as LeadRecord<Worksheet>[];
  return (
    <div className="fx-list">
      {!day.issued && area !== 'Utómunka' && <p className="fx-warn">Erre a hétre az öntésterv még nincs kiadva.</p>}
      {area === 'Utómunka' ? (
        <div className="fx-card">
          <strong>Mai utómunka-feladatok</strong>
          {!day.afterwork.length && <p className="fx-muted">Erre a napra nincs ütemezett utómunka.</p>}
          {day.afterwork.map(t => (
            <div key={t.id} className="ld-plan">
              <b>{t.name}</b> · {t.qty} db{t.assignee ? ' · ' + t.assignee : ''}
              {t.status === 'done' ? ' · kész' : ''}
            </div>
          ))}
          <button type="button" className="fx-btn" onClick={() => setForm({ arm: '', mode: 'worksheet' })}>
            Munkalapot kérek
          </button>
          {formFor('')}
        </div>
      ) : (
        machineArms.map(a => {
          const plans = day.plans.filter(p => p.arm === a.id).sort((x, y) => x.row - y.row);
          const down = changes.find(c => c.data.type === 'arm-down' && c.data.arm === a.id);
          const movedIn = changes.filter(c => c.data.type === 'mold-moved' && c.data.toArm === a.id);
          const mine = changes.filter(c => c.data.arm === a.id && c.data.type !== 'arm-down');
          return (
            <div key={a.id} className={'fx-card ld-arm' + (down ? ' down' : '')}>
              <div className="ld-person-head">
                <strong>{a.id}</strong>
                <small>{a.shape}</small>
              </div>
              {down && <p className="ld-down">KAR KIESETT{down.data.note ? ': ' + down.data.note : ''}</p>}
              {!plans.length && <p className="fx-muted">Nincs öntés ezen a karon.</p>}
              {plans.map(p => {
                const moved = mine.find(c => c.data.type === 'mold-moved' && c.data.product === p.product);
                return (
                  <div key={p.id} className={'ld-plan' + (moved ? ' moved' : '')}>
                    <b>{p.product}</b>
                    <small>
                      {p.side}
                      {p.mold ? ' · ' + p.mold : ''}
                      {p.qty ? ' · ' + p.qty + ' db' : ''}
                      {p.change ? ' · szerszámcsere' : ''}
                      {moved ? ' → ' + moved.data.toArm : ''}
                    </small>
                  </div>
                );
              })}
              {movedIn.map(c => (
                <div key={c.id} className="ld-plan moved">
                  <b>{c.data.product}</b>
                  <small>← {c.data.arm} (áthelyezve)</small>
                </div>
              ))}
              <div className="fx-chips">
                <button type="button" className="fx-chip" onClick={() => setForm({ arm: a.id, mode: 'arm-down' })} disabled={!!down}>
                  Kar kiesett
                </button>
                <button type="button" className="fx-chip" onClick={() => setForm({ arm: a.id, mode: 'mold-moved' })}>
                  Szerszám máshova
                </button>
                <button type="button" className="fx-chip" onClick={() => setForm({ arm: a.id, mode: 'other' })}>
                  Egyéb
                </button>
                <button type="button" className="fx-chip" onClick={() => setForm({ arm: a.id, mode: 'worksheet' })}>
                  Munkalap
                </button>
              </div>
              {formFor(a.id)}
            </div>
          );
        })
      )}
      <Requests
        title={'Visszajelzések és munkalapkérések · ' + shift}
        items={[...changes.filter(c => c.area === area), ...sheets].filter(r => r.shift === shift)}
        onRemove={onRemove}
      />
    </div>
  );
}
function ChangeForm({
  arm,
  mode,
  plans,
  armIds,
  meta,
  onCancel,
  onSave,
}: {
  arm: string;
  mode: ChangeType | 'worksheet';
  plans: PlanRow[];
  armIds: string[];
  meta: Meta;
  onCancel: () => void;
  onSave: (r: { kind: 'change'; data: PlanChange } | { kind: 'worksheet'; data: Worksheet }) => Promise<void>;
}) {
  const [product, setProduct] = useState(plans.length === 1 ? plans[0].product : ''),
    [toArm, setToArm] = useState(''),
    [qty, setQty] = useState(''),
    [note, setNote] = useState('');
  const s = useSaver(onSave);
  const sku = meta.products.find(p => p.name === product)?.sku ?? '';
  const ok = mode === 'worksheet' ? !!product.trim() : mode === 'mold-moved' ? !!product && !!toArm : mode === 'arm-down' || !!note.trim();
  return (
    <div className="fx-card ld-form">
      <strong>
        {mode === 'worksheet' ? 'Munkalapkérés' : changeLabels[mode]}
        {arm ? ' · ' + arm : ' · Utómunka'}
      </strong>
      {(mode === 'mold-moved' || mode === 'worksheet') && (
        <>
          <label className="fx-label" htmlFor="ld-prod">
            Termék
          </label>
          {mode === 'mold-moved' ? (
            <select id="ld-prod" className="fx-input" value={product} onChange={e => setProduct(e.target.value)}>
              <option value="">Válassz…</option>
              {plans.map(p => (
                <option key={p.id} value={p.product}>
                  {p.product}
                </option>
              ))}
            </select>
          ) : (
            <>
              <SuggestInput
                id="ld-prod"
                className="fx-input"
                options={meta.products.map(p => ({ value: p.name, hint: p.sku }))}
                onPick={setProduct}
                value={product}
                onChange={e => setProduct(e.target.value)}
                placeholder="Termék neve vagy cikkszáma"
              />
            </>
          )}
        </>
      )}
      {mode === 'mold-moved' && (
        <>
          <label className="fx-label" htmlFor="ld-to">
            Hova került?
          </label>
          <select id="ld-to" className="fx-input" value={toArm} onChange={e => setToArm(e.target.value)}>
            <option value="">Válassz kart…</option>
            {armIds.map(a => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </>
      )}
      {mode === 'worksheet' && (
        <input className="fx-input" type="number" inputMode="numeric" min={1} placeholder="Darab (nem kötelező)" value={qty} onChange={e => setQty(e.target.value)} />
      )}
      <label className="fx-label" htmlFor="ld-cnote">
        {mode === 'arm-down' ? 'Miért esett ki? Meddig?' : 'Megjegyzés'}
      </label>
      <textarea id="ld-cnote" className="fx-input" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
      {s.error && <p className="fx-error">{s.error}</p>}
      <div className="fx-actions">
        <button type="button" className="fx-btn" onClick={onCancel}>
          Mégse
        </button>
        <button
          type="button"
          className="fx-btn fx-primary"
          disabled={!ok || s.busy}
          onClick={() =>
            void s.run(
              mode === 'worksheet'
                ? { kind: 'worksheet', data: { arm, product: product.trim(), sku, qty: Number(qty) > 0 ? Math.round(Number(qty)) : null, note: note.trim() } }
                : { kind: 'change', data: { type: mode, arm, toArm, product, note: note.trim() } },
            )
          }
        >
          Küldés a gépre
        </button>
      </div>
    </div>
  );
}
function Requests({ title, items, onRemove }: { title: string; items: LeadRecord[]; onRemove: (id: string) => Promise<void> }) {
  if (!items.length) return null;
  return (
    <div className="fx-card">
      <strong>{title}</strong>
      {items.map(r => {
        const d = r.data as Partial<PlanChange & Worksheet>;
        return (
          <div key={r.id} className="ld-req">
            <span>
              <b>{r.kind === 'worksheet' ? 'Munkalap' : changeLabels[d.type as ChangeType]}</b> · {d.arm || 'Utómunka'}
              {d.product ? ' · ' + d.product : ''}
              {d.toArm ? ' → ' + d.toArm : ''}
              {d.note ? ' – ' + d.note : ''}
              <small className={r.status === 'done' ? 'fx-ok-text' : ''}>
                {r.status === 'done' ? (r.kind === 'worksheet' ? 'Munkalap kiadva' : 'Átvezetve') + (r.reply ? ': ' + r.reply : '') : 'Elküldve, a gépen még nem nyugtázták'} · {r.by}
              </small>
            </span>
            {r.status === 'open' && (
              <button type="button" className="fx-icon-btn" aria-label="Visszavonás" onClick={() => confirm('Visszavonod?') && void onRemove(r.id)}>
                🗑
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------- Szabadság ----------------
function LeaveView({
  day,
  date,
  onDate,
  onSave,
  onRemove,
}: {
  day: Day;
  date: string;
  onDate: (d: string) => void;
  onSave: (name: string, to: string, note: string) => Promise<unknown>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(''),
    [to, setTo] = useState(date),
    [note, setNote] = useState(''),
    [q, setQ] = useState(''),
    [show, setShow] = useState<LeaveApproval | 'all'>('approved'),
    [past, setPast] = useState(false);
  useEffect(() => setTo(t => (t < date ? date : t)), [date]);
  const s = useSaver((x: { name: string; to: string; note: string }) => onSave(x.name, x.to, x.note));
  const bal = day.leave.find(b => b.name === name);
  const days = to >= date ? leadDates(date, to).length : 0;
  const list = useMemo(() => day.leave.filter(b => !q || b.name.toLowerCase().includes(q.toLowerCase())), [day.leave, q]);
  const leaveList = day.leaves
    .filter(l => (show === 'all' || approvalOf(l.data) === show) && (past || l.data.to >= todayStr()) && (!q || l.ref.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref, 'hu'));
  return (
    <div className="fx-list">
      <div className="fx-card">
        <strong>Új szabadság</strong>
        <label className="fx-label" htmlFor="ld-lname">
          Kolléga
        </label>
        <select id="ld-lname" className="fx-input" value={name} onChange={e => setName(e.target.value)}>
          <option value="">Válassz…</option>
          {day.leave.map(b => (
            <option key={b.name} value={b.name}>
              {b.name}
              {b.left !== null ? ` (${b.left} nap maradt)` : ''}
            </option>
          ))}
        </select>
        <div className="ld-range">
          <label className="ld-inline">
            Első nap
            <input className="fx-input" type="date" value={date} onChange={e => onDate(e.target.value)} />
          </label>
          <label className="ld-inline">
            Utolsó nap
            <input className="fx-input" type="date" min={date} max={date.slice(0, 4) + '-12-31'} value={to} onChange={e => setTo(e.target.value)} />
          </label>
        </div>
        <p className="fx-muted">
          {days} munkanap
          {bal && bal.left !== null ? ` · utána ${bal.left - days} nap marad a ${bal.allowance} napos keretből` : bal ? ' · nincs beállítva keret (gépen)' : ''}
        </p>
        {bal && bal.left !== null && bal.left - days < 0 && <p className="fx-warn">Túllépi az éves keretet!</p>}
        <input className="fx-input" placeholder="Megjegyzés" maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
        {s.error && <p className="fx-error">{s.error}</p>}
        {s.msg && <p className="fx-ok">{s.msg}</p>}
        <button
          type="button"
          className="fx-btn fx-primary"
          disabled={!name || !days || s.busy}
          onClick={() => void s.run({ name, to, note: note.trim() }, 'Elküldve jóváhagyásra. A jóváhagyás után kerül a beosztásba és vonódik le a keretből.').then(ok => ok && setNote(''))}
        >
          Kérelem küldése jóváhagyásra
        </button>
      </div>
      <div className="fx-card">
        <strong>Szabadságkeret {date.slice(0, 4)}</strong>
        <input className="fx-input" placeholder="Keresés név szerint" value={q} onChange={e => setQ(e.target.value)} />
        <div className="ld-balances">
          {list.map(b => (
            <div key={b.name} className={'ld-bal' + (b.left !== null && b.left < 0 ? ' over' : '')}>
              <span>{b.name}</span>
              <b>{b.left === null ? '—' : b.left + ' nap'}</b>
              <small>
                {b.allowance === null ? 'nincs keret' : `keret ${b.allowance}`} · kivett {b.used}
                {b.planned ? ` · tervezett ${b.planned}` : ''}
                {b.pending ? ` · jóváhagyásra vár ${b.pending}` : ''}
              </small>
            </div>
          ))}
        </div>
      </div>
      <div className="fx-card">
        <strong>Szabadságok {date.slice(0, 4)}</strong>
        <div className="fx-chips">
          {(['approved', 'pending', 'rejected', 'all'] as const).map(k => (
            <button key={k} type="button" className={'fx-chip' + (show === k ? ' on' : '')} aria-pressed={show === k} onClick={() => setShow(k)}>
              {k === 'all' ? 'Mind' : approvalLabels[k]}
              <small>{day.leaves.filter(l => (k === 'all' || approvalOf(l.data) === k) && (past || l.data.to >= todayStr())).length}</small>
            </button>
          ))}
        </div>
        <label className="ld-toggle">
          <input type="checkbox" checked={past} onChange={e => setPast(e.target.checked)} />
          Korábbiak is
        </label>
        {leaveList.length === 0 && <p className="fx-muted">Nincs ilyen szabadság.</p>}
        {leaveList.map(l => {
          const a = approvalOf(l.data);
          return (
            <div key={l.id} className="ld-req">
              <span>
                <b>{l.ref}</b> · {huDate(l.date)} – {huDate(l.data.to)} · {l.data.days} nap
                <small>
                  <span className={'ld-appr ' + a}>{approvalLabels[a]}</span>
                  {l.data.decidedBy ? ' (' + l.data.decidedBy + ')' : ''} · kérte: {l.by}
                  {l.data.note ? ' · ' + l.data.note : ''}
                </small>
              </span>
              {a === 'pending' && (
                <button type="button" className="fx-icon-btn" aria-label="Kérelem visszavonása" onClick={() => confirm(`${l.ref} kérelmét visszavonod?`) && void onRemove(l.id)}>
                  🗑
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
