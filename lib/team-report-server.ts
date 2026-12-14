import { budapestToday } from './model';
import history from './history.json';
import employees from './employee-history.json';
import seed from './seed.json';
import { mergeActuals } from './report';
import { buildTeamReport } from './team-report';
import type { State } from './model';
import type { CompactEmployeeRow } from './employees';
export function serverTeamReport(state: State, date?: string) {
  const today = budapestToday(),
    actuals = mergeActuals(history.records, state.imports);
  const latest = actuals
    .filter(r => r.date <= today)
    .map(r => r.date)
    .sort()
    .at(-1);
  return buildTeamReport(
    state,
    actuals,
    employees.records as CompactEmployeeRow[],
    seed.imports.map(b => b.id),
    date ?? latest ?? today,
    date ?? today,
  );
}
