'use client';
// Áttekintés · Ki dolgozik ma: fényképes csempék műszakonként és gépenként / munkaterületenként a mai műszakbeosztásból.
// A távollévők külön: szabadság, betegállomány, nem jött be. A műszakvezető PDA-n rögzített jelenléte felülírja a
// beosztást (beteg → betegállomány, nem jött be → külön csoport, késett → dolgozik, „késett” jelöléssel). Percenként frissül.
import { budapestToday } from '../lib/model';
import { useEffect, useState } from 'react';
import type { State } from '../lib/model';
import type { EmployeePhotos } from '../lib/employees';
import { approvalOf, isPersonName, type Attendance, type LeadRecord, type Leave } from '../lib/lead';
import { shiftSections } from '../lib/shift-planning';
import EmployeeAvatar from './employee-avatar';

const day = budapestToday;
type Person = { name: string; shift: string; area: string; note?: string };
export type TodayStaff = { working: Person[]; leave: Person[]; sick: Person[]; absent: Person[] };

type DayLeave = { ref: string; date: string; data: Pick<Leave, 'to' | 'approval'> };

/**
 * A mai nap kollégái a beosztásból, a PDA-s jelenléttel felülírva (személyenként egyszer; a munkavégzés elsőbb). A
 * jóváhagyott szabadság (szabadságnaptár) a beosztásnál erősebb: aki ma szabadságon van, a Szabadságon csoportba kerül,
 * akkor is, ha nincs (vagy dolgozóként van) a beosztásban — kivéve, ha a PDA-n időben / késve jelenlévőnek rögzítették.
 */
export function todayStaff(
  shifts: State['shifts'],
  attendance: LeadRecord<Attendance>[],
  date: string,
  leaves: DayLeave[] = [],
): TodayStaff {
  const onLeave = new Set(
    leaves.filter(l => approvalOf(l.data) === 'approved' && l.date <= date && l.data.to >= date).map(l => l.ref),
  );
  const byName = new Map<string, Person & { status: string }>();
  for (const s of shifts) {
    if (s.date !== date || !s.name || !isPersonName(s.name)) continue;
    const prev = byName.get(s.name),
      working = s.status === 'Beosztva' || s.status === 'Próbanap';
    if (!prev || working) byName.set(s.name, { name: s.name, shift: s.shift, area: s.area, status: s.status });
  }
  const out: TodayStaff = { working: [], leave: [], sick: [], absent: [] };
  for (const p of byName.values()) {
    const mine = attendance.filter(r => r.date === date && r.ref === p.name);
    const a = (mine.find(r => r.shift === p.shift) ?? mine[0])?.data;
    const person = { name: p.name, shift: p.shift, area: p.area };
    if (a?.status === 'sick' || p.status === 'Beteg') out.sick.push(person);
    else if (p.status === 'Szabadság' || (onLeave.has(p.name) && a?.status !== 'ontime' && a?.status !== 'late'))
      out.leave.push(person);
    else if (a?.status === 'absent') out.absent.push(person);
    else if (p.status === 'Beosztva' || p.status === 'Próbanap')
      out.working.push({
        ...person,
        note: a?.status === 'late' ? `késett ${a.lateMin} p` : p.status === 'Próbanap' ? 'próbanap' : undefined,
      });
  }
  for (const name of onLeave)
    if (!byName.has(name) && isPersonName(name)) out.leave.push({ name, shift: '', area: '' });
  for (const list of Object.values(out)) list.sort((a, b) => a.name.localeCompare(b.name, 'hu'));
  return out;
}

const areaLabel = (area: string) => shiftSections.find(s => s.area === area)?.label ?? area;
const areaOrder = (area: string) => {
  const i = shiftSections.findIndex(s => s.area === area);
  return i < 0 ? 99 : i;
};

function Tile({ p, photos, sub }: { p: Person; photos: EmployeePhotos; sub?: string }) {
  return (
    <div className="ts-tile">
      <EmployeeAvatar name={p.name} photos={photos} size="medium" />
      <strong>{p.name}</strong>
      {(sub || p.note) && <small>{[sub, p.note].filter(Boolean).join(' · ')}</small>}
    </div>
  );
}

export default function TodayStaffView({ data }: { data: State }) {
  const [photos, setPhotos] = useState<EmployeePhotos>({}),
    [attendance, setAttendance] = useState<LeadRecord<Attendance>[]>([]),
    [leaves, setLeaves] = useState<DayLeave[]>([]),
    [date, setDate] = useState(day);
  useEffect(() => {
    fetch('/api/employees/photos', { cache: 'no-store' })
      .then(r => (r.ok ? (r.json() as Promise<{ photos: EmployeePhotos }>) : null))
      .then(j => j && setPhotos(j.photos))
      .catch(() => {});
    const load = () => {
      const d = day();
      setDate(d);
      fetch(`/api/lead?view=desk&from=${d}&to=${d}`, { cache: 'no-store' })
        .then(r => (r.ok ? (r.json() as Promise<{ records: LeadRecord[] }>) : null))
        .then(j => j && setAttendance(j.records.filter(r => r.kind === 'attendance') as LeadRecord<Attendance>[]))
        .catch(() => {});
      fetch(`/api/lead?view=leaves&year=${d.slice(0, 4)}`, { cache: 'no-store' })
        .then(r => (r.ok ? (r.json() as Promise<{ leaves: DayLeave[] }>) : null))
        .then(j => j && setLeaves(j.leaves))
        .catch(() => {});
    };
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(t);
  }, []);
  const staff = todayStaff(data.shifts, attendance, date, leaves);
  const shifts = [...new Set(staff.working.map(p => p.shift))].sort((a, b) =>
    a === 'Délelőtt' ? -1 : b === 'Délelőtt' ? 1 : a.localeCompare(b),
  );
  const away: [string, Person[], string][] = [
    ['Szabadságon', staff.leave, 'leave'],
    ['Betegállományban', staff.sick, 'sick'],
    ['Nem jött be (PDA)', staff.absent, 'absent'],
  ];
  return (
    <section className="panel today-staff">
      <div className="panel-head">
        <div>
          <h2>Ki dolgozik ma · {staff.working.length} fő</h2>
          <p>
            A mai műszakbeosztás gépenként és munkaterületenként; a műszakvezető PDA-n rögzített jelenléte szerint
            frissül.
          </p>
        </div>
      </div>
      {!staff.working.length && <p className="footnote">Mára nincs beosztott kolléga.</p>}
      {shifts.map(sh => {
        const people = staff.working.filter(p => p.shift === sh);
        const areas = [...new Set(people.map(p => p.area))].sort((a, b) => areaOrder(a) - areaOrder(b));
        return (
          <div key={sh} className="ts-shift">
            <h3>
              {sh} · {people.length} fő
            </h3>
            <div className="ts-areas">
              {areas.map(area => (
                <div key={area} className="ts-area">
                  <span className="ts-area-name">{areaLabel(area)}</span>
                  <div className="ts-tiles">
                    {people
                      .filter(p => p.area === area)
                      .map(p => (
                        <Tile key={p.name} p={p} photos={photos} />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="ts-away">
        {away.map(([title, list, tone]) => (
          <div key={tone} className={'ts-area ts-' + tone}>
            <span className="ts-area-name">
              {title} · {list.length} fő
            </span>
            <div className="ts-tiles">
              {list.length ? (
                list.map(p => <Tile key={p.name} p={p} photos={photos} sub={areaLabel(p.area)} />)
              ) : (
                <small className="muted">nincs</small>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
