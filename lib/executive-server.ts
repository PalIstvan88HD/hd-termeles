// Szerveroldali összeállítás a vezetői összefoglalóhoz (a /api/reports/executive és az üzemi TV közösen használja).
import history from './history.json';
import products from './product-history.json';
import employees from './employee-history.json';
import seed from './seed.json';
import { mergeActuals } from './report';
import { employeeRange, productRange } from './toplists';
import { buildExecutiveReport, executiveDataStart } from './executive-report';
import type { Actual, State } from './model';
import type { CompactEmployeeRow } from './employees';

export function serverExecutive(state: State, from: string, to: string, machine = 'Mind') {
  const seedIds = seed.imports.map(b => b.id),
    start = executiveDataStart(from, to),
    base = (employees.records as CompactEmployeeRow[])
      .filter(r => r[0] >= start && r[0] <= to)
      .map(([date, employee, arm, kind, qty]) => ({ date, employee, arm, kind, qty }));
  return buildExecutiveReport({
    state,
    actuals: serverActuals(state),
    products: productRange((products as { records: Actual[] }).records, state.imports, start, to, seedIds),
    employees: employeeRange(base, state.imports, start, to, seedIds),
    from,
    to,
    machine,
  });
}
export function serverActuals(state: State) {
  return mergeActuals((history as { records: Actual[] }).records, state.imports);
}
/** Az utolsó adatnap előtti teljes naptári hónap (pl. november 5-i adatnál: október 1–31.). */
export function lastFullMonth(actuals: Actual[]) {
  const latest = actuals.reduce((v, r) => (r.date > v ? r.date : v), '');
  if (!latest) return null;
  const y = Number(latest.slice(0, 4)),
    m = Number(latest.slice(5, 7)) - 1,
    iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
}
