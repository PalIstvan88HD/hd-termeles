import { castingDemandResults } from './casting-list';
import { manufacturingDemands, assignWorkGroup, approveWork, cleanKey } from './manufacturing.ts';
import { monday, type Plan, type State } from './model.ts';
import type { CatalogItem } from './catalog.ts';
import { catalogItems } from './catalog.ts';
export type DemandRow = {
  key: string;
  name: string;
  ordered: number;
  ready: number | null;
  semi: number | null;
  kell: number | null;
  skus: string[];
  sourceRow: number;
};
export type OrderSnapshot = {
  mode?: 'munka1';
  selection?: 'igen';
  id: string;
  name: string;
  hash: string;
  importedAt: string;
  stockDate: string;
  planningFrom: string;
  /** A tervezett hét hétfője, amelyhez a lista tartozik (régi importnál a tervfedezet hete). */
  week?: string;
  rows: DemandRow[];
};
export type DemandMapping = { productId: string; productName: string };
export type OrderData = {
  checked?: Record<string, boolean>;
  /** Soronként megadott napi öntendő darab (üres: RisingSun 3, Ferry/Orex 7). */
  dailyQty?: Record<string, number>;
  active: OrderSnapshot | null;
  history: OrderSnapshot[];
  mappings: Record<string, DemandMapping>;
  subtractSemi: boolean;
};
export type DemandResult = {
  row: DemandRow;
  product: CatalogItem | undefined;
  need: number | null;
  planned: number;
  remaining: number | null;
  overplanned: number;
  days: number | null;
  status: 'missing' | 'uncertain' | 'covered' | 'planned' | 'partial' | 'todo';
  plans: Plan[];
  unknownTargets: number;
  unassigned: number;
};
export const orderNameKey = (s: string) => s.normalize('NFC').toLocaleLowerCase('hu').replace(/\s+/g, ' ').trim();
export const demandKey = (name: string) => 'order:' + orderNameKey(name);
export function resolveDemand(row: DemandRow, state: State): CatalogItem | undefined {
  const items = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product'),
    mapping = state.orderData?.mappings[row.key];
  if (mapping) {
    const exact = items.find(p => p.id === mapping.productId);
    if (exact) return exact;
    const named = items.filter(p => orderNameKey(p.name) === orderNameKey(mapping.productName));
    if (named.length === 1) return named[0];
    return undefined;
  }
  const sku = items.filter(p => p.sku && row.skus.length === 1 && p.sku === row.skus[0]);
  if (sku.length === 1) return sku[0];
  const names = items.filter(p => orderNameKey(p.name) === orderNameKey(row.name));
  return names.length === 1 ? names[0] : undefined;
}
export function demandResults(state: State, approvedOnly = false, planningWeek?: string): DemandResult[] {
  if (state.orderData?.active?.mode === 'munka1') return castingDemandResults(state);
  if (state.manufacturing)
    return manufacturingDemands(state, planningWeek)
      .filter(g => g.kind === 'cast' && !g.hidden && (!approvedOnly || g.approved))
      .map(g => ({
        row: {
          key: g.key,
          name: g.name,
          ordered: g.qty,
          ready: g.stock,
          semi: null,
          kell: null,
          skus: g.skus,
          sourceRow: 1,
        },
        product: g.product,
        need: g.need,
        planned: g.planned,
        remaining: g.remaining,
        overplanned: g.overplanned,
        days: g.days,
        status:
          g.need === null
            ? 'missing'
            : g.remaining === null
              ? 'uncertain'
              : g.need === 0
                ? 'covered'
                : g.remaining === 0
                  ? 'planned'
                  : g.planned > 0
                    ? 'partial'
                    : 'todo',
        plans: g.plans,
        unknownTargets: g.unknownTargets,
        unassigned: g.unassigned,
      }));
  const data = state.orderData,
    snapshot = data?.active;
  if (!data || !snapshot) return [];
  const result: DemandResult[] = snapshot.rows.map(row => {
    const valid = row.ready !== null && (!data.subtractSemi || row.semi !== null);
    const need = valid ? Math.max(0, row.ordered - row.ready! - (data.subtractSemi ? row.semi! : 0)) : null;
    return {
      row,
      product: resolveDemand(row, state),
      need,
      planned: 0,
      remaining: need,
      overplanned: 0,
      days: null,
      status: 'todo',
      plans: [],
      unknownTargets: 0,
      unassigned: 0,
    };
  });
  const matches = (r: DemandResult, p: Plan) =>
    r.product
      ? p.productId === r.product.id ||
        (!!r.product.sku && p.sku === r.product.sku) ||
        orderNameKey(p.product) === orderNameKey(r.product.name)
      : orderNameKey(p.product) === orderNameKey(r.row.name);
  for (const p of state.plans) {
    if (p.date < snapshot.planningFrom || p.demandDetached || (planningWeek && monday(p.date) !== planningWeek))
      continue;
    let candidates: DemandResult[];
    if (p.demandKey) {
      candidates = result.filter(r => r.row.key === p.demandKey);
      if (candidates.length === 1 && candidates[0].product && !matches(candidates[0], p)) {
        candidates[0].unassigned++;
        continue;
      }
    } else candidates = result.filter(r => matches(r, p));
    if (candidates.length !== 1) {
      if (candidates.length > 1) for (const r of candidates) r.unassigned++;
      continue;
    }
    const r = candidates[0];
    r.plans.push(p);
    if (p.qty === null) r.unknownTargets++;
    else r.planned += p.qty;
  }
  for (const r of result) {
    r.remaining =
      r.need === null || (r.need > 0 && (r.unknownTargets > 0 || r.unassigned > 0))
        ? null
        : Math.max(0, r.need - r.planned);
    r.overplanned = r.need === null ? 0 : Math.max(0, r.planned - r.need);
    r.days = r.remaining === null ? null : Math.ceil(r.remaining / 7);
    r.status =
      r.need === null
        ? 'missing'
        : r.remaining === null
          ? 'uncertain'
          : r.need === 0
            ? 'covered'
            : r.remaining === 0
              ? 'planned'
              : r.planned > 0
                ? 'partial'
                : 'todo';
  }
  return result;
}
export function importOrderSnapshot(state: State, snapshot: OrderSnapshot): State {
  const old = state.orderData ?? { active: null, history: [], mappings: {}, subtractSemi: false };
  const history = [
    ...(old.active && old.active.hash !== snapshot.hash ? [old.active] : []),
    ...old.history.filter(s => s.hash !== snapshot.hash),
  ]
    .filter((s, i, all) => all.findIndex(x => x.id === s.id) === i)
    .slice(0, 10);
  return { ...state, orderData: { ...old, active: snapshot, history } };
}
export function setDemandMapping(
  state: State,
  key: string,
  product: Pick<CatalogItem, 'id' | 'name'>,
  preservePlanningApproval = false,
): State {
  if (state.manufacturing && key.startsWith('mrp:')) {
    const g = manufacturingDemands(state).find(g => g.key === key);
    if (g) {
      const keep =
        preservePlanningApproval &&
        g.approved &&
        cleanKey(product.name) === cleanKey(g.product?.name ?? g.name) &&
        (!g.product || g.product.id === product.id);
      const next = assignWorkGroup(state, g.skus, { id: g.id, name: g.name, kind: g.kind, productId: product.id });
      return keep ? approveWork(next, g.id, true) : next;
    }
    return state;
  }
  const old = state.orderData ?? { active: null, history: [], mappings: {}, subtractSemi: false };
  return {
    ...state,
    orderData: { ...old, mappings: { ...old.mappings, [key]: { productId: product.id, productName: product.name } } },
  };
}
