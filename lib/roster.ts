import type { Shift } from './model.ts';
import { cleanEmployeeName, employeeKey, type EmployeeDayResult } from './employees.ts';
import {
  targetId,
  targetMachine,
  calculatedTarget,
  workersWithTargets,
  type EmployeeTarget,
  type TargetMachine,
} from './targets.ts';
export type RosterAssignment = {
  id: string;
  date: string;
  employee: string;
  key: string;
  machine: TargetMachine;
  shiftNames: string[];
  workedShifts: number;
  slots: string[];
  conflict: boolean;
};
export function activeRoster(shifts: Shift[], date: string) {
  return shifts.filter(
    s => s.date === date && cleanEmployeeName(s.name) && ['Beosztva', 'Próbanap'].includes(s.status),
  );
}
export function rosterAssignments(shifts: Shift[], date: string, machine = 'Mind'): RosterAssignment[] {
  const grouped = new Map<string, RosterAssignment>();
  const entries = activeRoster(shifts, date).filter(s => targetMachine(s.area));
  for (const s of entries) {
    const m = s.area as TargetMachine;
    const key = employeeKey(s.name),
      id = targetId(date, s.name, m);
    const entry = grouped.get(id) ?? {
      id,
      date,
      employee: cleanEmployeeName(s.name),
      key,
      machine: m,
      shiftNames: [],
      workedShifts: 0,
      slots: [],
      conflict: false,
    };
    entry.shiftNames = [...new Set([...entry.shiftNames, s.shift])].sort((a, b) =>
      a === 'Délelőtt' ? -1 : b === 'Délelőtt' ? 1 : a.localeCompare(b),
    );
    entry.workedShifts = entry.shiftNames.length;
    entry.slots = [...new Set([...entry.slots, s.slot].filter(Boolean))];
    entry.conflict =
      entry.conflict ||
      entries.some(other => employeeKey(other.name) === key && other.shift === s.shift && other.area !== m);
    grouped.set(id, entry);
  }
  return [...grouped.values()]
    .filter(a => machine === 'Mind' || a.machine === machine)
    .sort((a, b) => a.employee.localeCompare(b.employee, 'hu-HU') || a.machine.localeCompare(b.machine));
}
export function synchronizeRosterTargets(
  targets: EmployeeTarget[],
  shifts: Shift[],
  previousShifts: Shift[] = [],
): EmployeeTarget[] {
  const byDate = new Map<string, Map<string, RosterAssignment>>();
  return targets.map(t => {
    if (!byDate.has(t.date)) byDate.set(t.date, new Map(rosterAssignments(shifts, t.date).map(a => [a.id, a])));
    const assignment = byDate.get(t.date)!.get(t.id);
    if (!assignment || assignment.conflict) {
      const wasLinked =
        previousShifts.length && rosterAssignments(previousShifts, t.date).some(a => a.id === t.id && !a.conflict);
      return wasLinked ? { ...t, rosterLinked: true } : t;
    }
    const expected = t.manual
      ? t.expected
      : calculatedTarget(t.armIds, t.perArm, assignment.workedShifts, t.referenceShifts);
    return { ...t, workedShifts: assignment.workedShifts, expected: expected ?? t.expected, rosterLinked: true };
  });
}
export function activeRosterTargets(targets: EmployeeTarget[], shifts: Shift[], date: string, machine = 'Mind') {
  const assignments = new Map(rosterAssignments(shifts, date).map(a => [a.id, a]));
  const sync = synchronizeRosterTargets(
    targets.filter(t => t.date === date),
    shifts,
  );
  return sync.filter(t => {
    if (machine !== 'Mind' && t.machine !== machine) return false;
    const a = assignments.get(t.id);
    if (a) return !a.conflict;
    if (t.rosterLinked) return false;
    // Retain pre-existing historical targets only when no named roster exists for this person/day.
    return !shifts.some(s => s.date === date && employeeKey(s.name) === employeeKey(t.employee));
  });
}
export function workersWithRoster(
  result: EmployeeDayResult,
  targets: EmployeeTarget[],
  assignments: RosterAssignment[],
  machine = 'Mind',
) {
  const workers = workersWithTargets(result, targets, machine);
  for (const a of assignments) {
    if (workers.some(w => w.key === a.key)) continue;
    workers.push({
      key: a.key,
      name: a.employee,
      loads: 0,
      products: 0,
      changes: 0,
      hasData: false,
      hasLoads: false,
      hasProducts: false,
      hasChanges: false,
      days: 0,
      machines: [],
    });
  }
  return workers.sort((a, b) => a.name.localeCompare(b.name, 'hu-HU'));
}
