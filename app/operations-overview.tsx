'use client';
// Áttekintés · Üzem ma: létszám (beosztva / szabadságon / betegen a műszakbeosztásból), MEO, karbantartás és raktár.
// A terepi és raktári adatok külön végpontokról jönnek, percenként frissülnek; hiba esetén az adott csempe „—”.
import { budapestToday } from '../lib/model';
import { useEffect, useState } from 'react';
import { ClipboardCheck, PackageSearch, Users, Wrench } from 'lucide-react';
import {
  maintenanceStats,
  qualityStats,
  type FieldItem,
  type MaintenanceTicket,
  type QualityCheck,
} from '../lib/field';
import { activeEmployees } from '../lib/employee-directory';
import type { State } from '../lib/model';
import { preparationStats } from '../lib/preparation';
import { recipeStatus, type DutyRow, type LeadRecord, type RecipeCheck } from '../lib/lead';
import type { StockSummary, WmsTask } from '../lib/wms';
import { num as fmt } from '../lib/format';

const day = budapestToday;
const getJson = <T,>(url: string) =>
  fetch(url, { cache: 'no-store' }).then(r =>
    r.ok ? (r.json() as Promise<T>) : Promise.reject(Error(String(r.status))),
  );

/** A mai nap létszáma a műszakbeosztásból (személyenként egyszer; több bejegyzésnél a munkavégzés számít). */
export function staffToday(shifts: State['shifts'], date: string) {
  const byName = new Map<string, { status: string; shift: string }>();
  for (const s of shifts) {
    if (s.date !== date || !s.name) continue;
    const prev = byName.get(s.name);
    const working = s.status === 'Beosztva' || s.status === 'Próbanap';
    if (!prev || working) byName.set(s.name, { status: s.status, shift: s.shift });
  }
  const all = [...byName.values()];
  const working = all.filter(p => p.status === 'Beosztva' || p.status === 'Próbanap');
  return {
    working: working.length,
    am: working.filter(p => p.shift === 'Délelőtt').length,
    pm: working.filter(p => p.shift === 'Délután').length,
    other: working.filter(p => p.shift !== 'Délelőtt' && p.shift !== 'Délután').length,
    leave: all.filter(p => p.status === 'Szabadság').length,
    sick: all.filter(p => p.status === 'Beteg').length,
  };
}

type Open = (tab: 'shifts' | 'quality' | 'maintenance' | 'stock' | 'lead', sub: string) => void;
type LeadSum = {
  late: number;
  absent: number;
  sick: number;
  openChanges: number;
  openWorksheets: number;
  checked: number;
};
function Card({
  title,
  icon,
  value,
  unit,
  rows,
  onClick,
  target,
}: {
  title: string;
  icon: React.ReactNode;
  value: string;
  unit: string;
  rows: [string, string][];
  onClick: () => void;
  target: string;
}) {
  return (
    <button type="button" className="stat stat-link ops-card" onClick={onClick} title={target}>
      <span className="stat-top">
        <span>{title}</span>
        <span className="stat-icon">{icon}</span>
      </span>
      <span className="stat-value">
        {value}
        <small>{unit}</small>
      </span>
      <span className="ops-rows">
        {rows.map(([k, v]) => (
          <span key={k}>
            {k} <b>{v}</b>
          </span>
        ))}
      </span>
      <span className="stat-goto">{target} →</span>
    </button>
  );
}

export default function OperationsOverview({ data, extra, onOpen }: { data: State; extra: string[]; onOpen: Open }) {
  const [quality, setQuality] = useState<FieldItem<QualityCheck>[] | null>(null),
    [maint, setMaint] = useState<FieldItem<MaintenanceTicket>[] | null>(null),
    [stock, setStock] = useState<StockSummary[] | null>(null),
    [tasks, setTasks] = useState<WmsTask[] | null>(null),
    [lead, setLead] = useState<LeadSum | null>(null),
    [recipe, setRecipe] = useState<ReturnType<typeof recipeStatus> | null>(null),
    [duty, setDuty] = useState<DutyRow[] | null>(null);
  useEffect(() => {
    const load = () => {
      getJson<{ items: FieldItem<QualityCheck>[] }>('/api/meo?days=31')
        .then(r => setQuality(r.items))
        .catch(() => setQuality(null));
      getJson<{ items: FieldItem<MaintenanceTicket>[] }>('/api/field?kind=maintenance&days=31')
        .then(r => setMaint(r.items))
        .catch(() => setMaint(null));
      getJson<{ stock: StockSummary[] }>('/api/wms?view=stock')
        .then(r => setStock(r.stock))
        .catch(() => setStock(null));
      const d = day();
      getJson<{ summary: LeadSum; compliance: DutyRow[] }>(`/api/lead?view=desk&from=${d}&to=${d}`)
        .then(r => (setLead(r.summary), setDuty(r.compliance)))
        .catch(() => (setLead(null), setDuty(null)));
      getJson<{ plans: { arm: string }[]; records: LeadRecord<RecipeCheck>[] }>(`/api/lead?view=recipe&date=${d}`)
        .then(r => setRecipe(recipeStatus([...new Set(r.plans.map(p => p.arm))], r.records)))
        .catch(() => setRecipe(null));
      getJson<{ tasks: WmsTask[] }>('/api/wms?view=tasks')
        .then(r => setTasks(r.tasks))
        .catch(() => setTasks(null));
    };
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(t);
  }, []);

  const today = day(),
    monthStart = today.slice(0, 8) + '01';
  const staff = staffToday(data.shifts, today),
    headcount = activeEmployees(data, extra).length;
  const qToday = quality && qualityStats(quality, today, today),
    qMonth = quality && qualityStats(quality, monthStart, today);
  const mAll = maint && maintenanceStats(maint, '2000-01-01', today),
    mMonth = maint && maintenanceStats(maint, monthStart, today);
  const prep = preparationStats(data.plans, monthStart, today.slice(0, 8) + '31', today);
  const urgent = maint?.filter(
    i => !['done', 'rejected'].includes(i.data.status) && (i.data.priority === 'urgent' || i.data.priority === 'high'),
  ).length;
  const openTasks = tasks?.filter(t => t.status === 'open' || t.status === 'ready') ?? null;
  const sum = (f: (s: StockSummary) => number) =>
    (stock ?? []).filter(s => s.unit === 'db').reduce((n, s) => n + f(s), 0);
  const dash = '—';
  return (
    <div className="stats ops-stats">
      <Card
        title="Létszám ma"
        icon={<Users size={17} />}
        value={fmt(staff.working)}
        unit="fő dolgozik"
        rows={[
          ['Délelőtt', fmt(staff.am)],
          ['Délután', fmt(staff.pm) + (staff.other ? ' · egyéb ' + staff.other : '')],
          ['Szabadságon', fmt(staff.leave) + ' fő'],
          ['Beteg', fmt(staff.sick) + ' fő'],
          ['Aktív kolléga', fmt(headcount) + ' fő'],
          ...(lead && lead.checked
            ? ([['Késett / nem jött (PDA)', fmt(lead.late) + ' / ' + fmt(lead.absent)]] as [string, string][])
            : []),
          ...(duty && duty.length
            ? ([
                [
                  'Műszakvezetői feladat ma',
                  duty
                    .map(r => r.shift + ' ' + (r.state === 'ok' ? '✓' : r.state === 'running' ? 'folyamatban' : '✗'))
                    .join(' · '),
                ],
              ] as [string, string][])
            : []),
          ...(lead && lead.openChanges + lead.openWorksheets
            ? ([['Nyitott visszajelzés, munkalap', fmt(lead.openChanges + lead.openWorksheets)]] as [string, string][])
            : []),
        ]}
        onClick={() => onOpen('shifts', 'roster')}
        target="Műszakbeosztás"
      />
      <Card
        title="MEO"
        icon={<ClipboardCheck size={17} />}
        value={qToday ? fmt(qToday.total) : dash}
        unit="db ellenőrizve ma"
        rows={
          qMonth && qToday
            ? [
                ['A hónapban', fmt(qMonth.total) + ' db'],
                ['Jó arány (hónap)', qMonth.okRate === null ? dash : fmt(qMonth.okRate, 1) + '%'],
                ['Selejt (hónap)', fmt(qMonth.scrap) + ' db'],
                ['Javításra (hónap)', fmt(qMonth.repair) + ' db'],
                ['Javításra vár', countOpen(quality!, 'afterwork') + ' tétel'],
                ...(recipe && recipe.planned
                  ? ([
                      [
                        'Receptúra ma',
                        `${recipe.planned - recipe.missing.length}/${recipe.planned} kar${recipe.deviations ? ' · ' + recipe.deviations + ' eltérés' : ''}`,
                      ],
                    ] as [string, string][])
                  : []),
              ]
            : [['Adat', 'nem érhető el']]
        }
        onClick={() => onOpen('quality', 'meo')}
        target="MEO-ellenőrzés"
      />
      <Card
        title="Karbantartás"
        icon={<Wrench size={17} />}
        value={mAll ? fmt(mAll.open) : dash}
        unit="nyitott feladat"
        rows={
          mAll && mMonth
            ? [
                ['Sürgős / magas', fmt(urgent ?? 0)],
                ['Bejelentve a hónapban', fmt(mMonth.total)],
                ['Elkészült a hónapban', fmt(mMonth.done)],
                ['Átfutás (medián)', mMonth.medianHours === null ? dash : fmt(mMonth.medianHours, 1) + ' óra'],
                [
                  'Szerszámcsere a hónapban (terv szerint)',
                  `${prep.finished}/${prep.total} kész${prep.overdue ? ' · ' + prep.overdue + ' lejárt' : ''}`,
                ],
              ]
            : [['Adat', 'nem érhető el']]
        }
        onClick={() => onOpen('maintenance', 'tasks')}
        target="Feladatok"
      />
      <Card
        title="Raktár"
        icon={<PackageSearch size={17} />}
        value={openTasks ? fmt(openTasks.length) : dash}
        unit="nyitott raktári feladat"
        rows={
          stock
            ? [
                ['Cikkek készleten', fmt(stock.length)],
                ['Kiadható (db-os cikkek)', fmt(sum(s => s.available)) + ' db'],
                ['Zárolt (MEO)', fmt(sum(s => s.blocked)) + ' db'],
                ['Úton', fmt(sum(s => s.transit)) + ' db'],
              ]
            : [['Adat', 'nem érhető el']]
        }
        onClick={() => onOpen('stock', 'warehouse')}
        target="Raktár (PDA)"
      />
    </div>
  );
}
const countOpen = (items: FieldItem<QualityCheck>[], q: QualityCheck['queue']) =>
  items.filter(i => i.data.queue === q && i.data.status !== 'done').length;
