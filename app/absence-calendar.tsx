'use client';
// Műszak és személyzet → Szabadság és betegállomány: havi naptár (évekre előre), soronként egy aktuális kolléga,
// az elején összefoglaló (alap, plusz, kiadott, hónapban kivett, kiadható, felhasznált %, betegkeret és felhasználás).
// Az Alap és a Betegkeret mező szerkeszthető; üresen a törvényi keret számít (életkor, gyermekek, belépés napja szerint
// időarányosítva, minden év január 1-jén újraindul; lib/leave-rules.ts). Egy napra kattintva felugró ablakban választható
// a szabadság (zöld, a keretből fogy) vagy a betegállomány (sárga, a betegkeretből fogy). A műszakbeosztás csempéje is átvált.
import { budapestToday } from '../lib/model';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { State } from '../lib/model';
import { activeEmployees } from '../lib/employee-directory';
import { employeeKey } from '../lib/employees';
import { approvalOf, isPersonName, isWorkday, leadDates, type Leave } from '../lib/lead';
import { calendarDay } from '../lib/work-calendar';
import { SICK_LEAVE, prorate, statutoryLeave } from '../lib/leave-rules';
import { MONTHS } from '../lib/format';

type Mode = 'leave' | 'sick' | '';
type Data = {
  leaves: { id: string; ref: string; date: string; data: Leave }[];
  sick: { ref: string; date: string }[];
  manual: Record<string, number>;
  manualSick: Record<string, number>;
};
const today = budapestToday;
const addMonth = (m: string, n: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const pct = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + '%';

export default function AbsenceCalendar({ data, onChanged }: { data: State; onChanged: () => void }) {
  const [month, setMonth] = useState(() => today().slice(0, 7)),
    [abs, setAbs] = useState<Data | null>(null),
    [busy, setBusy] = useState(''),
    [pick, setPick] = useState<{ name: string; date: string; x: number; y: number; current: Mode } | null>(null),
    [error, setError] = useState('');
  const year = month.slice(0, 4);
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/lead?view=absences&month=' + month, { cache: 'no-store' });
      const j = (await r.json()) as Data & { error?: string };
      if (!r.ok) throw Error(j.error);
      setAbs(j);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Nem tölthető be.');
    }
  }, [month]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!pick) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setPick(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [pick]);
  const days = useMemo(() => {
    const n = new Date(Date.UTC(Number(year), Number(month.slice(5)), 0)).getUTCDate();
    return Array.from({ length: n }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
  }, [month, year]);
  // csak az aktuális (nem passzivált) kollégák, valódi nevek
  const names = useMemo(() => activeEmployees(data).filter(isPersonName), [data]);
  const shiftStatus = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of data.shifts) if (s.date.startsWith(year) && s.name) m.set(s.date + '|' + employeeKey(s.name), s.status);
    return m;
  }, [data.shifts, year]);
  /** Kollégánként: az év szabadságnapjai (jóváhagyott szakaszok + a beosztásban „Szabadság”), betegnapok, függők. */
  const perPerson = useMemo(() => {
    const out = new Map<string, { leave: Set<string>; pending: Set<string>; sick: Set<string> }>();
    const get = (k: string) => out.get(k) ?? (out.set(k, { leave: new Set(), pending: new Set(), sick: new Set() }), out.get(k)!);
    for (const l of abs?.leaves ?? []) {
      const a = approvalOf(l.data);
      if (a === 'rejected') continue;
      for (const d of leadDates(l.date, l.data.to)) (a === 'approved' ? get(employeeKey(l.ref)).leave : get(employeeKey(l.ref)).pending).add(d);
    }
    for (const s of abs?.sick ?? []) get(employeeKey(s.ref)).sick.add(s.date);
    for (const [k, st] of shiftStatus) {
      const [d, key] = k.split('|');
      if (st === 'Szabadság') get(key).leave.add(d);
      if (st === 'Beteg') get(key).sick.add(d);
    }
    return out;
  }, [abs, shiftStatus]);
  async function post(body: object) {
    const r = await fetch('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw Error(j.error ?? 'A mentés nem sikerült.');
  }
  async function setDay(name: string, date: string, type: Mode) {
    setPick(null);
    if (type === 'leave' && !isWorkday(date)) return setError('Szabadság csak munkanapra rögzíthető.');
    setBusy(name + date);
    setError('');
    try {
      await post({ op: 'absence-day', ref: name, date, type });
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function saveAllowance(name: string, raw: string, kind: 'leave' | 'sick') {
    const days = raw.trim() === '' ? null : Number(raw.replace(',', '.'));
    const before = (kind === 'sick' ? abs?.manualSick : abs?.manual)?.[name] ?? null;
    if (days === before) return;
    if (days !== null && (!Number.isFinite(days) || days < 0 || days > 366)) return setError('A keret 0–366 nap lehet.');
    try {
      await post({ op: 'allowance', year, name, days, kind });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const monthStart = month + '-01',
    monthEnd = days.at(-1)!;
  return (
    <section className="panel absence-cal">
      <div className="panel-head">
        <div>
          <h2>Szabadság és betegállomány</h2>
          <p>
            Kattints a napra, és válaszd ki: szabadság (zöld, a szabadságkeretből fogy) vagy betegállomány (sárga, a
            betegkeretből fogy). A műszakbeosztás csempéje is átvált. Az Alap és a Betegkeret átírható; üresen a törvényi
            keret számít (életkor, gyermekek, belépés napja), és minden év január 1-jén újraindul.
          </p>
        </div>
      </div>
      <div className="filters">
        <button type="button" className="button" onClick={() => setMonth(m => addMonth(m, -1))}>
          ‹
        </button>
        <label className="field">
          <span>Hónap</span>
          <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        </label>
        <button type="button" className="button" onClick={() => setMonth(m => addMonth(m, 1))}>
          ›
        </button>
        <button type="button" className="button" onClick={() => setMonth(today().slice(0, 7))}>
          Ez a hónap
        </button>
        <strong className="abs-title">
          {year}. {MONTHS[Number(month.slice(5)) - 1]}
        </strong>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="table-wrap abs-wrap">
        <table className="abs-table">
          <thead>
            <tr>
              <th className="abs-name">Név</th>
              <th title="Éves szabadságkeret. Üresen a törvényi (életkor, gyermekek, belépés szerint időarányosan).">Alap</th>
              <th title="Plusz szabadság a kolléga adatlapjáról (temetés, beteg gyermek, szülési stb.)">Plusz</th>
              <th title="A hónap előtt kivett / jóváhagyott szabadnapok az évben">Kiadott</th>
              <th title="A hónapban">Hónapban</th>
              <th title="Az évből még kiadható">Kiadható</th>
              <th title="Felhasznált (kiadott + hónapban) / (alap + plusz)">%</th>
              <th title="Éves betegszabadság-keret (alapból 15 nap, belépés évében időarányos)">Betegkeret</th>
              <th title="Betegnapok az évben (a hónap végéig)">Beteg</th>
              <th title="A betegkeretből még hátravan">Maradt</th>
              {days.map(d => {
                const t = calendarDay(d).type;
                return (
                  <th key={d} className={'abs-day' + (!isWorkday(d) ? ' off' : '') + (t === 'holiday' ? ' hol' : '') + (d === today() ? ' now' : '')}>
                    {Number(d.slice(8))}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {names.map(n => {
              const p = perPerson.get(employeeKey(n)) ?? { leave: new Set<string>(), pending: new Set<string>(), sick: new Set<string>() };
              const profile = data.employeeProfiles?.[employeeKey(n)];
              const calc = statutoryLeave(profile ?? {}, year);
              const manual = abs?.manual[n],
                manualSick = abs?.manualSick[n];
              const alap = (manual ?? calc.days) + calc.extra,
                sickAlap = manualSick ?? prorate(SICK_LEAVE, profile?.joined, year);
              const yearDays = [...p.leave].filter(d => d.startsWith(year) && isWorkday(d));
              const before = yearDays.filter(d => d < monthStart).length,
                inMonth = yearDays.filter(d => d >= monthStart && d <= monthEnd).length;
              const left = alap - yearDays.length;
              const sickUsed = [...p.sick].filter(d => d.startsWith(year) && d <= monthEnd).length;
              const why =
                `Törvényi: ${calc.days} nap (alap ${calc.base}` +
                (calc.age === null ? ', életkor nincs megadva' : `, ${calc.age} éves: +${calc.ageExtra}`) +
                (calc.young ? `, fiatal: +${calc.young}` : '') +
                (calc.child ? `, gyermek: +${calc.child}` : '') +
                (calc.prorated ? `, belépés ${profile?.joined}: időarányos` : '') +
                ')';
              return (
                <tr key={n}>
                  <th className="abs-name">{n}</th>
                  <td className="num">
                    <input
                      key={`${year}|${manual ?? ''}`}
                      className={'abs-edit' + (manual === undefined ? ' auto' : '')}
                      inputMode="decimal"
                      defaultValue={manual ?? ''}
                      placeholder={String(calc.days)}
                      title={why + (manual !== undefined ? ' · kézzel átírva; ürítve a törvényi számít' : '')}
                      aria-label={`${n} szabadságkerete`}
                      onBlur={e => void saveAllowance(n, e.target.value, 'leave')}
                      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  </td>
                  <td className="num" title={profile?.extraLeave?.[year]?.note}>
                    {calc.extra || ''}
                  </td>
                  <td className="num">{before}</td>
                  <td className="num">{inMonth}</td>
                  <td className={'num abs-left' + (left < 0 ? ' neg' : '')}>{left}</td>
                  <td className="num">{alap ? pct(((before + inMonth) / alap) * 100) : '—'}</td>
                  <td className="num">
                    <input
                      key={`${year}|${manualSick ?? ''}`}
                      className={'abs-edit' + (manualSick === undefined ? ' auto' : '')}
                      inputMode="decimal"
                      defaultValue={manualSick ?? ''}
                      placeholder={String(prorate(SICK_LEAVE, profile?.joined, year))}
                      title="Betegszabadság-keret; üresen évi 15 nap (belépés évében időarányos)"
                      aria-label={`${n} betegkerete`}
                      onBlur={e => void saveAllowance(n, e.target.value, 'sick')}
                      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  </td>
                  <td className="num">{sickUsed || ''}</td>
                  <td className={'num abs-sickleft' + (sickAlap - sickUsed < 0 ? ' neg' : '')}>{sickAlap - sickUsed}</td>
                  {days.map(d => {
                    const v = p.sick.has(d) ? 'sick' : p.leave.has(d) ? 'leave' : p.pending.has(d) ? 'pending' : '';
                    return (
                      <td
                        key={d}
                        className={'abs-cell' + (!isWorkday(d) ? ' off' : '') + (v ? ' abs-' + v : '') + (busy === n + d ? ' busy' : '')}
                        title={`${n} · ${d}${v === 'leave' ? ' · szabadság' : v === 'sick' ? ' · betegállomány' : v === 'pending' ? ' · jóváhagyásra vár' : ''}`}
                      >
                        <button
                          type="button"
                          disabled={!!busy}
                          aria-label={`${n} ${d}`}
                          onClick={e => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setPick({ name: n, date: d, x: r.left, y: r.bottom, current: v === 'sick' || v === 'leave' ? v : '' });
                          }}
                        >
                          {v === 'leave' || v === 'sick' ? '1' : v === 'pending' ? '?' : ''}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pick && (
        <>
          <div className="abs-backdrop" onClick={() => setPick(null)} />
          <div
            className="abs-pop"
            role="dialog"
            aria-label={`${pick.name} · ${pick.date}`}
            style={{ left: Math.min(pick.x, window.innerWidth - 230), top: Math.min(pick.y + 4, window.innerHeight - 190) }}
          >
            <strong>{pick.name}</strong>
            <span className="muted">{pick.date.replaceAll('-', '. ')}.</span>
            <button type="button" className="abs-opt abs-leave" disabled={pick.current === 'leave'} onClick={() => void setDay(pick.name, pick.date, 'leave')}>
              1 · Szabadság
            </button>
            <button type="button" className="abs-opt abs-sick" disabled={pick.current === 'sick'} onClick={() => void setDay(pick.name, pick.date, 'sick')}>
              1 · Betegállomány
            </button>
            {pick.current && (
              <button type="button" className="abs-opt" onClick={() => void setDay(pick.name, pick.date, '')}>
                Törlés
              </button>
            )}
            <button type="button" className="button" onClick={() => setPick(null)}>
              Mégse
            </button>
          </div>
        </>
      )}
      <p className="footnote ld-wrap">
        Zöld 1 = szabadság, sárga 1 = betegállomány, ? = jóváhagyásra váró PDA-s kérelem (a Műszakvezetés → Szabadság fülön
        dönthető el). Szürke: hétvége, ünnep. Halvány szám az Alap/Betegkeret mezőben = törvényi érték (a cellára állva
        látszik a számítás). A plusz szabadság és a gyermekek száma a Kollégák adatlapján adható meg. Csak az aktuális
        kollégák szerepelnek; a passzivált kolléga minden táblából eltűnik.
      </p>
    </section>
  );
}
