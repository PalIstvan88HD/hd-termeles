// Üzemi TV: a kiadott öntésterv és műszakbeosztás diái. Nagy csempés megjelenítés: egy dián legfeljebb
// `maxRows` sor (öntőkar-szerszámhely, illetve műszakhely), hogy a felirat és a kép messziről is olvasható legyen.
// Az aktuális hét mellett a következő hét kiadott terve is bekerül a forgóba (week: 'next').
import { shiftAreas, shiftLayout, shiftRowsFor } from './shift-planning';
import { plannerDates, snapshotDays } from './planner-calendar';
import type { ReleaseSnapshot } from './releases';
import { arms } from './model';
import { planRows } from './planner-rows';
export type Snapshot = { id: string; snapshot: ReleaseSnapshot };
export type Cell = {
  id: string;
  title: string;
  detail: string;
  note?: string;
  change?: boolean;
  /** egymásra szerelt / kettéosztott csempe fele */
  half?: 'a' | 'b';
  stacked?: boolean;
  leave?: boolean;
  moved?: boolean;
};
export type ScreenRow = { label: string; sub?: string; station?: string; cells: Cell[][] };
export type Screen = {
  key: string;
  snapshot: ReleaseSnapshot;
  /** melyik hét: az aktuális (vagy kiválasztott) vagy a következő kiadott hét */
  week: 'current' | 'next';
  title: string;
  page: number;
  pages: number;
  dates: string[];
  rows: ScreenRow[];
};

/** Sorok lapokra bontása; egy öntőkar szerszámhelyei lehetőleg egy lapra kerülnek. */
function paginate(groups: ScreenRow[][], maxRows: number): ScreenRow[][] {
  const pages: ScreenRow[][] = [];
  let cur: ScreenRow[] = [];
  for (const g of groups) {
    if (cur.length && cur.length + g.length > maxRows) {
      pages.push(cur);
      cur = [];
    }
    for (let i = 0; i < g.length; i += maxRows) {
      const part = g.slice(i, i + maxRows);
      if (cur.length + part.length > maxRows) {
        pages.push(cur);
        cur = [];
      }
      cur.push(...part);
    }
  }
  if (cur.length) pages.push(cur);
  return pages;
}

export function screensFor(all: Snapshot[], mode: string, week: 'current' | 'next' = 'current', maxRows = 8) {
  const screens: Screen[] = [];
  for (const { id, snapshot: s } of all) {
    if (mode !== 'both' && s.kind !== mode) continue;
    const dates = plannerDates(s.week, snapshotDays(s));
    if (s.kind === 'plan') {
      for (const machine of ['Ferry', 'Orex', 'RisingSun']) {
        const groups: ScreenRow[][] = [];
        for (const arm of arms.filter(a => a.machine === machine)) {
          const layout = planRows(s.plans, dates, arm.id);
          const group: ScreenRow[] = [];
          for (let row = 0; row < layout.count; row++) {
            const cells = dates.map(d =>
              s.plans
                .filter(p => p.date === d && p.arm === arm.id && layout.positions.get(p.id) === row)
                .sort((a, b) => (a.half ?? '').localeCompare(b.half ?? ''))
                .map(p => ({
                  id: p.id,
                  title: p.product,
                  detail: [p.qty !== null ? p.qty + ' db' : '', p.side && p.side !== 'Nincs megadva' ? p.side : '']
                    .filter(Boolean)
                    .join(' · '),
                  note: p.mold || undefined,
                  change: p.change,
                  half: p.half,
                  stacked: p.stacked,
                })),
            );
            if (row === 0 || cells.some(c => c.length))
              group.push({ label: arm.id, sub: layout.count > 1 ? row + 1 + '. szerszámhely' : undefined, cells });
          }
          // üres kar (egész héten nincs terve) nem foglal helyet
          if (group.some(r => r.cells.some(c => c.length))) groups.push(group);
        }
        const pages = paginate(groups, maxRows);
        pages.forEach((rows, i) =>
          screens.push({
            key: `${week}-${id}-${machine}-${i}`,
            snapshot: s,
            week,
            title: machine,
            page: i + 1,
            pages: pages.length,
            dates,
            rows,
          }),
        );
      }
    } else {
      // egy gép / munkaterület = egy dia, a délelőttös és a délutános helyek együtt
      for (const area of shiftAreas(s.shifts, s.week)) {
        const group: ScreenRow[] = [];
        for (const shift of ['Délelőtt', 'Délután']) {
          const layout = shiftLayout(s.shifts, s.week, area.area, shiftRowsFor(s, s.week, area.area, shift), shift);
          for (let row = 0; row < layout.count; row++) {
            const cells = dates.map(d =>
              s.shifts
                .filter(
                  p => p.date === d && p.shift === shift && p.area === area.area && layout.positions.get(p.id) === row,
                )
                .map(p => ({
                  id: p.id,
                  title: p.name,
                  detail:
                    p.status === 'Szabadság'
                      ? 'Szabadság'
                      : Math.max(8, p.hours) + ' óra' + (p.moved ? ' · áthelyezve' : ''),
                  leave: p.status === 'Szabadság',
                  moved: p.moved,
                })),
            );
            if (cells.some(c => c.length))
              group.push({
                label: shift,
                sub: layout.count > 1 ? row + 1 + '. hely' : undefined,
                station: area.area,
                cells,
              });
          }
        }
        if (!group.length) continue;
        const pages = paginate([group], maxRows);
        pages.forEach((rows, i) =>
          screens.push({
            key: `${week}-${id}-${area.area}-${i}`,
            snapshot: s,
            week,
            title: area.label,
            page: i + 1,
            pages: pages.length,
            dates,
            rows,
          }),
        );
      }
    }
  }
  return screens;
}
