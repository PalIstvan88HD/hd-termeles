import { captureOrderSnapshot, type OrderTrendSnapshot } from './order-trends';
import type { State, Plan } from './model.ts';
import { weekDays } from './model';
import { catalogItems, type CatalogItem } from './catalog.ts';
export type WorkKind = 'cast' | 'assembly' | 'purchase' | 'ignore' | 'review';
export type RawDemand = {
  sku: string;
  name: string;
  qty: number;
  row: number;
  order?: string;
  customer?: string;
  orderDate?: string;
  dueDate?: string;
  lineId?: string;
  orderedQty?: number;
  shippedQty?: number | null;
  reportedRemaining?: number | null;
  quantitySource?: 'remaining' | 'ordered-minus-shipped' | 'ordered' | 'manual-reviewed';
  note?: string;
  parentSku?: string;
  parentName?: string;
  missingSku?: boolean;
};
export type DemandFile = {
  format?: 'flat' | 'backlog';
  id: string;
  name: string;
  at: string;
  hash: string;
  rows: RawDemand[];
  /** Rendelés-Excel Munka1 lap: a megszámolt Kész darab név szerint (cleanKey); üres Kész = 0. Ez a készlet a gyártandóhoz. */
  ready?: Record<string, number>;
};
export type StockRow = { sku: string; name: string; qty: number | null; unit?: string; color?: string; group?: string };
export type StockFile = { id: string; name: string; at: string; hash: string; date: string; rows: StockRow[] };
export type WorkGroup = { id: string; name: string; kind: WorkKind; productId?: string };
export type ComponentRecipe = { sku: string; name: string; perUnit: number };
export type WorkNumberField = 'qty' | 'stock' | 'need' | 'planned' | 'remaining';
export type WorkAdjustment = { value: number; baseline?: number };
export type Manufacturing = {
  componentReviewSkus?: string[];
  orderTrendHistory?: OrderTrendSnapshot[];
  adjustments?: Record<string, Partial<Record<WorkNumberField, WorkAdjustment>>>;
  approvals?: Record<string, { signature: string; at: string }>;
  excluded?: Record<string, boolean>;
  recipes: Record<string, ComponentRecipe[]>;
  orders: DemandFile | null;
  components: DemandFile | null;
  stock: StockFile | null;
  groups: WorkGroup[];
  links: Record<string, string>;
  stockLinks: Record<string, string>;
  planningFrom: string;
  grossPlanning: boolean;
  stockSource?: {
    url: 'https://hdrotatechhukft.sharepoint.com/sites/Minsgirnyts-Dabas/Lists/KeszletOsszesito/AllItems.aspx';
    listId: string;
    viewId: string;
  };
  lastImports: { name: string; at: string; type: string; rows: number }[];
};
export const labelKind: Record<WorkKind, string> = {
  cast: 'Öntendő',
  assembly: 'Összeszerelendő',
  purchase: 'Vásárolt tétel',
  ignore: 'Kihagyva',
  review: 'Besorolandó',
};
export const cleanKey = (s: string) =>
  s.replace(/õ/g, 'ő').replace(/û/g, 'ű').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
export const defaultManufacturing = (today: string): Manufacturing => ({
  componentReviewSkus: [],
  orderTrendHistory: [],
  orders: null,
  components: null,
  stock: null,
  groups: [],
  links: {},
  stockLinks: {},
  planningFrom: today,
  grossPlanning: false,
  recipes: {},
  stockSource: {
    url: 'https://hdrotatechhukft.sharepoint.com/sites/Minsgirnyts-Dabas/Lists/KeszletOsszesito/AllItems.aspx',
    listId: '03820cce-19df-444f-abee-aa3fbab43473',
    viewId: '2fb3b2fd-4041-4cc4-ad92-8192f4521339',
  },
  lastImports: [],
});
export const stockKey = (r: Pick<StockRow, 'sku' | 'name'>) =>
  r.sku ? 'sku:' + cleanKey(r.sku) : 'name:' + cleanKey(r.name);
export const sourceKey = (r: Pick<RawDemand, 'sku'>) => cleanKey(r.sku);
export const inferredKind = (sku: string): WorkKind =>
  /^20/.test(sku) ? 'cast' : /^40/.test(sku) ? 'purchase' : /^50/.test(sku) ? 'ignore' : 'review';
export type WorkDemand = {
  manualRemaining: boolean;
  sourceIssue?: string;
  key: string;
  id: string;
  name: string;
  kind: WorkKind;
  product?: CatalogItem;
  skus: string[];
  sources: RawDemand[];
  qty: number;
  stock: number | null;
  stockRows: StockRow[];
  stockIssue: string;
  need: number | null;
  planned: number;
  remaining: number | null;
  unknownTargets: number;
  unassigned: number;
  overplanned: number;
  plans: Plan[];
  days: number | null;
  status: string;
  automatic: boolean;
  hidden: boolean;
  approved: boolean;
  approvalSignature: string;
  actualPlanned: number;
  rawQty: number;
  rawStock: number | null;
};
export function manufacturingDemands(state: State, planningWeek?: string): WorkDemand[] {
  const m = state.manufacturing;
  if (!m) return [];
  const catalog = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const parents = new Set(m.components?.rows.map(r => cleanKey(r.parentSku ?? '')) ?? []);
  // Component quantities are the report's total demand, never a per-unit recipe.
  const totals = new Map<string, number>();
  for (const r of m.orders?.rows ?? []) totals.set(sourceKey(r), (totals.get(sourceKey(r)) ?? 0) + r.qty);
  const explicit = new Set(
    m.orders?.format === 'backlog' ? Object.keys(m.recipes ?? {}).filter(k => m.recipes[k]?.length) : [],
  );
  const components = (m.components?.rows ?? []).filter(
    r =>
      !explicit.has(cleanKey(r.parentSku ?? '')) &&
      !(
        m.orders?.format === 'backlog' &&
        totals.has(cleanKey(r.parentSku ?? '')) &&
        totals.get(cleanKey(r.parentSku ?? '')) === 0
      ),
  );
  const direct = (m.orders?.rows ?? []).filter(
    r => (!parents.has(sourceKey(r)) || explicit.has(sourceKey(r))) && !(m.orders?.format === 'backlog' && r.qty === 0),
  );
  const sources = [
    ...components,
    ...direct.flatMap(r => {
      const recipe = m.recipes?.[sourceKey(r)];
      return recipe?.length
        ? recipe.map(p => ({
            sku: p.sku,
            name: p.name,
            qty: r.qty * p.perUnit,
            row: r.row,
            parentSku: r.sku,
            parentName: r.name,
            order: r.order,
            customer: r.customer,
            orderDate: r.orderDate,
            dueDate: r.dueDate,
            lineId: r.lineId,
            note: 'Kézi alkatrészlista: ' + p.perUnit + ' db / késztermék',
          }))
        : [r];
    }),
  ];
  const groups = new Map<string, WorkDemand>();
  for (const r of sources) {
    const assigned = m.groups.find(g => g.id === m.links[sourceKey(r)]),
      id = assigned?.id ?? 'sku:' + sourceKey(r);
    let v = groups.get(id);
    if (!v) {
      const candidates = catalog.filter(p => p.sku && cleanKey(p.sku) === sourceKey(r));
      const product = assigned?.productId
        ? catalog.find(p => p.id === assigned.productId)
        : candidates.length === 1
          ? candidates[0]
          : undefined;
      v = {
        manualRemaining: false,
        key: 'mrp:' + id,
        id,
        name: assigned?.name ?? r.name,
        kind: assigned?.kind ?? inferredKind(r.sku),
        product,
        skus: [],
        sources: [],
        qty: 0,
        stock: null,
        stockRows: [],
        stockIssue: '',
        need: null,
        planned: 0,
        remaining: null,
        unknownTargets: 0,
        unassigned: 0,
        overplanned: 0,
        plans: [],
        days: null,
        status: 'missing',
        automatic: !assigned,
        hidden: !!m.excluded?.[id],
        approved: false,
        approvalSignature: '',
        actualPlanned: 0,
        rawQty: 0,
        rawStock: null,
      };
      groups.set(id, v);
    }
    if (
      r.parentSku &&
      (m.componentReviewSkus ?? []).includes(cleanKey(r.parentSku)) &&
      !explicit.has(cleanKey(r.parentSku))
    )
      v.sourceIssue =
        'A késztermék nyitott igénye változott. Frissítsd a részalkatrész-exportot, vagy adj meg ellenőrzött db/késztermék alkatrészlistát.';
    v.sources.push(r);
    v.qty += r.qty;
    if (!v.skus.includes(r.sku)) v.skus.push(r.sku);
  }
  const result = [...groups.values()];
  const stockCandidates = new Map<string, WorkDemand[]>();
  for (const stock of m.stock?.rows ?? []) {
    const manual = m.stockLinks[stockKey(stock)];
    const matches = manual
      ? result.filter(g => g.id === manual)
      : result.filter(g =>
          stock.sku
            ? g.skus.some(s => cleanKey(s) === cleanKey(stock.sku)) ||
              (!!g.product?.sku && cleanKey(g.product.sku) === cleanKey(stock.sku))
            : cleanKey(g.name) === cleanKey(stock.name) ||
              (!!g.product && cleanKey(g.product.name) === cleanKey(stock.name)),
        );
    stockCandidates.set(stockKey(stock), matches);
    for (const g of matches) {
      if (matches.length === 1) g.stockRows.push(stock);
      else g.stockIssue = 'A készlet több gyártási sorhoz is illeszkedik.';
    }
  }
  // Munka1 Kész név szerint összesítve: azonos nevű, több cikkszámú tételeknél sorban elosztva (a rendelt db-ig, a maradék az utolsóé)
  const readyOf = new Map<WorkDemand, number>();
  const ready = m.orders?.ready;
  if (ready) {
    const byName = new Map<string, { g: WorkDemand; qty: number }[]>();
    for (const g of result)
      for (const r of g.sources)
        if (!r.parentSku && cleanKey(r.name) in ready) {
          const list = byName.get(cleanKey(r.name)) ?? byName.set(cleanKey(r.name), []).get(cleanKey(r.name))!;
          const hit = list.find(x => x.g === g);
          if (hit) hit.qty += r.qty;
          else list.push({ g, qty: r.qty });
        }
    for (const [k, list] of byName) {
      let left = ready[k];
      list.forEach((x, i) => {
        const take = i === list.length - 1 ? left : Math.min(left, x.qty);
        left -= take;
        readyOf.set(x.g, (readyOf.get(x.g) ?? 0) + take);
      });
    }
  }
  for (const g of result) {
    if (m.stock) {
      if (!g.stockRows.length && !g.stockIssue) g.stockIssue = 'Nincs azonosított SharePoint-készletsor.';
      if (g.stockRows.some(r => r.qty === null || r.qty < 0)) g.stockIssue = 'Hiányzó vagy negatív SharePoint-készlet.';
      if (g.stockRows.some(r => r.unit && !['db', 'darab', 'pcs', 'pc'].includes(cleanKey(r.unit))))
        g.stockIssue = 'A készletsor nem darabban szerepel. Ellenőrizd a mértékegységet.';
      if (!g.stockIssue && g.stockRows.length) g.stock = g.stockRows.reduce((n, r) => n + r.qty!, 0);
    } else g.stockIssue = 'A SharePoint-készlet még nincs betöltve.';
    // a rendelés-Excel Munka1 lapjának Kész oszlopa (megszámolt készlet) elsőbb a SharePoint-készletnél
    if (readyOf.has(g)) {
      g.stock = readyOf.get(g)!;
      g.stockIssue = '';
    }
    g.rawQty = g.qty;
    g.rawStock = g.stock;
    const edit = m.adjustments?.[g.id];
    if (edit?.qty) g.qty = edit.qty.value;
    if (edit?.stock) {
      g.stock = edit.stock.value;
      g.stockIssue = 'Kézzel megadott készlet';
    }
    g.need = edit?.need?.value ?? (m.grossPlanning ? g.qty : g.stock === null ? null : Math.max(0, g.qty - g.stock));
  }
  const plannedDates = planningWeek ? new Set(weekDays(planningWeek)) : null;
  const aliases = (p: Plan) =>
    result.filter(
      g =>
        g.kind === 'cast' &&
        ((p.demandSkus ?? []).some(s => g.skus.some(k => cleanKey(k) === cleanKey(s))) ||
          (!!p.productId && p.productId === g.product?.id) ||
          (!!p.sku && g.skus.some(s => cleanKey(s) === cleanKey(p.sku!))) ||
          cleanKey(p.product) === cleanKey(g.name) ||
          (!!g.product && cleanKey(p.product) === cleanKey(g.product.name))),
    );
  for (const p of state.plans) {
    if (p.demandDetached || p.date < m.planningFrom || (plannedDates && !plannedDates.has(p.date))) continue;
    let matches: WorkDemand[];
    if (p.demandKey?.startsWith('mrp:')) {
      const direct = result.find(g => g.key === p.demandKey);
      matches = direct ? [direct] : aliases(p);
    } else if (p.sku) {
      const link = m.links[cleanKey(p.sku)];
      matches = link ? result.filter(g => g.id === link) : aliases(p);
    } else matches = aliases(p);
    if (matches.length !== 1) {
      if (matches.length > 1) for (const g of matches) g.unassigned++;
      continue;
    }
    const g = matches[0];
    if (g.kind !== 'cast') continue;
    g.plans.push(p);
    if (p.qty === null) g.unknownTargets++;
    else g.planned += p.qty;
  }
  for (const g of result) {
    const edit = m.adjustments?.[g.id];
    g.actualPlanned = g.planned;
    if (edit?.planned)
      g.planned = Math.max(0, edit.planned.value + g.actualPlanned - (edit.planned.baseline ?? g.actualPlanned));
    g.manualRemaining = !!edit?.remaining;
    g.remaining = edit?.remaining
      ? Math.max(0, edit.remaining.value - (g.planned - (edit.remaining.baseline ?? g.planned)))
      : g.sourceIssue
        ? null
        : g.need === null || (g.need > 0 && (g.unknownTargets || g.unassigned))
          ? null
          : Math.max(0, g.need - g.planned);
    g.overplanned = g.need === null ? 0 : Math.max(0, g.planned - g.need);
    g.days = g.remaining === null ? null : Math.ceil(g.remaining / 7);
    const signature = (productId: string) =>
      workSignature(
        JSON.stringify([
          g.id,
          g.name,
          g.kind,
          g.skus.slice().sort(),
          g.rawQty,
          g.rawStock,
          g.stockRows.map(r => [r.sku, r.name, r.qty]).sort(),
          productId,
          m.planningFrom,
          m.stock?.date ?? '',
          m.grossPlanning,
          (['qty', 'stock', 'need', 'planned', 'remaining'] as WorkNumberField[]).map(k => [
            k,
            edit?.[k]?.value ?? null,
            edit?.[k]?.baseline ?? null,
          ]),
          ...(g.sourceIssue ? [g.sourceIssue] : []),
        ]),
      );
    g.approvalSignature = signature(g.product?.id ?? '');
    const previous = m.approvals?.[g.id]?.signature,
      legacyBinding =
        !!g.product?.id.startsWith('legacy:') &&
        cleanKey(g.product.name) === cleanKey(g.name) &&
        previous === signature('');
    g.approved =
      (!g.sourceIssue || g.manualRemaining) &&
      !g.hidden &&
      g.kind === 'cast' &&
      (previous === g.approvalSignature || legacyBinding);
    g.status = g.hidden
      ? 'Törölve'
      : g.sourceIssue && !g.manualRemaining
        ? 'Részalkatrész-lista frissítendő'
        : g.sourceIssue && g.manualRemaining
          ? 'Kézi mennyiség alapján tervezhető'
          : g.remaining === null
            ? 'Adat ellenőrzendő'
            : g.need === 0
              ? 'Készletből fedezett'
              : g.remaining === 0
                ? 'Betervezve'
                : g.planned > 0
                  ? 'Részben betervezve'
                  : g.approved
                    ? 'Jóváhagyva'
                    : 'Jóváhagyásra vár';
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}
export function importManufacturing(
  state: State,
  type: 'orders' | 'components' | 'stock',
  file: DemandFile | StockFile,
  today: string,
  /** rendeléseknél: a trend-pillanatkép időpontja, ha a fájl egy korábbi nap exportja (alapértelmezés: az import ideje) */
  snapshotAt?: string,
): State {
  const m = state.manufacturing ?? defaultManufacturing(today);
  let componentReviewSkus = m.componentReviewSkus ?? [];
  if (type === 'components') componentReviewSkus = [];
  if (type === 'orders' && m.components && (file as DemandFile).format === 'backlog') {
    const sum = (rows: RawDemand[], sku: string) =>
      rows.filter(r => cleanKey(r.sku) === sku).reduce((n, r) => n + r.qty, 0);
    const parents = [...new Set(m.components.rows.map(r => cleanKey(r.parentSku ?? '')).filter(Boolean))];
    componentReviewSkus = [
      ...new Set([
        ...componentReviewSkus,
        ...parents.filter(sku => !m.orders || sum(m.orders.rows, sku) !== sum((file as DemandFile).rows, sku)),
      ]),
    ];
  }
  return {
    ...state,
    manufacturing: {
      ...m,
      componentReviewSkus,
      [type]: file,
      ...(type === 'orders'
        ? {
            orderTrendHistory: captureOrderSnapshot(
              m.orderTrendHistory?.length
                ? m.orderTrendHistory
                : m.orders
                  ? captureOrderSnapshot([], m.orders, today)
                  : [],
              snapshotAt ? { ...(file as DemandFile), at: snapshotAt } : (file as DemandFile),
              today,
            ),
          }
        : {}),
      ...(type === 'stock'
        ? {
            planningFrom: m.planningFrom > (file as StockFile).date ? m.planningFrom : (file as StockFile).date,
            grossPlanning: false,
          }
        : {}),
      lastImports: [{ name: file.name, at: file.at, type, rows: file.rows.length }, ...m.lastImports].slice(0, 12),
    },
  };
}
export function assignWorkGroup(state: State, sourceSkus: string[], group: WorkGroup): State {
  if (!state.manufacturing) throw Error('Előbb tölts fel rendelést vagy részalkatrész-listát.');
  const m = state.manufacturing,
    links = { ...m.links };
  for (const sku of sourceSkus) links[cleanKey(sku)] = group.id;
  return { ...state, manufacturing: { ...m, groups: [...m.groups.filter(g => g.id !== group.id), group], links } };
}
export function splitWorkGroup(state: State, id: string): State {
  const m = state.manufacturing!;
  const removed = m.groups.find(g => g.id === id);
  const keys = Object.entries(m.links)
    .filter(([, v]) => v === id)
    .map(([k]) => k);
  const links = Object.fromEntries(Object.entries(m.links).filter(([, v]) => v !== id));
  const stockLinks = Object.fromEntries(Object.entries(m.stockLinks).filter(([, v]) => v !== id));
  return {
    ...state,
    manufacturing: { ...m, groups: m.groups.filter(g => g.id !== id), links, stockLinks },
    plans: state.plans.map(p =>
      p.demandKey === 'mrp:' + id ? { ...p, demandKey: undefined, demandSkus: p.demandSkus ?? keys } : p,
    ),
  };
}

function workSignature(s: string) {
  let a = 2166136261,
    b = 5381;
  for (const c of s) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.charCodeAt(0);
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
export function setWorkNumber(state: State, id: string, field: WorkNumberField, value: number | null): State {
  if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > 10000000))
    throw Error('0 és 10 000 000 közötti egész darabszámot adj meg.');
  const m = state.manufacturing;
  if (!m) throw Error('Nincs gyártási lista.');
  const g = manufacturingDemands(state).find(g => g.id === id);
  if (!g) throw Error('Ismeretlen gyártási sor.');
  const fields = { ...m.adjustments?.[id] };
  if (value === null) delete fields[field];
  else
    fields[field] = {
      value,
      ...(field === 'planned' ? { baseline: g.actualPlanned } : field === 'remaining' ? { baseline: g.planned } : {}),
    };
  const approvals = { ...m.approvals };
  delete approvals[id];
  return { ...state, manufacturing: { ...m, adjustments: { ...m.adjustments, [id]: fields }, approvals } };
}
export function approveWork(state: State, id: string, approved: boolean): State {
  const m = state.manufacturing;
  if (!m) throw Error('Nincs gyártási lista.');
  const g = manufacturingDemands(state).find(g => g.id === id);
  if (approved) {
    if (!g) throw Error('A gyártási sor már nem található.');
    if (g.hidden) throw Error('Előbb állítsd vissza a törölt gyártási sort.');
    if (g.kind !== 'cast') throw Error('Előbb sorold a tételt az öntendő termékek közé.');
    if (g.remaining === null)
      throw Error(
        g.sourceIssue
          ? 'A részalkatrész-adatok frissítendők. Az átadáshoz adj meg kézzel ellenőrzött tervezendő darabszámot.'
          : 'A hiány nem számítható biztosan. Ellenőrizd a készletet, vagy adj meg kézi tervezendő darabszámot.',
      );
  }
  const approvals = { ...m.approvals };
  if (approved) approvals[id] = { signature: g!.approvalSignature, at: new Date().toISOString() };
  else delete approvals[id];
  return { ...state, manufacturing: { ...m, approvals } };
}
export function excludeWork(state: State, id: string, excluded: boolean): State {
  const m = state.manufacturing;
  if (!m) throw Error('Nincs gyártási lista.');
  const approvals = { ...m.approvals };
  delete approvals[id];
  return { ...state, manufacturing: { ...m, excluded: { ...m.excluded, [id]: excluded }, approvals } };
}

export function resetManufacturing(state: State, today: string): State {
  return {
    ...state,
    manufacturing: {
      ...defaultManufacturing(today),
      orderTrendHistory: state.manufacturing?.orders
        ? captureOrderSnapshot(state.manufacturing.orderTrendHistory ?? [], state.manufacturing.orders, today)
        : (state.manufacturing?.orderTrendHistory ?? []),
      adjustments: {},
      approvals: {},
      excluded: {},
    },
    orderData: { active: null, history: [], mappings: {}, subtractSemi: false },
    plans: state.plans.map(({ demandKey, demandSkus, ...p }) => ({ ...p, demandDetached: true })),
  };
}
