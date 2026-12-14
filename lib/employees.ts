import { arms, type Actual, type ImportBatch } from './model.ts';
import { productionTotal } from './report.ts';
import { isLidProduct } from './product-classification.ts';

export type EmployeeRecord = { date: string; employee: string; arm: string; kind: string; qty: number };
export type CompactEmployeeRow = [string, string, string, string, number];
export type EmployeePhoto = { key: string; name: string; updatedAt: string };
export type EmployeePhotos = Record<string, EmployeePhoto>;
export function cleanEmployeeName(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}
export function employeeKey(name: string) {
  return cleanEmployeeName(name).toLocaleLowerCase('hu-HU');
}
export function machineForArm(arm: string) {
  return arms.find(a => a.id === arm)?.machine ?? (arm.startsWith('Utómunka-') ? 'Utómunka' : arm);
}

function phaseFingerprint(rows: EmployeeRecord[] | Actual[]) {
  const result = new Map<string, number>();
  for (const r of rows) {
    const key = r.arm + '|' + r.kind;
    result.set(key, (result.get(key) ?? 0) + r.qty);
  }
  return result;
}
function sameQuantities(a: EmployeeRecord[], b: Actual[]) {
  const left = phaseFingerprint(a),
    right = phaseFingerprint(b);
  return [...new Set([...left.keys(), ...right.keys()])].every(
    k => Math.abs((left.get(k) ?? 0) - (right.get(k) ?? 0)) < 1e-7,
  );
}

export function resolveEmployeeDay(
  base: EmployeeRecord[],
  imports: ImportBatch[],
  date: string,
  seedBatchIds: string[] = [],
) {
  const historical = base.filter(r => r.date === date);
  const batch = imports.findLast(b => b.dates.includes(date));
  if (!batch) return { records: historical, source: 'history' as const };
  // a fedél öntése nem számít a kolléga/csapat leöntött darabjába (csak a test)
  const all = batch.records.filter(r => r.date === date),
    daily = all.filter(r => !(r.kind === 'Termék' && isLidProduct(r.product)));
  if (batch.employeeColumn === true || all.some(r => Object.hasOwn(r, 'employee'))) {
    return {
      records: daily.map(r => ({
        date: r.date,
        employee: cleanEmployeeName(r.employee ?? ''),
        arm: r.arm,
        kind: r.kind,
        qty: r.qty,
      })),
      source: 'import' as const,
    };
  }
  // Only the original known seed batches can recover attribution from the collector,
  // and only when every arm/phase quantity still matches. Never infer people from rosters.
  if (
    batch.employeeColumn !== false &&
    seedBatchIds.includes(batch.id) &&
    historical.length &&
    sameQuantities(historical, all)
  ) {
    return { records: historical, source: 'matched-legacy' as const };
  }
  return {
    records: daily.map(r => ({ date: r.date, employee: '', arm: r.arm, kind: r.kind, qty: r.qty })),
    source: 'unavailable' as const,
  };
}

function total(rows: EmployeeRecord[]) {
  return productionTotal(rows.map(r => ({ ...r, product: '', scrap: 0 })));
}
export function employeeDayStats(rows: EmployeeRecord[], date: string, machine = 'Mind') {
  const selected = rows.filter(r => r.date === date && (machine === 'Mind' || machineForArm(r.arm) === machine));
  const named = new Map<string, { name: string; rows: EmployeeRecord[] }>();
  const unassigned = selected.filter(r => !cleanEmployeeName(r.employee));
  for (const row of selected) {
    const name = cleanEmployeeName(row.employee);
    if (!name) continue;
    const key = employeeKey(name);
    const entry = named.get(key) ?? { name, rows: [] };
    entry.rows.push(row);
    named.set(key, entry);
  }
  const workers = [...named]
    .map(([key, person]) => {
      const machines = [...new Set(person.rows.map(r => machineForArm(r.arm)))].sort();
      return {
        key,
        name: person.name,
        ...total(person.rows),
        machines: machines.map(name => {
          const machineRows = person.rows.filter(r => machineForArm(r.arm) === name);
          return {
            name,
            ...total(machineRows),
            arms: [...new Set(machineRows.map(r => r.arm))]
              .sort()
              .map(arm => ({ arm, ...total(machineRows.filter(r => r.arm === arm)) })),
          };
        }),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'hu-HU'));
  return {
    date,
    workers,
    totals: total(selected),
    unassigned: total(unassigned),
    unassignedRows: unassigned.length,
    hasData: selected.length > 0,
  };
}
export type EmployeeDayResult = ReturnType<typeof employeeDayStats> & {
  source: 'history' | 'import' | 'matched-legacy' | 'unavailable';
};
