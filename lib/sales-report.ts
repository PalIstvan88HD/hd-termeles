import { inventoryUnit } from './material-stock';
import { arms, dateAdd, type Actual, type Plan, type State } from './model';
import { catalogItems } from './catalog';
import { cleanKey, manufacturingDemands, labelKind, type WorkDemand } from './manufacturing';
import { resolveDemand } from './orders';
import { productionForecast, addMonths } from './production-forecast';
import { validReportRange } from './report';
import { isOperationName } from './product-classification';
import { bestSalesMatches, isSalesAccessory, salesProductName } from './sales-product-match';

export type SalesRow = {
  id: string;
  name: string;
  skus: string[];
  productionSkus: string[];
  kind: string;
  ordered: number | null;
  open: number;
  stock: number | null;
  produced: number | null;
  planned: number | null;
  estimate: number | null;
  low: number | null;
  high: number | null;
  surplus: number | null;
  /** várható éves növekedés %-ban az elmúlt évek gyártása alapján (null: kevés előzmény) */
  growth?: number | null;
  unknownPlans: number;
  lastProduction: string | null;
  note: string;
};
export type SalesReport = {
  asOf: string;
  from: string;
  to: string;
  forecastFrom: string;
  until: string;
  lastActual: string | null;
  stockDate: string | null;
  orderSource: string;
  orderAt: string | null;
  rows: SalesRow[];
  production: SalesRow[];
  warnings: string[];
};
type Input = {
  id: string;
  name: string;
  skus: string[];
  names: string[];
  matchSkus?: string[];
  stockKeys?: string[];
  productId?: string;
  kind: string;
  ordered: number | null;
  open: number;
  stock: number | null;
  commitment: number;
  group?: WorkDemand;
  notes: string[];
};
const sum = (rows: Actual[]) => rows.reduce((n, r) => n + r.qty, 0);
const monthEnd = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
const key = (s: string) => cleanKey(s);
function stockFor(state: State, sku: string, name: string) {
  const rows = (state.manufacturing?.stock?.rows ?? []).filter(r => !isSalesAccessory(r.name));
  const identity = { name, skus: sku ? [sku] : [] },
    body = sku.startsWith('3')
      ? bestSalesMatches(
          identity,
          rows.filter(r => r.sku.startsWith('2')),
          r => ({ name: r.name, skus: [r.sku] }),
        )
      : [];
  const found = body.length
    ? body
    : bestSalesMatches(identity, rows, r => ({ name: r.name, skus: r.sku ? [r.sku] : [] }));
  const stockKeys = [...new Set(found.map(r => (r.sku ? 'sku:' + key(r.sku) : 'name:' + salesProductName(r.name))))];
  const valid =
    found.length &&
    stockKeys.length === 1 &&
    found.every(r => r.qty !== null && r.qty >= 0 && (!r.unit || inventoryUnit(r.unit) === 'db'));
  return {
    qty: valid ? found.reduce((n, r) => n + r.qty!, 0) : null,
    stockKeys,
    names: found.map(r => r.name),
    skus: found.map(r => r.sku),
    note:
      stockKeys.length > 1
        ? 'Több hasonló készlettétel; a készlet összerendelése nem egyértelmű.'
        : body.length
          ? `Testkészlet: ${found[0].name} (${found[0].sku}). Ez gyártási test, nem fedéllel és tömítéssel szerelt készáru.`
          : '',
  };
}
function inputFromGroup(g: WorkDemand): Input {
  return {
    id: g.key,
    name: g.name,
    skus: g.skus,
    names: [g.name, g.product?.name ?? '', ...g.sources.map(r => r.name)],
    productId: g.product?.id,
    kind: labelKind[g.kind],
    ordered: null,
    open: g.qty,
    stock: g.stock,
    commitment: g.qty,
    group: g,
    notes: [
      g.hidden ? 'A Gyártandó listában elrejtett tétel.' : '',
      g.sourceIssue ?? '',
      g.stockIssue,
      g.approved ? 'Jóváhagyott gyártási igény.' : 'Gyártási igény: ' + g.status,
    ].filter(Boolean),
  };
}
function orderedInputs(state: State, groups: WorkDemand[]): Input[] {
  const items = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const result = new Map<string, Input>();
  if (state.manufacturing?.orders) {
    const m = state.manufacturing;
    for (const row of m.orders!.rows) {
      if (isSalesAccessory(row.name)) continue;
      const identity = { name: row.name, skus: [row.sku] },
        bodies = row.sku.startsWith('3')
          ? bestSalesMatches(
              identity,
              groups.filter(g => g.skus.some(s => s.startsWith('2'))),
              g => ({ name: g.name, skus: g.skus }),
            )
          : [];
      const candidates = bodies.length
          ? bodies
          : bestSalesMatches(identity, groups, g => ({ name: g.name, skus: g.skus })),
        group = candidates.length === 1 ? candidates[0] : undefined;
      const stock = stockFor(state, row.sku, row.name);
      const products = items.filter(p => row.sku && key(p.sku) === key(row.sku)),
        product = group?.product ?? (products.length === 1 ? products[0] : undefined);
      const id = row.sku.startsWith('3')
        ? 'sales:' + key(row.sku)
        : (group?.key ?? (row.sku ? 'sku:' + key(row.sku) : 'name:' + key(row.name)));
      let item = result.get(id);
      if (!item) {
        item = {
          id,
          name: row.sku.startsWith('3') ? row.name : (group?.name ?? row.name),
          skus: [],
          matchSkus: [...(group?.skus ?? []), ...stock.skus],
          stockKeys: stock.stockKeys,
          names: [...(group ? inputFromGroup(group).names : []), product?.name ?? '', ...stock.names],
          productId: product?.id,
          kind: group ? labelKind[group.kind] : 'Késztermék / külön tétel',
          ordered: 0,
          open: 0,
          stock:
            row.sku.startsWith('3') && stock.skus.some(s => s.startsWith('2'))
              ? stock.qty
              : (group?.stock ?? stock.qty),
          commitment: group?.qty ?? 0,
          group,
          notes: [
            ...(group
              ? inputFromGroup(group).notes
              : ['Nincs közvetlen öntési összerendelés; az alkatrészek a Gyártási részletek lapon szerepelnek.']),
            stock.note,
            candidates.length > 1 ? 'Több hasonló gyártási termék; az összerendelés ellenőrzendő.' : '',
            group && row.sku.startsWith('3')
              ? `Értékesítés: ${row.sku} → gyártás: ${group.skus.join(' / ')} (${group.name}).`
              : '',
          ].filter(Boolean),
        };
        result.set(id, item);
      }
      if (!item.skus.includes(row.sku)) item.skus.push(row.sku);
      item.names.push(row.name);
      item.open += row.qty;
      const original = m.orders!.format === 'backlog' ? row.orderedQty : row.qty;
      item.ordered =
        item.ordered === null || original === undefined || original === null ? null : item.ordered + original;
      if (!group) item.commitment += row.qty;
    }
  } else
    for (const row of state.orderData?.active?.rows ?? []) {
      if (isSalesAccessory(row.name)) continue;
      const product = resolveDemand(row, state),
        id = product?.id ?? row.key;
      let item = result.get(id);
      if (!item) {
        item = {
          id,
          name: product?.name ?? row.name,
          skus: [],
          names: [product?.name ?? ''],
          productId: product?.id,
          kind: 'Rendelt termék',
          ordered: 0,
          open: 0,
          stock: row.ready,
          commitment: 0,
          notes: [],
        };
        result.set(id, item);
      }
      item.open += row.ordered;
      item.ordered! += row.ordered;
      item.commitment += row.ordered;
      item.skus = [...new Set([...item.skus, ...row.skus])];
      item.names.push(row.name);
      if (result.get(id)!.stock !== row.ready) item.stock = null;
    }
  const inputs = [...result.values()];
  for (const item of inputs) {
    if (
      item.stockKeys?.some(stock => inputs.some(other => other.id !== item.id && other.stockKeys?.includes(stock))) ||
      (item.group && inputs.some(other => other.id !== item.id && other.group?.id === item.group!.id))
    ) {
      item.stock = null;
      item.notes.push('Közös testkészlet több értékesítési változathoz; nincs változatonkénti készletfelosztás.');
    }
  }
  return inputs.sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}
function predict(
  rows: Actual[],
  coverage: Actual[],
  asOf: string,
  from: string,
  until: string,
): { value: number | null; low: number | null; high: number | null; note: string } {
  if (!rows.length)
    return { value: null, low: null, high: null, note: 'Nincs termékszintű gyártási előzmény a becsléshez.' };
  const latest = coverage.reduce((v, r) => (r.date > v ? r.date : v), ''),
    first = rows.reduce((v, r) => (r.date < v ? r.date : v), rows[0].date).slice(0, 7);
  // A globally covered month without this product is zero production, not a missing observation.
  const months = [...new Set(coverage.map(r => r.date.slice(0, 7)))].filter(
    m => m >= first && m < asOf.slice(0, 7) && (m < latest.slice(0, 7) || latest >= monthEnd(m)),
  );
  const training = [
    ...rows,
    ...months.map(m => ({
      date: monthEnd(m),
      arm: rows[0].arm,
      product: rows[0].product,
      kind: 'Termék',
      qty: 0,
      scrap: 0,
    })),
    { date: latest, arm: rows[0].arm, product: '', kind: 'Adatlefedettség', qty: 0, scrap: 0 },
  ];
  const model = productionForecast(training, asOf, 'Mind', 'Mind', until.slice(0, 7)).find(
    m => m.metric === 'products',
  )!;
  if (!model.ready || model.stale)
    return {
      value: null,
      low: null,
      high: null,
      note: model.stale
        ? 'Elavult gyártási adatok; nincs megbízható becslés.'
        : 'A becsléshez legalább 12 lezárt hónap szükséges.',
    };
  let value = 0,
    low = 0,
    high = 0;
  for (let month = from.slice(0, 7); month <= until.slice(0, 7); month = addMonths(month, 1)) {
    const p = model.points.find(p => p.month === month);
    if (p?.expected == null)
      return { value: null, low: null, high: null, note: 'A választott időszakra nincs becslés.' };
    const start = from > month + '-01' ? from : month + '-01',
      end = until < monthEnd(month) ? until : monthEnd(month),
      days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1,
      ratio = days / Number(monthEnd(month).slice(8));
    value += p.expected * ratio;
    low += (p.low ?? 0) * ratio;
    high += (p.high ?? 0) * ratio;
  }
  return {
    value: Math.round(value),
    low: Math.floor(low),
    high: Math.ceil(high),
    note: 'Szezonális gyártási becslés; nem keresleti előrejelzés vagy kapacitásígéret. A sáv tájékoztató jellegű.',
  };
}
function metrics(
  inputs: Input[],
  state: State,
  actual: Actual[],
  coverage: Actual[],
  from: string,
  to: string,
  asOf: string,
  forecastFrom: string,
  until: string,
): SalesRow[] {
  const records = new Map(inputs.map(item => [item.id, [] as Actual[]])),
    plans = new Map(inputs.map(item => [item.id, [] as Plan[]])),
    ambiguous = new Set<string>();
  const names = new Map<string, Input[]>(),
    normalizedNames = new Map<string, Input[]>(),
    skus = new Map<string, Input[]>(),
    products = new Map<string, Input[]>(),
    demandKeys = new Map<string, Input[]>();
  const add = (map: Map<string, Input[]>, name: string, item: Input) => {
    if (!name) return;
    const entries = map.get(name) ?? [];
    if (!entries.some(i => i.id === item.id)) entries.push(item);
    map.set(name, entries);
  };
  for (const item of inputs) {
    for (const name of [...item.names, ...item.skus, ...(item.matchSkus ?? [])]) add(names, key(name), item);
    for (const name of item.names) add(normalizedNames, salesProductName(name).replace(/\s/g, ''), item);
    for (const sku of [...item.skus, ...(item.matchSkus ?? [])]) add(skus, key(sku), item);
    add(demandKeys, item.id, item);
    if (item.group) add(demandKeys, item.group.key, item);
    if (item.productId) add(products, item.productId, item);
  }
  for (const r of actual) {
    const matches =
      names.get(key(r.product)) ?? normalizedNames.get(salesProductName(r.product).replace(/\s/g, '')) ?? [];
    if (matches.length === 1) records.get(matches[0].id)!.push(r);
    else if (matches.length > 1) matches.forEach(i => ambiguous.add(i.id));
  }
  for (const p of state.plans.filter(p => p.date >= forecastFrom && p.date <= until)) {
    const matches =
      (p.demandKey ? demandKeys.get(p.demandKey) : undefined) ??
      (p.sku ? skus.get(key(p.sku)) : undefined) ??
      (p.productId ? products.get(p.productId) : undefined) ??
      names.get(key(p.product)) ??
      normalizedNames.get(salesProductName(p.product).replace(/\s/g, '')) ??
      bestSalesMatches({ name: p.product, skus: p.sku ? [p.sku] : [] }, inputs, item => ({
        name: item.name,
        skus: [...item.skus, ...(item.matchSkus ?? [])],
      }));
    if (matches.length === 1) plans.get(matches[0].id)!.push(p);
    else if (matches.length > 1) matches.forEach(i => ambiguous.add(i.id));
  }
  return inputs.map(item => {
    const rows = records.get(item.id)!,
      schedule = plans.get(item.id)!,
      uncertain = ambiguous.has(item.id),
      unknownPlans = schedule.filter(p => p.qty === null).length;
    const produced = uncertain ? null : sum(rows.filter(r => r.date >= from && r.date <= to)),
      planned = uncertain || unknownPlans ? null : schedule.reduce((n, p) => n + (p.qty ?? 0), 0);
    const forecast = uncertain
      ? {
          value: null,
          low: null,
          high: null,
          note: 'Nem egyértelmű termékazonosítás; a gyártás nem osztható szét biztonságosan.',
        }
      : predict(rows, coverage, asOf, forecastFrom, until);
    // Várható növekedés az elmúlt évek alapján: az utolsó 12 hónap az előző 12 (és az azt megelőző) hónaphoz mérve.
    const day = 86400000,
      end = Date.parse(asOf),
      yearSum = (k: number) =>
        sum(
          rows.filter(r => {
            const t = Date.parse(r.date);
            return t > end - 365 * day * (k + 1) && t <= end - 365 * day * k;
          }),
        ),
      years = [0, 1, 2].map(yearSum),
      changes = [0, 1].filter(i => years[i + 1] >= 5).map(i => years[i] / years[i + 1] - 1),
      growth =
        uncertain || !changes.length
          ? null
          : Math.round((changes.reduce((n, v) => n + v, 0) / changes.length) * 1000) / 10;
    const surplus =
      item.stock === null || planned === null || item.group?.sourceIssue
        ? null
        : Math.max(0, item.stock + planned - item.commitment);
    return {
      id: item.id,
      name: item.name,
      skus: item.skus.filter(Boolean),
      productionSkus: [
        ...new Set(
          [...(item.matchSkus ?? []), ...(item.group?.skus ?? []), ...item.skus].filter(s => s.startsWith('2')),
        ),
      ],
      kind: item.kind,
      ordered: item.ordered,
      open: item.open,
      stock: item.stock,
      produced,
      planned,
      estimate: forecast.value,
      low: forecast.low,
      high: forecast.high,
      surplus,
      growth,
      unknownPlans,
      lastProduction:
        rows
          .map(r => r.date)
          .sort()
          .at(-1) ?? null,
      note: [
        ...item.notes,
        uncertain ? 'Azonos név több termékhez tartozik.' : '',
        unknownPlans ? `${unknownPlans} tervtételnél hiányzik a darabszám.` : '',
        forecast.note,
      ]
        .filter(Boolean)
        .join(' '),
    };
  });
}
export function buildSalesReport(
  state: State,
  productRecords: Actual[],
  coverage: Actual[],
  asOf: string,
  from: string,
  to: string,
  until: string,
): SalesReport {
  if (
    !validReportRange(from, to) ||
    to > asOf ||
    !validReportRange(asOf, until) ||
    until <= asOf ||
    Date.parse(until) - Date.parse(asOf) > 366 * 86400000
  )
    throw Error('Érvényes tényidőszak és legfeljebb egyéves előretekintés szükséges.');
  const cast = new Set(arms.map(a => a.id)),
    actual = productRecords.filter(
      r =>
        r.date <= asOf &&
        r.kind === 'Termék' &&
        cast.has(r.arm) &&
        !isOperationName(r.product) &&
        !isSalesAccessory(r.product),
    ),
    covered = coverage.filter(r => r.date <= asOf && cast.has(r.arm));
  const groups = manufacturingDemands(state).filter(g => !isSalesAccessory(g.name)),
    forecastFrom = dateAdd(asOf, 1),
    inputs = orderedInputs(state, groups),
    rows = metrics(inputs, state, actual, covered, from, to, asOf, forecastFrom, until),
    production = metrics(groups.map(inputFromGroup), state, actual, covered, from, to, asOf, forecastFrom, until);
  const unknown = sum(actual.filter(r => r.date >= from && r.date <= to && !r.product.trim()));
  return {
    asOf,
    from,
    to,
    forecastFrom,
    until,
    lastActual:
      covered
        .map(r => r.date)
        .sort()
        .at(-1) ?? null,
    stockDate: state.manufacturing?.stock?.date ?? state.orderData?.active?.stockDate ?? null,
    orderSource: state.manufacturing?.orders?.name ?? state.orderData?.active?.name ?? 'Nincs betöltött rendelés',
    orderAt: state.manufacturing?.orders?.at ?? state.orderData?.active?.importedAt ?? null,
    rows,
    production,
    warnings: [
      'A külön fedelek és gumitömítések nem szerepelnek a kimutatásban. A fedéllel értékesített teljes termékek megmaradnak.',
      'A 3-as értékesítési és 2-es gyártási cikkszámok azonos utótagja, valamint a TEST előtag és a tartozékokra utaló névrészek nélkül egyező terméknevek alapján kapcsolódnak. Eltérő méretek nem kapcsolódnak. Több lehetséges egyezésnél az adat ellenőrzendő.',
      !rows.length ? 'Nincs betöltött rendelési tétel.' : '',
      unknown ? `${unknown} db termelési tényadatnál nincs terméknév, ezért nem rendelhető termékhez.` : '',
      state.manufacturing?.orders?.format === 'backlog'
        ? 'A nyitott rendelés a még le nem szállított igény.'
        : 'A nyitott igény a betöltött rendelési összesítő mennyisége.',
      'A legyártott mennyiség időszaki öntési tény, nem a rendelésből kiszállított mennyiség vagy minősített készáru.',
      'A készlet pillanatkép. A tervvel számolt többlet = készlet + jövőbeli terv − teljes kapcsolódó gyártási igény, legalább nulla. Nem készletgarancia.',
      'A statisztikai becslés a tervtől független; a két mennyiséget nem szabad összeadni.',
      'A rendelés és készlet az exportkori állapotot mutatja. A termelési időszakszűrés nem állítja vissza a korábbi rendelésállományt.',
    ].filter(Boolean),
  };
}
