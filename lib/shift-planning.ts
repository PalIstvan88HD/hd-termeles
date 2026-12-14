import { monday, weekDays, type State, type Shift } from './model.ts';
import { employeeKey, cleanEmployeeName } from './employees.ts';
export const shiftDefaultRows = (area: string) => (area === 'Műszakvezető' ? 1 : area === 'Iroda' ? 8 : 2);
export const shiftSections = [
  { area: 'Műszakvezető', label: 'Műszakvezető' },
  { area: 'Ferry', label: 'Gépkezelő · Ferry' },
  { area: 'Orex', label: 'Gépkezelő · Orex' },
  { area: 'RisingSun', label: 'Gépkezelő · RisingSun' },
  { area: 'Raktár', label: 'Raktáros' },
  { area: 'Karbantartás', label: 'Karbantartó' },
  { area: 'Utómunka', label: 'Utómunkás' },
  // irodai és vezetői munkakörök (nem termelés): a szabadság és a betegség itt is vezethető
  { area: 'Iroda', label: 'Iroda és vezetés' },
];
/** Az iroda csak délelőtt dolgozik: délutáni helye nincs (a meglévő délutáni bejegyzések megmaradnak). */
export const morningOnly = (area: string) => area === 'Iroda';
export const shiftRowKey = (week: string, area: string, shift?: string) =>
  week + ':' + area + (shift ? ':' + shift : '');
export function shiftRowsFor(
  state: { shiftRows?: Record<string, number> },
  week: string,
  area: string,
  shift?: string,
) {
  if (shift === 'Délután' && morningOnly(area)) return 0;
  return (
    state.shiftRows?.[shiftRowKey(week, area, shift)] ??
    state.shiftRows?.[shiftRowKey(week, area)] ??
    shiftDefaultRows(area)
  );
}
export function shiftAreas(shifts: Shift[], week: string) {
  return [
    ...shiftSections,
    ...[...new Set(shifts.filter(s => monday(s.date) === week).map(s => s.area))]
      .filter(a => !shiftSections.some(s => s.area === a))
      .map(area => ({ area, label: area })),
  ];
}
export function shiftLayout(
  shifts: Shift[],
  week: string,
  area: string,
  count = shiftDefaultRows(area),
  shift?: string,
) {
  const positions = new Map<string, number>(),
    used = new Map<string, Set<number>>();
  for (const s of shifts.filter(s => monday(s.date) === week && s.area === area && (!shift || s.shift === shift))) {
    const key = s.date + ':' + s.shift,
      set = used.get(key) ?? new Set<number>();
    let row = s.row ?? (s.slot.match(/(\d+)\D*$/) ? Number(s.slot.match(/(\d+)\D*$/)![1]) - 1 : 0);
    row = Math.max(0, row);
    while (set.has(row)) row++;
    set.add(row);
    used.set(key, set);
    positions.set(s.id, row);
  }
  return { positions, count: Math.max(count, ...[...positions.values()].map(n => n + 1), 0) };
}
export function stabilizeShifts(state: State, week: string, area: string, shift?: string): State {
  const layout = shiftLayout(state.shifts, week, area, shiftRowsFor(state, week, area, shift), shift);
  return {
    ...state,
    shifts: state.shifts.map(s => (layout.positions.has(s.id) ? { ...s, row: layout.positions.get(s.id) } : s)),
  };
}
export function validateShiftEdits(next: Shift[], before: Shift[]) {
  const old = new Map(before.map(s => [s.id, s]));
  const business = (s: Shift) =>
    JSON.stringify([s.date, s.shift, s.area, employeeKey(s.name), s.status, s.hours, s.actual, s.moved ?? false]);
  for (const s of next) {
    const prior = old.get(s.id),
      changed = !prior || business(prior) !== business(s);
    if (!changed && (prior?.row === undefined || prior.row === s.row)) continue;
    if (changed) {
      if (!cleanEmployeeName(s.name)) throw Error('Válassz kollégát.');
      if (s.hours < 8 || s.hours > 24) throw Error('A tervezett munkaidő legalább 8, legfeljebb 24 óra.');
      if (next.some(o => o.id !== s.id && o.date === s.date && employeeKey(o.name) === employeeKey(s.name)))
        throw Error(`${s.name} már be van osztva ${s.date} napján. Egy kolléga naponta csak egy helyen szerepelhet.`);
    }
    if (
      s.row !== undefined &&
      next.some(o => o.id !== s.id && o.date === s.date && o.shift === s.shift && o.area === s.area && o.row === s.row)
    )
      throw Error('Ez a munkahely már foglalt.');
  }
}
export function saveShiftDays(state: State, draft: Shift, dates: string[]) {
  const chosen = [...new Set(dates)].sort();
  if (!chosen.length || chosen.some(d => monday(d) !== monday(draft.date)))
    throw Error('Egy héten belül legalább egy napot jelölj ki.');
  const base = stabilizeShifts(state, monday(draft.date), draft.area, draft.shift),
    row = draft.row ?? 0;
  const others = base.shifts.filter(s => s.id !== draft.id);
  let first = true;
  const created = chosen.map(date => {
    const occupied = others.find(
      s => s.date === date && s.shift === draft.shift && s.area === draft.area && s.row === row,
    );
    if (occupied && employeeKey(occupied.name) !== employeeKey(draft.name))
      throw Error(`${date}: a helyen már ${occupied.name} szerepel. Töröld, vagy cseréld át a csempéket.`);
    const id = occupied?.id ?? (first ? draft.id : crypto.randomUUID());
    first = false;
    return {
      ...draft,
      id,
      date,
      row,
      slot: row + 1 + '. hely',
      name: cleanEmployeeName(draft.name),
      actual: date === draft.date ? draft.actual : null,
    };
  });
  const ids = new Set(created.map(s => s.id));
  const next = [...others.filter(s => !ids.has(s.id)), ...created];
  validateShiftEdits(next, state.shifts);
  return {
    ...base,
    shifts: next,
    employees: [...new Set([...state.employees, draft.name].map(cleanEmployeeName).filter(Boolean))],
  };
}
export function moveShift(state: State, id: string, date: string, area: string, shift: string, row: number) {
  const source = state.shifts.find(s => s.id === id);
  if (!source) throw Error('A beosztás már nem található.');
  let base = stabilizeShifts(state, monday(source.date), source.area, source.shift);
  base = stabilizeShifts(base, monday(date), area, shift);
  const from = base.shifts.find(s => s.id === id)!;
  if (from.date === date && from.area === area && from.shift === shift && from.row === row) return state;
  const target = base.shifts.find(s => s.date === date && s.area === area && s.shift === shift && s.row === row);
  const relocate = (s: Shift, to: { date: string; area: string; shift: string; row?: number }) => ({
    ...s,
    ...to,
    hours: Math.max(8, s.hours),
    slot: (to.row ?? 0) + 1 + '. hely',
    moved: true,
    actual: s.date === to.date && s.shift === to.shift ? s.actual : null,
  });
  const next = base.shifts.map(s =>
    s.id === id
      ? relocate(s, { date, area, shift, row })
      : target && s.id === target.id
        ? relocate(s, { date: from.date, area: from.area, shift: from.shift, row: from.row })
        : s,
  );
  validateShiftEdits(next, state.shifts);
  return { ...base, shifts: next };
}
export function changeShiftRow(state: State, week: string, area: string, row: number, remove: boolean, shift?: string) {
  const base = stabilizeShifts(state, week, area, shift),
    layout = shiftLayout(base.shifts, week, area, shiftRowsFor(state, week, area, shift), shift);
  if (remove && (!Number.isInteger(row) || row < 0 || row >= layout.count))
    throw Error('Csak meglévő beosztási hely törölhető.');
  const count = remove ? Math.max(0, layout.count - 1) : layout.count + 1;
  if (count > 50) throw Error('Legfeljebb 50 hely adható meg.');
  const index = remove ? row : row + 1;
  return {
    ...base,
    shiftRows: { ...state.shiftRows, [shiftRowKey(week, area, shift)]: count },
    shifts: base.shifts
      .filter(
        s => !(remove && monday(s.date) === week && s.area === area && (!shift || s.shift === shift) && s.row === row),
      )
      .map(s => {
        if (monday(s.date) !== week || s.area !== area || (shift && s.shift !== shift) || s.row === undefined) return s;
        const r = s.row >= index ? s.row + (remove ? -1 : 1) : s.row;
        return { ...s, row: r, slot: r + 1 + '. hely' };
      }),
  };
}

export function clearShiftWeek(state: State, week: string): State {
  if (!/^20\d\d-\d\d-\d\d$/.test(week) || Number.isNaN(Date.parse(week)) || monday(week) !== week)
    throw Error('Érvénytelen beosztási hét.');
  const dates = new Set(weekDays(week));
  return {
    ...state,
    shifts: state.shifts.filter(s => !dates.has(s.date)),
    shiftRows: Object.fromEntries(Object.entries(state.shiftRows ?? {}).filter(([key]) => !key.startsWith(week + ':'))),
    shiftWorkdays: Object.fromEntries(Object.entries(state.shiftWorkdays ?? {}).filter(([key]) => key !== week)),
  };
}

/**
 * Komplett csapat (több kolléga) áthelyezése másik gépre / munkakörre a kijelölt napokon, a saját műszakjában.
 * `swap`: ha a cél gépen ugyanabban a műszakban mások dolgoznak, ők kerülnek a felszabaduló helyekre (csere);
áthelyezve jelölést kap.„áthelyezve” jelölést kap.
 */
export function moveTeamShifts(
  state: State,
  week: string,
  names: string[],
  fromArea: string,
  toArea: string,
  dates: string[],
  swap = true,
): { state: State; moved: number; swapped: number } {
  if (fromArea === toArea) throw Error('Válassz másik gépet / munkakört.');
  const keys = new Set(names.map(employeeKey));
  if (!keys.size) throw Error('Válassz legalább egy kollégát.');
  let base = state;
  for (const shift of ['Délelőtt', 'Délután']) {
    base = stabilizeShifts(base, week, fromArea, shift);
    base = stabilizeShifts(base, week, toArea, shift);
  }
  const days = new Set(dates.filter(d => monday(d) === week));
  const updates = new Map<string, Shift>();
  let moved = 0,
    swapped = 0;
  // „áthelyezve” (sárga) jelölés csak egyéni áthelyezésnél: a komplett csapat (és a cserében átkerülő csapat)
  // a saját, megszokott beosztásaként jelenik meg; a korábbi kézi jelölés megmarad
  const relocate = (s: Shift, area: string, row: number, single: boolean) => {
    updates.set(s.id, {
      ...s,
      area,
      row,
      slot: row + 1 + '. hely',
      moved: single ? true : s.moved,
      hours: Math.max(8, s.hours),
    });
  };
  for (const date of days)
    for (const shift of ['Délelőtt', 'Délután']) {
      const movers = base.shifts
        .filter(s => s.date === date && s.shift === shift && s.area === fromArea && keys.has(employeeKey(s.name)))
        .sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
      if (!movers.length) continue;
      const occupants = base.shifts
        .filter(s => s.date === date && s.shift === shift && s.area === toArea && !keys.has(employeeKey(s.name)))
        .sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
      const used = (area: string, skip: Set<string>) =>
        new Set(
          base.shifts
            .filter(s => s.date === date && s.shift === shift && s.area === area && !skip.has(s.id))
            .map(s => s.row ?? 0),
        );
      if (swap && occupants.length) {
        // a csapat a cél gép helyeit veszi át, az ott dolgozók a csapat régi helyeire kerülnek
        const targetRows = occupants.map(s => s.row ?? 0),
          sourceRows = movers.map(s => s.row ?? 0);
        const freeTo = used(toArea, new Set(occupants.map(s => s.id))),
          freeFrom = used(fromArea, new Set(movers.map(s => s.id)));
        let extraTo = 0,
          extraFrom = 0;
        movers.forEach((s, i) => {
          let row = targetRows[i];
          if (row === undefined) {
            while (freeTo.has(extraTo) || targetRows.includes(extraTo)) extraTo++;
            row = extraTo++;
          }
          relocate(s, toArea, row, movers.length === 1);
        });
        occupants.forEach((s, i) => {
          let row = sourceRows[i];
          if (row === undefined) {
            while (freeFrom.has(extraFrom) || sourceRows.includes(extraFrom)) extraFrom++;
            row = extraFrom++;
          }
          relocate(s, fromArea, row, occupants.length === 1);
          swapped++;
        });
      } else {
        const taken = used(toArea, new Set());
        let row = 0;
        for (const s of movers) {
          while (taken.has(row)) row++;
          taken.add(row);
          relocate(s, toArea, row, movers.length === 1);
        }
      }
      moved += movers.length;
    }
  if (!moved) throw Error('A kijelölt napokon a kiválasztott kollégák nincsenek ezen a gépen beosztva.');
  const next = base.shifts.map(s => updates.get(s.id) ?? s);
  validateShiftEdits(next, state.shifts);
  // a cél és a forrás helyszám ne csökkenjen a használt helyek alá
  const shiftRows = { ...state.shiftRows };
  for (const area of [fromArea, toArea])
    for (const shift of ['Délelőtt', 'Délután']) {
      const max = Math.max(
        0,
        ...next.filter(s => monday(s.date) === week && s.area === area && s.shift === shift).map(s => (s.row ?? 0) + 1),
      );
      const key = shiftRowKey(week, area, shift);
      if (max > shiftRowsFor(state, week, area, shift)) shiftRows[key] = max;
    }
  return { state: { ...base, shifts: next, shiftRows }, moved, swapped };
}
