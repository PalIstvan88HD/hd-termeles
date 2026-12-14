// Éves szabadság- és betegszabadság-keret a Munka Törvénykönyve szerint (Mt. 116–121., 126. §).
// Minden év január 1-jén újraindul; a kézzel megadott keret (Alap) felülírja a számítottat.
import type { EmployeeProfile } from './employee-profiles';
import { employeeKey } from './employees';

/** Mt. 117. §: életkor szerinti pótszabadság (a betöltés évében jár). */
const AGE_STEPS: [number, number][] = [
  [45, 10],
  [43, 9],
  [41, 8],
  [39, 7],
  [37, 6],
  [35, 5],
  [33, 4],
  [31, 3],
  [28, 2],
  [25, 1],
];
export const BASE_LEAVE = 20;
export const SICK_LEAVE = 15;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Mt. 121. §: évközi belépésnél időarányos; a fél nap vagy annál több egész napnak számít. */
export function prorate(days: number, joined: string | undefined, year: string) {
  if (!joined || !/^\d{4}-\d{2}-\d{2}$/.test(joined) || joined.slice(0, 4) !== year) return days;
  const y = Number(year),
    start = Date.UTC(y, Number(joined.slice(5, 7)) - 1, Number(joined.slice(8)));
  const remaining = Math.round((Date.UTC(y + 1, 0, 1) - start) / 86400000),
    total = isLeap(y) ? 366 : 365;
  return Math.max(0, Math.floor((days * remaining) / total + 0.5));
}
/** A gyermekek utáni pótszabadság (Mt. 118. §): 1 → 2, 2 → 4, több → 7 nap; fogyatékos gyermekenként +2. */
export function childLeave(p: Pick<EmployeeProfile, 'children' | 'disabledChildren' | 'hr'>) {
  const n = p.children ?? null;
  if (n === null) {
    // régi adat: a személyzeti tábla „Pótszabadság gyermek után” oszlopa (napok)
    const v = Number(String(p.hr?.['Pótszabadság gyermek után'] ?? '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0]);
    return Number.isFinite(v) ? v : 0;
  }
  return (n >= 3 ? 7 : n * 2) + 2 * (p.disabledChildren ?? 0);
}
export type LeaveCalc = { days: number; base: number; age: number | null; ageExtra: number; child: number; young: number; extra: number; prorated: boolean };
/** A törvényi éves szabadság (plusz szabadság nélkül), időarányosítva a belépés évében. */
export function statutoryLeave(p: Partial<EmployeeProfile>, year: string): LeaveCalc {
  const by = /^\d{4}-/.test(p.birthday ?? '') ? Number(p.birthday!.slice(0, 4)) : null;
  const age = by === null ? null : Number(year) - by;
  const ageExtra = age === null ? 0 : (AGE_STEPS.find(([a]) => age >= a)?.[1] ?? 0);
  // Mt. 117. § (2): fiatal munkavállaló, a 18. év betöltésének évéig
  const young = age !== null && age <= 18 ? 5 : 0;
  const child = childLeave(p);
  const full = BASE_LEAVE + ageExtra + young + child;
  const days = prorate(full, p.joined, year);
  return { days, base: BASE_LEAVE, age, ageExtra, child, young, extra: p.extraLeave?.[year]?.days ?? 0, prorated: days !== full };
}
/** Tényleges keret: kézi (ha van) vagy törvényi, plusz a kolléga adatlapján megadott plusz szabadság. */
export function effectiveLeave(p: Partial<EmployeeProfile> | undefined, year: string, manual: number | undefined) {
  const c = statutoryLeave(p ?? {}, year);
  return (manual ?? c.days) + c.extra;
}
export function effectiveSick(p: Partial<EmployeeProfile> | undefined, year: string, manual: number | undefined) {
  return manual ?? prorate(SICK_LEAVE, p?.joined, year);
}
/** Kollégánként a tényleges szabadság- (és beteg-) keret az évre. */
export function allowancesFor(
  names: string[],
  profiles: Record<string, Partial<EmployeeProfile>> | undefined,
  year: string,
  manual: Record<string, number>,
  kind: 'leave' | 'sick' = 'leave',
) {
  const out: Record<string, number> = {};
  for (const n of names) {
    const p = profiles?.[employeeKey(n)];
    out[n] = kind === 'leave' ? effectiveLeave(p, year, manual[n]) : effectiveSick(p, year, manual[n]);
  }
  return out;
}
