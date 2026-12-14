import { monday, type State, type Plan } from './model';
import { catalogItems, type CatalogItem } from './catalog';
import type { OrderSnapshot, DemandResult } from './orders';
export const castingNameKey = (s: string) =>
  s.replace(/õ/g, 'ő').replace(/û/g, 'ű').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
export const castingKey = (name: string, occurrence = 1) => 'casting:' + castingNameKey(name) + '|' + occurrence;
export function validCastingRows(rows: OrderSnapshot['rows']) {
  const counts = new Map<string, number>();
  return rows.every(r => {
    const name = castingNameKey(r.name),
      prefix = 'casting:' + name + '|',
      suffix = r.key.startsWith(prefix) ? r.key.slice(prefix.length) : '',
      occurrence = Number(suffix);
    if (!/^[1-9]\d*$/.test(suffix) || !Number.isSafeInteger(occurrence) || occurrence <= (counts.get(name) ?? 0))
      return false;
    counts.set(name, occurrence);
    return r.kell !== null;
  });
}
/** A lista hete: importkor a tervezett hét; címke nélkül a tervfedezet hete, péntek–vasárnapi importnál a következő hét. */
export function castingListWeek(s: OrderSnapshot) {
  if (s.week) return s.week;
  const start = monday(s.planningFrom),
    weekday = (new Date(s.planningFrom + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return weekday >= 4
    ? monday(new Date(Date.parse(start + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10))
    : start;
}
/** Az adott héthez tartozó jóváhagyott lista (új hét: üres, új importra vár). */
export const castingListFor = (state: State, week: string) => {
  const a = state.orderData?.active;
  return a?.mode === 'munka1' && castingListWeek(a) === week ? a : null;
};
/** A jóváhagyott lista törlése: az aktív lista az előzmények közé kerül, a jelölések törlődnek. */
export function clearCastingList(state: State): State {
  const old = state.orderData;
  if (!old?.active) return state;
  return {
    ...state,
    orderData: {
      ...old,
      active: null,
      checked: {},
      dailyQty: {},
      history: [old.active, ...old.history.filter(s => s.hash !== old.active!.hash)].slice(0, 10),
    },
  };
}
export function importCastingList(state: State, snapshot: OrderSnapshot): State {
  if (snapshot.mode !== 'munka1') throw Error('Munka1 gyártási lista szükséges.');
  const old = state.orderData ?? { active: null, history: [], mappings: {}, subtractSemi: false };
  return {
    ...state,
    orderData: {
      ...old,
      subtractSemi: false,
      active: snapshot,
      history: [
        ...(old.active && old.active.hash !== snapshot.hash ? [old.active] : []),
        ...old.history.filter(s => s.hash !== snapshot.hash),
      ].slice(0, 10),
    },
  };
}
/** Read the sheet's Kell verbatim. Stocks and the old manufacturing calculations never alter it. */
export function castingDemandResults(state: State): DemandResult[] {
  const snapshot = state.orderData?.active;
  if (snapshot?.mode !== 'munka1') return [];
  const catalog = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product'),
    ids = new Map(catalog.map(p => [p.id, p])),
    names = new Map<string, CatalogItem[]>(),
    skus = new Map<string, CatalogItem[]>();
  for (const p of catalog) {
    const name = castingNameKey(p.name);
    names.set(name, [...(names.get(name) ?? []), p]);
    if (p.sku) {
      const sku = castingNameKey(p.sku);
      skus.set(sku, [...(skus.get(sku) ?? []), p]);
    }
  }
  const one = (list: CatalogItem[] | undefined) => (list?.length === 1 ? list[0] : undefined);
  const results: DemandResult[] = snapshot.rows.map(row => {
    const mapping = state.orderData?.mappings[row.key],
      product = mapping
        ? (ids.get(mapping.productId) ?? one(names.get(castingNameKey(mapping.productName))))
        : row.skus.length === 1
          ? (one(skus.get(castingNameKey(row.skus[0]))) ?? one(names.get(castingNameKey(row.name))))
          : one(names.get(castingNameKey(row.name)));
    return {
      row,
      product,
      need: row.kell === null ? null : Math.max(0, row.kell),
      planned: 0,
      remaining: row.kell === null ? null : Math.max(0, row.kell),
      overplanned: 0,
      days: null,
      status: 'todo',
      plans: [],
      unknownTargets: 0,
      unassigned: 0,
    };
  });
  const byKey = new Map(results.map(r => [r.row.key, r])),
    byName = new Map<string, Set<DemandResult>>(),
    byId = new Map<string, Set<DemandResult>>(),
    bySku = new Map<string, Set<DemandResult>>();
  const add = (map: Map<string, Set<DemandResult>>, key: string, r: DemandResult) => {
    if (!key) return;
    const set = map.get(key) ?? new Set();
    set.add(r);
    map.set(key, set);
  };
  for (const r of results) {
    add(byName, castingNameKey(r.row.name), r);
    if (r.product) {
      add(byId, r.product.id, r);
      add(byName, castingNameKey(r.product.name), r);
      add(bySku, castingNameKey(r.product.sku), r);
    }
    for (const sku of r.row.skus) add(bySku, castingNameKey(sku), r);
  }
  for (const p of state.plans) {
    if (p.date < snapshot.planningFrom || p.demandDetached) continue;
    let matches: Set<DemandResult>;
    const direct = p.demandKey ? byKey.get(p.demandKey) : undefined;
    if (direct) matches = new Set([direct]);
    else if (p.demandKey?.startsWith('casting:')) continue;
    else {
      matches = new Set([
        ...(p.productId ? (byId.get(p.productId) ?? []) : []),
        ...(byName.get(castingNameKey(p.product)) ?? []),
        ...[p.sku, ...(p.demandSkus ?? [])].flatMap(sku => (sku ? [...(bySku.get(castingNameKey(sku)) ?? [])] : [])),
      ]);
    }
    if (matches.size !== 1) {
      if (matches.size > 1) for (const r of matches) r.unassigned++;
      continue;
    }
    const r = [...matches][0];
    r.plans.push(p);
    if (p.qty === null) r.unknownTargets++;
    else r.planned += p.qty;
  }
  for (const r of results) {
    r.remaining = r.need === null || r.unknownTargets > 0 || r.unassigned > 0 ? null : Math.max(0, r.need - r.planned);
    r.overplanned = r.need === null ? 0 : Math.max(0, r.planned - r.need);
    r.days = r.remaining === null ? null : Math.ceil(r.remaining / 7);
    r.status =
      r.remaining === null
        ? 'uncertain'
        : r.need === 0
          ? 'covered'
          : r.remaining === 0
            ? 'planned'
            : r.planned > 0
              ? 'partial'
              : 'todo';
  }
  return results;
}
export const castingWeekQuantity = (plans: Plan[], week: string) =>
  plans.filter(p => monday(p.date) === week).reduce((n, p) => n + (p.qty ?? 0), 0);

export function setCastingChecked(state: State, key: string, checked: boolean): State {
  const data = state.orderData;
  if (data?.active?.mode !== 'munka1' || !data.active.rows.some(r => r.key === key))
    throw Error('A termék már nem szerepel az aktuális gyártási listán.');
  return { ...state, orderData: { ...data, checked: { ...data.checked, [key]: checked } } };
}
