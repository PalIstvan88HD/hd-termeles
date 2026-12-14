import type { State } from './model.ts';
/** off: a statisztikából kihagyott (nem kipipált) alapanyag sora. */
export type MaterialRecord = { date: string; sku: string; group: string; kg: number; off?: true };
export type MaterialBatch = {
  id: string;
  name: string;
  /** a betöltés ideje */
  at: string;
  /** az export (fájl) ideje: ugyanarra a napra mindig a legfrissebb export adata számít */
  exportedAt?: string;
  hash: string;
  from: string;
  to: string;
  sourceRows: number;
  materialRows: number;
  excludedRows: number;
  /** cikkszám → megnevezés (a választólistához) */
  names?: Record<string, string>;
  records: MaterialRecord[];
};
// exportidő nélküli (régi) betöltés a legrégebbinek számít; köztük a betöltési sorrend dönt
const exportTime = (b: MaterialBatch) => b.exportedAt ?? '';
/** Exportidő szerinti sorrend (régebbi elöl); azonos időnél a később betöltött a frissebb. */
export function orderedMaterialBatches(batches: MaterialBatch[]) {
  return batches
    .map((b, i) => ({ b, i }))
    .sort((x, y) => exportTime(x.b).localeCompare(exportTime(y.b)) || x.i - y.i)
    .map(x => x.b);
}
/**
 * Napi szintű összefésülés duplázás nélkül: egy napra annak az exportnak a sorai számítanak, amelyik a napot
 * lefedi és a legfrissebb (exportidő szerint). A ki nem pipált alapanyagok (off) kimaradnak.
 */
export function mergeMaterials(batches: MaterialBatch[], includeOff = false) {
  const list = orderedMaterialBatches(batches);
  return list.flatMap((b, i) =>
    b.records.filter(
      r => (includeOff || !r.off) && !list.slice(i + 1).some(newer => r.date >= newer.from && r.date <= newer.to),
    ),
  );
}
/** Az alapanyag-exportokkal lefedett napok a megadott időszakon belül. */
export function materialCoveredDates(batches: MaterialBatch[], from: string, to: string) {
  const out = new Set<string>();
  for (const b of batches) {
    const start = b.from > from ? b.from : from,
      end = b.to < to ? b.to : to;
    for (let d = start; d <= end; ) {
      out.add(d);
      const n = new Date(d + 'T12:00:00Z');
      n.setUTCDate(n.getUTCDate() + 1);
      d = n.toISOString().slice(0, 10);
    }
  }
  return out;
}
export function materialTotal(batches: MaterialBatch[], from: string, to: string) {
  const selected = mergeMaterials(batches).filter(r => r.date >= from && r.date <= to),
    start = Date.parse(from),
    end = Date.parse(to),
    day = 86400000;
  const days = Number.isFinite(start) && Number.isFinite(end) && start <= end ? Math.floor((end - start) / day) + 1 : 0;
  const ranges = days
    ? batches
        .map(b => ({ from: Math.max(start, Date.parse(b.from)), to: Math.min(end, Date.parse(b.to)) }))
        .filter(r => Number.isFinite(r.from) && Number.isFinite(r.to) && r.from <= r.to)
        .sort((a, b) => a.from - b.from)
    : [];
  let coveredDays = 0,
    left: number | null = null,
    right = 0;
  for (const range of ranges) {
    if (left === null) {
      left = range.from;
      right = range.to;
    } else if (range.from <= right + day) right = Math.max(right, range.to);
    else {
      coveredDays += Math.floor((right - left) / day) + 1;
      left = range.from;
      right = range.to;
    }
  }
  if (left !== null) coveredDays += Math.floor((right - left) / day) + 1;
  return {
    kg: selected.reduce((n, r) => n + r.kg, 0),
    hasData: coveredDays > 0,
    coveredDays,
    days,
    partial: coveredDays > 0 && coveredDays < days,
  };
}
/** A választólista szerint beállítja a sorok off jelzőjét (alapértelmezés: amit az importáló alapanyagnak ismert fel). */
export function applyMaterialSelection(batch: MaterialBatch, selection: Record<string, boolean> = {}): MaterialBatch {
  if (!Object.keys(selection).length) return batch;
  return {
    ...batch,
    records: batch.records.map(r => {
      const on = selection[r.sku];
      if (on === undefined) return r;
      const { off: _off, ...rest } = r;
      return on ? rest : { ...rest, off: true as const };
    }),
  };
}
export class MaterialImportSkipped extends Error {}
/**
 * Új export felvétele. Ugyanaz a fájl (hash) nem kerül be kétszer. Ha az időszakot egy frissebb export már teljesen
 * lefedi, a régebbi exportot nem vesszük fel; a régebbi, teljesen lefedett exportok törlődnek.
 */
export function addMaterialBatch(state: State, input: MaterialBatch): State {
  const old = state.materialImports ?? [],
    batch = applyMaterialSelection(input, state.materialSelection);
  const same = old.find(b => b.hash === batch.hash && b.from === batch.from && b.to === batch.to);
  if (same) {
    // korábbi (exportidő nélküli) betöltés: csak az exportidőt pótoljuk, hogy a sorrend helyes legyen
    if (!same.exportedAt && batch.exportedAt)
      return { ...state, materialImports: old.map(b => (b === same ? { ...b, exportedAt: batch.exportedAt } : b)) };
    throw new MaterialImportSkipped(`Ez a fájl már be van töltve (${same.name}), nem duplázom.`);
  }
  const newer = old.find(
    b => b.from <= batch.from && b.to >= batch.to && exportTime(b).localeCompare(exportTime(batch)) > 0,
  );
  if (newer)
    throw new MaterialImportSkipped(
      `Erre az időszakra már frissebb export van betöltve (${newer.name}), ezért ezt a régebbit kihagytam.`,
    );
  return {
    ...state,
    materialImports: [
      ...old.filter(b => !(batch.from <= b.from && batch.to >= b.to && exportTime(b) <= exportTime(batch))),
      batch,
    ],
  };
}
export type MaterialChoice = { sku: string; name: string; group: string; kg: number; on: boolean; auto: boolean };
/** Minden exportban látott alapanyag (a választólistához), a statisztikába vett mennyiséggel. */
export function materialCatalog(state: Pick<State, 'materialImports' | 'materialSelection'>): MaterialChoice[] {
  const map = new Map<string, MaterialChoice>(),
    batches = state.materialImports ?? [];
  for (const b of batches)
    for (const r of b.records) {
      const v = map.get(r.sku) ?? {
        sku: r.sku,
        name: b.names?.[r.sku] ?? r.group,
        group: r.group,
        kg: 0,
        on: !r.off,
        auto: !r.off,
      };
      map.set(r.sku, v);
    }
  for (const r of mergeMaterials(batches, true)) {
    const v = map.get(r.sku);
    if (v) v.kg += r.kg;
  }
  for (const v of map.values()) {
    const chosen = state.materialSelection?.[v.sku];
    if (chosen !== undefined) v.on = chosen;
  }
  return [...map.values()].sort(
    (a, b) => Number(b.on) - Number(a.on) || a.group.localeCompare(b.group, 'hu') || b.kg - a.kg,
  );
}
/** Egy alapanyag be- vagy kipipálása: a meglévő importok sorai is azonnal követik (statisztika újraszámolódik). */
export function setMaterialSelection(state: State, sku: string, on: boolean): State {
  const selection = { ...state.materialSelection, [sku]: on };
  return {
    ...state,
    materialSelection: selection,
    materialImports: (state.materialImports ?? []).map(b => applyMaterialSelection(b, { [sku]: on })),
  };
}
