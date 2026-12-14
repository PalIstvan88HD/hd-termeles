import { arms } from './model';
export type ArmCounts = Record<string, number>;
/** A kar formái, amelyeken a termék már ment: 'Egyenes', 'L alakú' vagy mindkettő. */
export function armShapes(counts: ArmCounts | undefined) {
  return [...new Set(Object.keys(counts ?? {}).map(id => arms.find(a => a.id === id)?.shape ?? ''))]
    .filter(Boolean)
    .sort();
}
/** Karonkénti előfordulás csökkenő sorrendben. */
export const rankedArms = (counts: ArmCounts | undefined) =>
  Object.entries(counts ?? {})
    .filter(([id, n]) => n > 0 && arms.some(a => a.id === id))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** Az automatikus beosztásban használható karok: a ritka (3-nál kevesebb vagy az összes 3%-a alatti) előfordulás
 * elírásnak számít és kimarad. */
export function usableArms(counts: ArmCounts | undefined) {
  const ranked = rankedArms(counts),
    total = ranked.reduce((n, [, c]) => n + c, 0);
  const kept = ranked.filter(([, c]) => c >= Math.max(3, total * 0.03));
  return kept.length ? kept : ranked;
}
/** Alapértelmezett napi öntendő darab karonként: RisingSun 3, Ferry/Orex 7. */
export const defaultDailyQty = (arm: string) => (arms.find(a => a.id === arm)?.machine === 'RisingSun' ? 3 : 7);
