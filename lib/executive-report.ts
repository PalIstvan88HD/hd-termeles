// Vezetői összefoglaló: a vezetőségi prezentáció minden számadata egy helyen.
// Tiszta függvény (nincs React, nincs hálózat): a szerver állítja össze a /api/reports/executive végponton.
import { arms, type Actual, type State } from './model.ts';
import { validReportRange } from './report.ts';
import { managementMonths, managementTotal } from './management-report.ts';
import { materialCoveredDates, materialTotal } from './materials.ts';
import { isActiveEmployee } from './employee-directory.ts';

/** Csapatok és gépnormák visszamenőleges érvénnyel: minden csapat legkorábbi változata és a legkorábbi norma a kezdetektől él. */
export function retroTeamState(state: State): State {
  const first = new Map<string, string>();
  for (const t of state.productionTeams ?? []) {
    const k = t.teamId ?? t.id;
    if (!first.has(k) || t.from < first.get(k)!) first.set(k, t.from);
  }
  const norms = [...(state.machineTeamNorms ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  return {
    ...state,
    productionTeams: (state.productionTeams ?? []).map(t =>
      first.get(t.teamId ?? t.id) === t.from ? { ...t, from: '2000-01-01' } : t,
    ),
    machineTeamNorms: norms.map((n, i) => (i === 0 ? { ...n, from: '2000-01-01' } : n)),
  };
}
import { previousWindow, shiftYears, daysBetween } from './report-analytics.ts';
import { productionForecast, addMonths } from './production-forecast.ts';
import { employeeKey, machineForArm, type EmployeeRecord } from './employees.ts';
import { teamFor, teamScores } from './production-teams.ts';
import { isLidProduct, isOperationName } from './product-classification.ts';

export type Kpi = {
  key: 'loads' | 'products' | 'kg' | 'afterwork' | 'changes';
  label: string;
  unit: string;
  value: number | null;
  previous: number | null;
  lastYear: number | null;
  previousPercent: number | null;
  lastYearPercent: number | null;
  perDay: number | null;
  note?: string;
};
export type Ratio = {
  key: string;
  label: string;
  unit: string;
  value: number | null;
  previous: number | null;
  hint: string;
};
export type TrendMonth = {
  month: string;
  loads: number | null;
  products: number | null;
  kg: number | null;
  partial: boolean;
};
export type TopProduct = {
  name: string;
  qty: number;
  share: number;
  previous: number;
  changePercent: number | null;
  rank: number;
  previousRank: number | null;
  monthly: { month: string; qty: number }[];
  nextMonth: number | null;
};
export type Mover = { name: string; qty: number; previous: number; change: number };
export type Person = {
  name: string;
  team: string | null;
  machines: string[];
  products: number;
  loads: number;
  days: number;
  productsPerDay: number;
  loadsPerDay: number;
  previousProducts: number;
  changePercent: number | null;
};
export type MachineForecast = { machine: string; loads: (number | null)[]; products: (number | null)[] };
export type TeamRow = {
  name: string;
  machine: string;
  members: string[];
  loads: number;
  products: number;
  days: number;
  percent: number | null;
  previousPercent: number | null;
  kg: number | null;
};
export type ForecastPoint = { month: string; expected: number | null; low: number | null; high: number | null };
export type ForecastSeries = {
  key: 'loads' | 'products' | 'kg';
  label: string;
  unit: string;
  ready: boolean;
  derived: boolean;
  accuracy: number | null;
  history: { month: string; value: number }[];
  points: ForecastPoint[];
};
export type ExecutiveReport = {
  from: string;
  to: string;
  machine: string;
  days: number;
  dataDays: number;
  previous: { from: string; to: string; comparable: boolean };
  lastYear: { from: string; to: string; comparable: boolean };
  kpis: Kpi[];
  ratios: Ratio[];
  trend: TrendMonth[];
  machines: { machine: string; loads: number; products: number; loadShare: number; productShare: number }[];
  topProducts: TopProduct[];
  productTotal: number;
  productCount: number;
  rising: Mover[];
  falling: Mover[];
  people: Person[];
  peopleCount: number;
  teams: TeamRow[];
  /** a csapatok visszamenőleg, a jelenlegi összeállítással és normával számolva */
  teamsRetro?: boolean;
  forecast: ForecastSeries[];
  /** a következő 6 hónap várható karszáma és darabszáma gépenként */
  machineForecast?: MachineForecast[];
  insights: string[];
};

const pct = (value: number | null, base: number | null) =>
  value === null || base === null || base <= 0 ? null : ((value - base) / base) * 100;
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const fmt = (n: number) => Math.round(n).toLocaleString('hu-HU');
const fmtPct = (n: number) => `${n > 0 ? '+' : ''}${round(n, 1).toLocaleString('hu-HU')}%`;
const monthEnd = (m: string) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
const cleanName = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ');
const armIds = (machine: string) =>
  new Set(arms.filter(a => machine === 'Mind' || a.machine === machine).map(a => a.id));

function castProducts(rows: Actual[], from: string, to: string, machine: string) {
  const ids = armIds(machine);
  return rows.filter(
    r =>
      r.date >= from &&
      r.date <= to &&
      ids.has(r.arm) &&
      r.kind === 'Termék' &&
      r.qty > 0 &&
      r.product.trim() &&
      !isOperationName(r.product) &&
      !isLidProduct(r.product),
  );
}
function sumByProduct(rows: Actual[]) {
  const m = new Map<string, { name: string; qty: number }>();
  for (const r of rows) {
    const name = cleanName(r.product),
      k = employeeKey(name),
      v = m.get(k) ?? { name, qty: 0 };
    v.qty += r.qty;
    m.set(k, v);
  }
  return m;
}

export function buildExecutiveReport(input: {
  state: State;
  actuals: Actual[];
  products: Actual[];
  employees: EmployeeRecord[];
  from: string;
  to: string;
  machine?: string;
  asOf?: string;
}): ExecutiveReport {
  const { state, actuals, products, employees, from, to } = input,
    machine = input.machine ?? 'Mind';
  if (!validReportRange(from, to)) throw Error('Érvénytelen időszak.');
  const materials = state.materialImports ?? [],
    prev = previousWindow(from, to),
    ly = { from: shiftYears(from, 1), to: shiftYears(to, 1) },
    asOf = input.asOf ?? actuals.reduce((v, r) => (r.date > v ? r.date : v), to);

  // ---- főmutatók ----
  const cur = managementTotal(actuals, materials, from, to, machine),
    pre = managementTotal(actuals, materials, prev.from, prev.to, machine),
    lyt = managementTotal(actuals, materials, ly.from, ly.to, machine);
  const enough = (days: number) => cur.days > 0 && days >= cur.days / 2;
  const pick = (t: typeof cur, k: Kpi['key']) =>
    k === 'loads'
      ? t.hasLoads
        ? t.loads
        : null
      : k === 'products'
        ? t.hasProducts
          ? t.products
          : null
        : k === 'kg'
          ? t.hasKg
            ? t.kg
            : null
          : k === 'afterwork'
            ? t.hasAfterwork
              ? t.afterwork
              : null
            : t.hasChanges
              ? t.changes
              : null;
  const meta: Record<Kpi['key'], [string, string, string?]> = {
    loads: ['Karszám', 'alkalom', 'Kemencébe küldött karok'],
    products: ['Leöntött darab', 'db', 'Szerszám szerelés alapján'],
    kg: ['Felhasznált alapanyag', 'kg', machine === 'Mind' ? 'Nettó alapanyag' : 'Teljes üzem (gépre nem bontható)'],
    afterwork: ['Utómunka', 'műveleti db', 'Utómunka-1, teljes üzem'],
    changes: ['Szerszámcsere', 'alkalom'],
  };
  const kpis: Kpi[] = (['loads', 'products', 'kg', 'afterwork', 'changes'] as const).map(k => {
    const value = pick(cur, k),
      previous = enough(pre.days) ? pick(pre, k) : null,
      lastYear = enough(lyt.days) ? pick(lyt, k) : null,
      dayBase = k === 'kg' ? cur.materialDays : k === 'afterwork' ? cur.afterworkDays : cur.days;
    return {
      key: k,
      label: meta[k][0],
      unit: meta[k][1],
      note: meta[k][2],
      value,
      previous,
      lastYear,
      previousPercent: pct(value, previous),
      lastYearPercent: pct(value, lastYear),
      perDay: value !== null && dayBase > 0 ? value / dayBase : null,
    };
  });
  const kpi = (k: Kpi['key']) => kpis.find(x => x.key === k)!;

  // ---- hatékonysági arányok ----
  const ratio = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? a / b : null);
  const prevLoads = enough(pre.days) && pre.hasLoads ? pre.loads : null,
    prevProducts = enough(pre.days) && pre.hasProducts ? pre.products : null,
    prevKg = enough(pre.days) && pre.hasKg ? pre.kg : null;
  // Alapanyag-arány: csak azokon a napokon, amelyeket alapanyag-export lefed (részleges lefedettségnél is számolható).
  const kgRatio = (range: { from: string; to: string }, per: 'products' | 'loads') => {
    if (machine !== 'Mind') return null;
    const days = materialCoveredDates(materials, range.from, range.to);
    if (!days.size) return null;
    const t = managementTotal(
      actuals.filter(r => days.has(r.date)),
      materials,
      range.from,
      range.to,
      machine,
    );
    return t.hasKg
      ? ratio(t.kg, per === 'products' ? (t.hasProducts ? t.products : null) : t.hasLoads ? t.loads : null)
      : null;
  };
  const ratios: Ratio[] = [
    {
      key: 'productsPerLoad',
      label: 'Darab / kar',
      unit: 'db',
      value: ratio(kpi('products').value, kpi('loads').value),
      previous: ratio(prevProducts, prevLoads),
      hint: 'Egy kemencébe küldött karra jutó leöntött darab.',
    },
    {
      key: 'loadsPerDay',
      label: 'Kar / termelési nap',
      unit: 'alkalom',
      value: ratio(kpi('loads').value, cur.days),
      previous: ratio(prevLoads, pre.days),
      hint: 'Napi átlagos karszám a tényadatos napokon.',
    },
    {
      key: 'kgPerProduct',
      label: 'Alapanyag / darab',
      unit: 'kg',
      value: kgRatio({ from, to }, 'products'),
      previous: enough(pre.days) ? kgRatio(prev, 'products') : null,
      hint: 'Átlagos nettó alapanyag egy leöntött darabra (teljes üzem, az alapanyag-exporttal lefedett napokon).',
    },
    {
      key: 'kgPerLoad',
      label: 'Alapanyag / kar',
      unit: 'kg',
      value: kgRatio({ from, to }, 'loads'),
      previous: enough(pre.days) ? kgRatio(prev, 'loads') : null,
      hint: 'Átlagos nettó alapanyag egy kemencébe küldött karra.',
    },
  ];

  // ---- 13 havi trend (a vizsgált időszak végéig) ----
  const trendFrom = addMonths(to.slice(0, 7), -12) + '-01';
  const trend: TrendMonth[] = managementMonths(actuals, materials, trendFrom, to, machine).map(m => ({
    month: m.key,
    loads: m.loadsValue,
    products: m.productsValue,
    kg: machine === 'Mind' ? m.kgValue : null,
    partial: m.partial || !!m.materialPartial,
  }));

  // ---- gépek megoszlása ----
  const machineRows = ['Ferry', 'Orex', 'RisingSun']
    .filter(m => machine === 'Mind' || m === machine)
    .map(m => {
      const t = managementTotal(actuals, materials, from, to, m);
      return { machine: m, loads: t.loads, products: t.products };
    });
  const loadSum = machineRows.reduce((n, r) => n + r.loads, 0),
    productSum = machineRows.reduce((n, r) => n + r.products, 0);
  const machines = machineRows.map(r => ({
    ...r,
    loadShare: loadSum ? (r.loads / loadSum) * 100 : 0,
    productShare: productSum ? (r.products / productSum) * 100 : 0,
  }));

  // ---- top termékek és mozgások ----
  const curRows = castProducts(products, from, to, machine),
    preRows = castProducts(products, prev.from, prev.to, machine),
    curSum = sumByProduct(curRows),
    preSum = sumByProduct(preRows),
    productTotal = curRows.reduce((n, r) => n + r.qty, 0);
  const preRank = new Map(
    [...preSum.entries()].sort((a, b) => b[1].qty - a[1].qty).map(([k], i) => [k, i + 1] as const),
  );
  const months = [...new Set(curRows.map(r => r.date.slice(0, 7)))].sort().slice(-12);
  // a következő havi becsléshez: a termék részesedése az utolsó 3 teljes hónapban × a darabszám-előrejelzés
  const forecastModels = productionForecast(actuals, asOf, machine),
    productModel = forecastModels.find(m => m.metric === 'products')!,
    loadModel = forecastModels.find(m => m.metric === 'loads')!,
    nextMonth = addMonths(asOf.slice(0, 7), asOf >= monthEnd(asOf.slice(0, 7)) ? 1 : 0),
    nextExpected = productModel.points.find(p => p.month === nextMonth)?.expected ?? null,
    shareFrom = addMonths(asOf.slice(0, 7), -3) + '-01',
    shareTo = monthEnd(addMonths(asOf.slice(0, 7), -1)),
    shareRows = castProducts(products, shareFrom, shareTo, machine),
    shareTotal = shareRows.reduce((n, r) => n + r.qty, 0),
    shareSum = sumByProduct(shareRows);
  const sorted = [...curSum.entries()].sort((a, b) => b[1].qty - a[1].qty || a[1].name.localeCompare(b[1].name, 'hu'));
  const topProducts: TopProduct[] = sorted.slice(0, 10).map(([k, v], i) => {
    const p = preSum.get(k)?.qty ?? 0,
      share3 = shareTotal > 0 ? (shareSum.get(k)?.qty ?? 0) / shareTotal : 0;
    return {
      name: v.name,
      qty: v.qty,
      share: productTotal ? (v.qty / productTotal) * 100 : 0,
      previous: p,
      changePercent: enough(pre.days) ? pct(v.qty, p || null) : null,
      rank: i + 1,
      previousRank: preRank.get(k) ?? null,
      monthly: months.map(m => ({
        month: m,
        qty: curRows
          .filter(r => r.date.startsWith(m) && employeeKey(cleanName(r.product)) === k)
          .reduce((n, r) => n + r.qty, 0),
      })),
      nextMonth: nextExpected !== null && share3 > 0 ? Math.round(nextExpected * share3) : null,
    };
  });
  const changes: Mover[] = enough(pre.days)
    ? [...new Set([...curSum.keys(), ...preSum.keys()])].map(k => {
        const c = curSum.get(k)?.qty ?? 0,
          p = preSum.get(k)?.qty ?? 0;
        return { name: curSum.get(k)?.name ?? preSum.get(k)!.name, qty: c, previous: p, change: c - p };
      })
    : [];
  const rising = changes
    .filter(m => m.change > 0)
    .sort((a, b) => b.change - a.change)
    .slice(0, 5);
  const falling = changes
    .filter(m => m.change < 0)
    .sort((a, b) => a.change - b.change)
    .slice(0, 5);

  // ---- kollégák egyéni teljesítménye ----
  const ids = armIds(machine);
  const inRange = (r: EmployeeRecord, f: string, t: string) => r.date >= f && r.date <= t && ids.has(r.arm);
  const peopleMap = new Map<
    string,
    { name: string; products: number; loads: number; dates: Set<string>; machines: Set<string>; last: EmployeeRecord }
  >();
  for (const r of employees) {
    if (!inRange(r, from, to) || !r.employee.trim()) continue;
    const name = cleanName(r.employee),
      k = employeeKey(name),
      v = peopleMap.get(k) ?? { name, products: 0, loads: 0, dates: new Set(), machines: new Set(), last: r };
    if (r.kind === 'Termék') v.products += r.qty;
    if (r.kind === 'Kemencébe küldés') v.loads += r.qty;
    if (r.qty > 0) v.dates.add(r.date);
    v.machines.add(machineForArm(r.arm));
    if (r.date >= v.last.date) v.last = r;
    peopleMap.set(k, v);
  }
  const prevPeople = new Map<string, number>();
  for (const r of employees)
    if (inRange(r, prev.from, prev.to) && r.kind === 'Termék')
      prevPeople.set(
        employeeKey(cleanName(r.employee)),
        (prevPeople.get(employeeKey(cleanName(r.employee))) ?? 0) + r.qty,
      );
  const active = isActiveEmployee(state);
  const peopleAll: Person[] = [...peopleMap.entries()]
    .filter(([, v]) => (v.products > 0 || v.loads > 0) && active(v.name))
    .map(([k, v]) => {
      const days = v.dates.size,
        p = prevPeople.get(k) ?? 0;
      return {
        name: v.name,
        team: teamFor(state, v.last.date, machineForArm(v.last.arm), v.name)?.name ?? null,
        machines: [...v.machines].filter(Boolean).sort(),
        products: v.products,
        loads: v.loads,
        days,
        productsPerDay: days ? v.products / days : 0,
        loadsPerDay: days ? v.loads / days : 0,
        previousProducts: p,
        changePercent: enough(pre.days) && p > 0 ? pct(v.products, p) : null,
      };
    })
    .sort((a, b) => b.products - a.products || b.loads - a.loads || a.name.localeCompare(b.name, 'hu'));

  // ---- csapatok ----
  const scoreRows = employees.filter(r => ids.has(r.arm));
  // Ha a csapatok / normák később kezdődnek, mint a vizsgált időszak, visszamenőleg a legkorábbi
  // összeállítással és normával számolunk (a kimutatás ezt jelzi).
  const teamsRetro =
    (state.productionTeams ?? []).length > 0 &&
    !(state.productionTeams ?? []).some(t => t.from <= from) &&
    (state.productionTeams ?? []).some(t => t.from > from);
  const teamState: State = teamsRetro ? retroTeamState(state) : state;
  const curTeams = teamScores(teamState, scoreRows, from, to).teams,
    preTeams = teamScores(teamState, scoreRows, prev.from, prev.to).teams;
  const teams: TeamRow[] = curTeams
    .filter(t => t.hasData && (machine === 'Mind' || !!t.machines?.some(m => m.machine === machine && m.loads > 0)))
    .map(t => ({
      name: t.name,
      machine:
        (t.machines ?? [])
          .filter(m => m.loads > 0)
          .map(m => m.machine)
          .join(', ') || '—',
      members: t.members,
      loads: t.loads,
      products: t.products,
      days: t.days,
      percent: t.percent,
      previousPercent: preTeams.find(p => p.id === t.id)?.percent ?? null,
      kg: t.kg,
    }))
    .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || b.loads - a.loads || a.name.localeCompare(b.name, 'hu'));

  // ---- előrejelzés: következő 6 hónap ----
  const horizon = Array.from({ length: 6 }, (_, i) => addMonths(nextMonth, i));
  const series = (model: typeof loadModel, key: 'loads' | 'products', label: string, unit: string): ForecastSeries => ({
    key,
    label,
    unit,
    ready: model.ready,
    derived: false,
    accuracy: model.wape === null ? null : Math.max(0, 100 - model.wape),
    history: model.points
      .filter(p => p.actual !== null && p.month < nextMonth)
      .slice(-12)
      .map(p => ({ month: p.month, value: p.actual! })),
    points: horizon.map(m => {
      const p = model.points.find(x => x.month === m);
      return { month: m, expected: p?.expected ?? null, low: p?.low ?? null, high: p?.high ?? null };
    }),
  });
  const forecast = [
    series(loadModel, 'loads', 'Karszám', 'alkalom'),
    series(productModel, 'products', 'Leöntött darab', 'db'),
  ];
  if (machine === 'Mind') {
    // alapanyag: az utolsó 6 teljes, teljesen lefedett hónap kg/kar aránya × a karszám-előrejelzés
    const sample = loadModel.points
      .filter(p => p.actual !== null && p.actual > 0)
      .slice(-6)
      .map(p => ({
        month: p.month,
        loads: p.actual!,
        kg: materialTotal(materials, p.month + '-01', monthEnd(p.month)),
      }))
      .filter(s => s.kg.hasData && !s.kg.partial);
    const kgPerLoad =
      sample.length >= 3 ? sample.reduce((n, s) => n + s.kg.kg, 0) / sample.reduce((n, s) => n + s.loads, 0) : null;
    const loadSeries = forecast[0];
    forecast.push({
      key: 'kg',
      label: 'Alapanyag-igény',
      unit: 'kg',
      ready: loadSeries.ready && kgPerLoad !== null,
      derived: true,
      accuracy: null,
      history: sample.map(s => ({ month: s.month, value: s.kg.kg })),
      points: loadSeries.points.map(p => ({
        month: p.month,
        expected: kgPerLoad !== null && p.expected !== null ? Math.round(p.expected * kgPerLoad) : null,
        low: kgPerLoad !== null && p.low !== null ? Math.round(p.low * kgPerLoad) : null,
        high: kgPerLoad !== null && p.high !== null ? Math.round(p.high * kgPerLoad) : null,
      })),
    });
  }

  // ---- gépenkénti előrejelzés (csak teljes üzem nézetben) ----
  const machineForecast: MachineForecast[] =
    machine === 'Mind'
      ? (['Ferry', 'Orex', 'RisingSun'] as const).map(m => {
          const models = productionForecast(actuals, asOf, m),
            pick = (metric: 'loads' | 'products') => {
              const model = models.find(x => x.metric === metric);
              return horizon.map(month =>
                model?.ready ? (model.points.find(p => p.month === month)?.expected ?? null) : null,
              );
            };
          return { machine: m, loads: pick('loads'), products: pick('products') };
        })
      : [];

  // ---- főbb megállapítások (szöveges összefoglaló) ----
  const insights: string[] = [];
  const l = kpi('loads'),
    pr = kpi('products'),
    kg = kpi('kg');
  if (l.value !== null)
    insights.push(
      `${fmt(l.value)} kar és ${fmt(pr.value ?? 0)} leöntött darab ${cur.days} termelési napon` +
        (l.previousPercent !== null ? `; a karszám ${fmtPct(l.previousPercent)} az előző időszakhoz képest` : '') +
        (l.lastYearPercent !== null ? `, ${fmtPct(l.lastYearPercent)} a tavalyi azonos időszakhoz képest` : '') +
        '.',
    );
  const ppl = ratios[0];
  if (ppl.value !== null && ppl.previous !== null && Math.abs(pct(ppl.value, ppl.previous)!) >= 2)
    insights.push(
      `Egy karra átlagosan ${round(ppl.value, 2).toLocaleString('hu-HU')} darab jutott (előző időszak: ${round(ppl.previous, 2).toLocaleString('hu-HU')}), ` +
        (ppl.value > ppl.previous
          ? 'tehát karonként több termék készült.'
          : 'tehát karonként kevesebb termék készült.'),
    );
  if (kg.value !== null && machine === 'Mind')
    insights.push(
      `${fmt(kg.value)} kg alapanyag fogyott` +
        (kg.previousPercent !== null ? ` (${fmtPct(kg.previousPercent)} az előző időszakhoz képest)` : '') +
        (cur.materialPartial ? '; az alapanyag-adat nem fedi le a teljes időszakot.' : '.'),
    );
  const best = machines.filter(m => m.loads > 0).sort((a, b) => b.loads - a.loads)[0];
  if (best && machines.length > 1)
    insights.push(`A karszám ${round(best.loadShare, 0)}%-a a ${best.machine} gépen készült.`);
  if (topProducts.length) {
    const top3 = topProducts.slice(0, 3).reduce((n, p) => n + p.share, 0);
    insights.push(
      `A legtöbbet gyártott termék a(z) ${topProducts[0].name} (${fmt(topProducts[0].qty)} db). Az első három termék adja a darabszám ${round(top3, 0)}%-át.`,
    );
  }
  if (rising[0]) insights.push(`Legnagyobb növekedés: ${rising[0].name} (+${fmt(rising[0].change)} db).`);
  if (teams[0]?.percent != null)
    insights.push(`A legjobb normateljesítésű csapat: ${teams[0].name} (${round(teams[0].percent!, 0)}%).`);
  const nextLoads = forecast[0].points[0];
  if (forecast[0].ready && nextLoads.expected !== null)
    insights.push(
      `Előrejelzés ${nextLoads.month}: kb. ${fmt(nextLoads.expected)} kar (${fmt(nextLoads.low ?? 0)}–${fmt(nextLoads.high ?? 0)})` +
        (forecast[1].points[0].expected !== null ? `, kb. ${fmt(forecast[1].points[0].expected!)} darab.` : '.'),
    );

  return {
    from,
    to,
    machine,
    days: daysBetween(from, to),
    dataDays: cur.days,
    previous: { ...prev, comparable: enough(pre.days) },
    lastYear: { ...ly, comparable: enough(lyt.days) },
    kpis,
    ratios,
    trend,
    machines,
    topProducts,
    productTotal,
    productCount: curSum.size,
    rising,
    falling,
    people: peopleAll.slice(0, 25),
    peopleCount: peopleAll.length,
    teams,
    teamsRetro,
    machineForecast,
    forecast,
    insights,
  };
}
/** A legkorábbi dátum, amelyre a kimutatásnak termék- és dolgozói adat kell (előző és tavalyi időszak, trend). */
export function executiveDataStart(from: string, to: string) {
  const prev = previousWindow(from, to);
  return [
    prev.from,
    shiftYears(from, 1),
    addMonths(to.slice(0, 7), -12) + '-01',
    addMonths(to.slice(0, 7), -4) + '-01',
  ].sort()[0];
}
