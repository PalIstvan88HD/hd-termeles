import { arms } from './model.ts';
import { employeeKey, type EmployeeDayResult } from './employees.ts';
export const machineNorms = {
  Ferry: { perArm: 7, referenceShifts: 2 },
  Orex: { perArm: 8, referenceShifts: 2 },
  RisingSun: { perArm: 4, referenceShifts: 1 },
} as const;
export type TargetMachine = keyof typeof machineNorms;
export type EmployeeTarget = {
  id: string;
  date: string;
  employee: string;
  machine: TargetMachine;
  armIds: string[];
  workedShifts: number;
  perArm: number;
  referenceShifts: number;
  expected: number;
  manual: boolean;
  note: string;
  updatedAt?: string;
  updatedBy?: string;
  rosterLinked?: boolean;
};
export type TargetChange = {
  id: string;
  date: string;
  targetId: string;
  employee: string;
  machine: TargetMachine;
  before: EmployeeTarget | null;
  after: EmployeeTarget | null;
  at: string;
  actor: string;
};
export function targetId(date: string, name: string, machine: string) {
  return JSON.stringify([date, employeeKey(name), machine]);
}
export function calculatedTarget(armIds: string[], perArm: number, workedShifts: number, referenceShifts: number) {
  if (!armIds.length || referenceShifts <= 0) return null;
  return Math.round(((new Set(armIds).size * perArm * workedShifts) / referenceShifts) * 1000) / 1000;
}
export function targetMachine(v: string): v is TargetMachine {
  return Object.hasOwn(machineNorms, v);
}
export type AssessmentState = 'unset' | 'partial' | 'no-data' | 'no-expectation' | 'met' | 'below' | 'not-applicable';
export const assessmentLabels: Record<AssessmentState, string> = {
  unset: 'Nincs napi cél',
  partial: 'Hiányos gépcél',
  'no-data': 'Nincs rögzített tény',
  'no-expectation': 'Nincs elvárás',
  met: 'Elérte',
  below: 'Még nem érte el',
  'not-applicable': 'Nem karos munkaterület',
};
type Worker = EmployeeDayResult['workers'][number];
type MachineActual = Worker['machines'][number];
export function machineAssessment(
  actual: MachineActual | undefined,
  target: EmployeeTarget | undefined,
  hasDailyLoads: boolean,
) {
  if (!target) return { state: 'unset' as AssessmentState, expected: null, actual: actual?.loads ?? 0, percent: null };
  if (target.expected === 0)
    return { state: 'no-expectation' as AssessmentState, expected: 0, actual: actual?.loads ?? 0, percent: null };
  if (!hasDailyLoads || !actual?.hasData)
    return {
      state: 'no-data' as AssessmentState,
      expected: target.expected,
      actual: actual?.loads ?? 0,
      percent: null,
    };
  return {
    state: (actual.loads >= target.expected ? 'met' : 'below') as AssessmentState,
    expected: target.expected,
    actual: actual.loads,
    percent: (actual.loads / target.expected) * 100,
  };
}
export function workerAssessment(
  worker: Worker,
  targets: EmployeeTarget[],
  date: string,
  hasDailyLoads: boolean,
  assignedMachines: TargetMachine[] = [],
) {
  const own = targets.filter(t => t.date === date && employeeKey(t.employee) === worker.key);
  const names = [
    ...new Set([
      ...worker.machines.map(m => m.name).filter(targetMachine),
      ...own.map(t => t.machine),
      ...assignedMachines,
    ]),
  ];
  const assessments = names.map(name => ({
    machine: name,
    ...machineAssessment(
      worker.machines.find(m => m.name === name),
      own.find(t => t.machine === name),
      hasDailyLoads,
    ),
  }));
  const defined = assessments.filter(a => a.expected !== null),
    complete = defined.length === assessments.length;
  let state: AssessmentState;
  if (!names.length) state = 'not-applicable';
  else if (!defined.length) state = 'unset';
  else if (!complete) state = 'partial';
  else if (assessments.some(a => a.state === 'no-data')) state = 'no-data';
  else if (assessments.every(a => a.state === 'no-expectation')) state = 'no-expectation';
  else if (assessments.some(a => a.state === 'below')) state = 'below';
  else state = 'met';
  return {
    state,
    expected: complete && defined.length ? defined.reduce((n, a) => n + (a.expected ?? 0), 0) : null,
    assessments,
  };
}
export function workersWithTargets(result: EmployeeDayResult, targets: EmployeeTarget[], machine = 'Mind'): Worker[] {
  const workers = result.workers.map(w => ({ ...w, machines: [...w.machines] }));
  for (const t of targets.filter(t => t.date === result.date && (machine === 'Mind' || t.machine === machine))) {
    const key = employeeKey(t.employee);
    let worker = workers.find(w => w.key === key);
    if (!worker) {
      worker = {
        key,
        name: t.employee,
        loads: 0,
        products: 0,
        changes: 0,
        hasData: false,
        hasLoads: false,
        hasProducts: false,
        hasChanges: false,
        days: 0,
        machines: [],
      };
      workers.push(worker);
    }
  }
  return workers.sort((a, b) => a.name.localeCompare(b.name, 'hu-HU'));
}
export function validTargetArms(machine: TargetMachine, ids: string[]) {
  return ids.every(id => arms.some(a => a.id === id && a.machine === machine)) && new Set(ids).size === ids.length;
}
