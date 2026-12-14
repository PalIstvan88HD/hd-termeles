import { monday, type State } from './model';
import { employeeKey } from './employees';
import {
  setEmployeeProfile,
  profileForGroup,
  validateEmployeeOrganization,
  type ShiftGroup,
  type ShiftGroupRotation,
} from './employee-profiles';
export const defaultShiftGroupRotation: ShiftGroupRotation = { week: '2026-11-16', aShift: 'Délelőtt' };
export function groupShift(
  state: Pick<State, 'shiftGroupRotation'>,
  group: ShiftGroup,
  week: string,
): 'Délelőtt' | 'Délután' {
  if (group === 'C' || group === 'D') return 'Délelőtt';
  const reference = state.shiftGroupRotation ?? defaultShiftGroupRotation,
    odd = Math.abs(Math.round((Date.parse(monday(week)) - Date.parse(reference.week)) / 604800000)) % 2 === 1;
  const morning = (reference.aShift === 'Délelőtt') !== odd;
  return (group === 'A' ? morning : !morning) ? 'Délelőtt' : 'Délután';
}
export function setShiftGroups(
  state: State,
  changes: Record<string, ShiftGroup | ''>,
  rotation: ShiftGroupRotation,
  extra: string[] = [],
) {
  let next: State = { ...state, shiftGroupRotation: { ...rotation } };
  validateEmployeeOrganization(next);
  for (const [name, group] of Object.entries(changes)) {
    const profile = next.employeeProfiles?.[employeeKey(name)];
    if (!profile || profile.shiftCount !== 2)
      throw Error('Műszakcsoport csak mentett kétműszakos kollégához rendelhető: ' + name);
    next = setEmployeeProfile(next, name, { ...profile, shiftGroup: group }, extra);
  }
  return next;
}

export function moveEmployeeGroup(state: State, name: string, group: ShiftGroup | '', extra: string[] = []): State {
  const profile = state.employeeProfiles?.[employeeKey(name)] ?? { role: '', shiftCount: 2 as const };
  if (!['A', 'B', 'C', 'D', ''].includes(group)) throw Error('Ismeretlen műszakcsoport.');
  return setEmployeeProfile(state, name, profileForGroup(profile, group), extra);
}
