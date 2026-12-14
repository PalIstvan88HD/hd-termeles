import { Users } from 'lucide-react';
import { activeEmployees } from '../lib/employee-directory';
import { employeeKey } from '../lib/employees';
import { employeeShiftGroup, shiftGroups } from '../lib/employee-profiles';
import type { State } from '../lib/model';
// a Műszak és személyzet almenüi
const GROUPS_PAGE = 'groups',
  PEOPLE_PAGE = 'people';
const groupColor: Record<string, string> = { A: '#33a780', B: '#9474cc', C: '#dba534', D: '#d0668a', '': '#7e9daf' };
/** Kompakt létszámkártya: összesen, műszakcsoport-sáv és munkakör-chipek. */
export default function WorkforceCards({
  data,
  extra = [],
  onOpen,
}: {
  data: State;
  extra?: string[];
  /** Törzsadatok oldal megnyitása a címe alapján. */
  onOpen?: (page: string) => void;
}) {
  const people = activeEmployees(data, extra),
    roles = new Map<string, number>();
  for (const name of people) {
    const role = data.employeeProfiles?.[employeeKey(name)]?.role || 'Nincs munkakör';
    roles.set(role, (roles.get(role) ?? 0) + 1);
  }
  const groups = [...shiftGroups, ''].map(g => ({
    g,
    n: people.filter(n => employeeShiftGroup(data.employeeProfiles?.[employeeKey(n)]) === g).length,
  }));
  return (
    <div className="workforce-compact">
      <button
        type="button"
        className="workforce-total"
        disabled={!onOpen}
        onClick={() => onOpen?.(GROUPS_PAGE)}
        title="Műszakok összeállítása"
      >
        <span className="workforce-total-icon">
          <Users size={20} />
        </span>
        <span>
          <strong>{people.length}</strong> <small>aktív kolléga</small>
        </span>
      </button>
      <div className="workforce-groups">
        <div className="workforce-groups-bar" role="img" aria-label="Kollégák műszakcsoportonként">
          {groups
            .filter(x => x.n > 0)
            .map(x => (
              <i
                key={x.g || 'none'}
                style={{ flexGrow: x.n, background: groupColor[x.g] }}
                title={(x.g ? x.g + ' műszak' : 'Csoport nélkül') + ': ' + x.n + ' fő'}
              />
            ))}
        </div>
        <div className="workforce-groups-legend">
          {groups.map(x => (
            <span key={x.g || 'none'}>
              <i style={{ background: groupColor[x.g] }} />
              {x.g ? x.g + ' műszak' : 'Csoport nélkül'} <b>{x.n}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="workforce-roles">
        {[...roles]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'hu'))
          .map(([role, count]) => (
            <button
              key={role}
              type="button"
              className="workforce-role"
              disabled={!onOpen}
              onClick={() => onOpen?.(PEOPLE_PAGE)}
              title="Dolgozók és munkakörök"
            >
              <b>{count}</b>
              <span>{role}</span>
            </button>
          ))}
      </div>
    </div>
  );
}
