import { activeEmployees } from './employee-directory';
import type { State, Actual } from './model';
import { productionTotal, mergeActuals } from './report';
import {
  employeeKey,
  resolveEmployeeDay,
  machineForArm,
  type CompactEmployeeRow,
  type EmployeeRecord,
} from './employees';
import { productionMachines, teamScores, type TeamScore } from './production-teams';
import { materialTotal } from './materials';
export function buildTeamReport(
  state: State,
  actuals: Actual[],
  base: CompactEmployeeRow[],
  seedIds: string[],
  date: string,
  qualityDate = date,
) {
  const month = date.slice(0, 7) + '-01',
    // az éves csapatteljesítményhez az év eleje óta minden nap kell
    yearStart = date.slice(0, 4) + '-01-01',
    byDate = new Map<string, EmployeeRecord[]>();
  for (const [d, employee, arm, kind, qty] of base) {
    if (d < yearStart || d > date) continue;
    const rows = byDate.get(d) ?? [];
    rows.push({ date: d, employee, arm, kind, qty });
    byDate.set(d, rows);
  }
  const allDates = [
      ...new Set([
        ...base.filter(r => r[0] >= yearStart && r[0] <= date).map(r => r[0]),
        ...state.imports.flatMap(b => b.dates.filter(d => d >= yearStart && d <= date)),
      ]),
    ].sort(),
    employeeRows: EmployeeRecord[] = [];
  for (const d of allDates) {
    const rows = byDate.get(d) ?? [];
    employeeRows.push(...resolveEmployeeDay(rows, state.imports, d, seedIds).records);
  }
  const daily = teamScores(state, employeeRows, date, date),
    monthly = teamScores(state, employeeRows, month, date),
    yearly = teamScores(state, employeeRows, yearStart, date),
    ranked = monthly.teams
      .filter(t => t.percent !== null && t.days > 0)
      .sort((a, b) => b.percent! - a.percent! || b.loads - a.loads || a.name.localeCompare(b.name, 'hu'));
  const machines = productionMachines.map(machine => {
    const rr = actuals.filter(r => r.date === date && machineForArm(r.arm) === machine);
    return { machine, ...productionTotal(rr), arms: [...new Set(rr.map(r => r.arm))].sort() };
  });
  const qualityFrom = qualityDate.slice(0, 7) + '-01',
    quality = (state.qualityEntries ?? [])
      .filter(q => q.date >= qualityFrom && q.date <= qualityDate)
      .map(q => {
        const t = state.productionTeams?.find(t => t.id === q.assignmentId);
        return {
          ...q,
          team: t?.name ?? 'Ismeretlen csapat',
          members: t?.members ?? [],
          machine: q.machine ?? t?.machine ?? '',
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  const people = activeEmployees(state, [...new Set(base.map(r => r[1]))]),
    roles = new Map<string, number>();
  for (const name of people) {
    const role = state.employeeProfiles?.[employeeKey(name)]?.role || 'Munkakör nincs megadva';
    roles.set(role, (roles.get(role) ?? 0) + 1);
  }
  const workforce = {
    total: people.length,
    roles: [...roles].sort((a, b) => a[0].localeCompare(b[0], 'hu')).map(([role, count]) => ({ role, count })),
  };
  const monthlyMachines = productionMachines.map(machine => ({
    machine,
    ...productionTotal(actuals.filter(r => r.date >= month && r.date <= date && machineForArm(r.arm) === machine)),
  }));
  const materialTrend = Array.from({ length: 6 }, (_, i) => {
    const first = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 6 + i, 1)),
      from = first.toISOString().slice(0, 10),
      end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).toISOString().slice(0, 10),
      to = end > date ? date : end;
    const total = materialTotal(state.materialImports ?? [], from, to);
    return { month: from.slice(0, 7), kg: total.hasData ? total.kg : null, partial: total.partial || end > date };
  });
  return {
    monthlyMaterial: materialTotal(state.materialImports ?? [], month, date),
    workforce,
    monthlyMachines,
    materialTrend,
    date,
    month,
    qualityFrom,
    qualityTo: qualityDate,
    daily,
    monthly,
    yearly,
    yearFrom: yearStart,
    leader: ranked[0] ?? null,
    ranking: ranked,
    machines,
    quality,
    material: materialTotal(state.materialImports ?? [], date, date),
    normBasis:
      'A két tag rögzítéseit egyszer összeadjuk. A teljesítés gépenként a dátumra és a páros műszakjára (a műszakbeosztás szerint délelőtt vagy délután) érvényes normához viszonyít; a kézi napi gépcél elsőbbséget kap. A havi rangsor a teljesen ismert normájú csapatverziók összesített normateljesítése.',
  };
}
export type TeamReport = ReturnType<typeof buildTeamReport>;
