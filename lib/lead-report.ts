// Havi jelenléti összesítő a pénzügynek és a HR-nek (PDF): kollégánként munkanap, óra, szabadság, betegszabadság,
// nem jött be, késés és a hátralévő éves szabadság. Forrás: műszakbeosztás + jóváhagyott szabadságok + PDA-jelenlét.
import { onePageTablePDF } from './one-page-table-pdf';
import { approvalOf, isPersonName, leadDates, leaveBalance, type Attendance, type LeadRecord, type Leave } from './lead';
import type { Shift } from './model';

export type MonthRow = {
  name: string;
  workDays: number;
  hours: number;
  leave: number;
  sick: number;
  absent: number;
  late: number;
  lateMin: number;
  left: number | null;
  /** a betegszabadság-keretből (15 nap, belépéskor időarányos) a hónap végéig megmaradt napok */
  sickLeft: number | null;
};
const working = (st: string) => st === 'Beosztva' || st === 'Próbanap';

/** Egy nap egyszer számít: munka > betegség > szabadság (mint a napi létszámnál). */
export function monthlySummary(
  month: string, // ÉÉÉÉ-HH
  names: string[],
  shifts: Pick<Shift, 'date' | 'name' | 'status' | 'hours' | 'actual'>[],
  leaves: LeadRecord<Leave>[],
  attendance: LeadRecord<Attendance>[],
  allowances: Record<string, number>,
  today: string,
  sickAllowances: Record<string, number> = {},
): MonthRow[] {
  const inMonth = (d: string) => d.startsWith(month);
  const people = new Set(names.filter(isPersonName));
  for (const s of shifts) if (inMonth(s.date) && s.name) people.add(s.name);
  const approved = leaves.filter(l => approvalOf(l.data) === 'approved');
  for (const l of approved) if (leadDates(l.date, l.data.to).some(inMonth)) people.add(l.ref);
  const rows: MonthRow[] = [];
  for (const name of people) {
    const days = new Map<string, 'work' | 'sick' | 'leave'>();
    let hours = 0;
    const rank = { leave: 0, sick: 1, work: 2 } as const;
    const put = (d: string, k: 'work' | 'sick' | 'leave') => {
      const prev = days.get(d);
      if (!prev || rank[k] > rank[prev]) days.set(d, k);
    };
    for (const s of shifts) {
      if (s.name !== name || !inMonth(s.date)) continue;
      if (working(s.status)) {
        put(s.date, 'work');
        hours += s.actual ?? Math.max(8, s.hours);
      } else if (s.status === 'Beteg') put(s.date, 'sick');
      else if (s.status === 'Szabadság') put(s.date, 'leave');
    }
    for (const l of approved) if (l.ref === name) for (const d of leadDates(l.date, l.data.to)) if (inMonth(d)) put(d, 'leave');
    const count = (k: string) => [...days.values()].filter(v => v === k).length;
    const mine = attendance.filter(a => a.ref === name && inMonth(a.date));
    const late = mine.filter(a => a.data.status === 'late');
    const row = {
      name,
      workDays: count('work'),
      hours,
      leave: count('leave'),
      sick: count('sick'),
      absent: mine.filter(a => a.data.status === 'absent').length,
      late: late.length,
      lateMin: late.reduce((n, a) => n + a.data.lateMin, 0),
      left: leaveBalance(name, month.slice(0, 4), allowances[name] ?? null, shifts, leaves, today).left,
      sickLeft:
        sickAllowances[name] === undefined
          ? null
          : sickAllowances[name] -
            new Set(shifts.filter(s => s.name === name && s.status === 'Beteg' && s.date.startsWith(month.slice(0, 4)) && s.date.slice(0, 7) <= month).map(s => s.date)).size,
    };
    if (row.workDays || row.leave || row.sick || row.absent || row.late || allowances[name] !== undefined) rows.push(row);
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}

export async function monthlyPDF(month: string, rows: MonthRow[], by: string) {
  const title = new Date(month + '-15T12:00:00Z').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long' });
  const sum = (k: keyof MonthRow) => rows.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
  return onePageTablePDF({
    title: 'HD-ROTATECH | Havi jelenléti összesítő',
    subtitle: `${title} · ${rows.length} kolléga · készítette: ${by} · ${new Date().toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })}`,
    headers: ['Kolléga', 'Munkanap', 'Óra', 'Szabadság (nap)', 'Betegszabadság (nap)', 'Nem jött be', 'Késés (alkalom / perc)', 'Maradék éves szabadság', 'Maradék betegszabadság'],
    weights: [2.4, 1, 1, 1.2, 1.4, 1.1, 1.5, 1.5, 1.5],
    rows: [
      ...rows.map((r, i) => {
        const background = i % 2 ? '#f4f7fa' : '#ffffff';
        return [
          r.name,
          fmt(r.workDays),
          fmt(r.hours),
          r.leave ? fmt(r.leave) : '',
          r.sick ? fmt(r.sick) : '',
          r.absent ? fmt(r.absent) : '',
          r.late ? `${r.late} / ${r.lateMin} p` : '',
          r.left === null ? '—' : fmt(r.left),
          r.sickLeft === null ? '—' : fmt(r.sickLeft),
        ].map((text, c) => ({ text, bold: c === 0, background }));
      }),
      ['Összesen', fmt(sum('workDays')), fmt(sum('hours')), fmt(sum('leave')), fmt(sum('sick')), fmt(sum('absent')), `${sum('late')} / ${sum('lateMin')} p`, '', ''].map(text => ({
        text,
        bold: true,
        background: '#e3ebf3',
      })),
    ],
    footer:
      'Forrás: műszakbeosztás (munka, szabadság, beteg; egy nap egyszer számít), jóváhagyott szabadságkérelmek, műszakvezetői jelenlét (PDA). Óra: tényleges, ha rögzített, különben a beosztás (min. 8).',
    fontSize: rows.length > 40 ? 7 : 8.5,
    orientation: 'landscape',
  });
}
