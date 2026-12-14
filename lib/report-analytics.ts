// Vezetői kimutatások kiegészítő számításai: időszak-összehasonlítás, terv–tény eltérés és minőség.
// Tiszta függvények (nincs React, nincs hálózat), ezért külön tesztelhetők.
import { arms, monday, type Actual, type Plan } from './model.ts';
import { filterProduction, validReportRange } from './report.ts';
import { managementTotal, metricDifference, type ManagementMetric } from './management-report.ts';
import type { MaterialBatch } from './materials.ts';
import type { QualityEntry } from './production-teams.ts';

const DAY = 86_400_000;
const toDate = (s: string) => new Date(s + 'T12:00:00Z');
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(toDate(s).getTime() + n * DAY));
const monthLength = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const daysBetween = (from: string, to: string) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY) + 1;

/** Ugyanaz a naptári nap n évvel korábban; február 29-ből február 28 lesz. */
export function shiftYears(s: string, n: number) {
  const y = Number(s.slice(0, 4)) - n,
    m = Number(s.slice(5, 7)),
    d = Math.min(Number(s.slice(8, 10)), monthLength(y, m));
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export type PeriodWindow = { from: string; to: string };

/**
 * Az összehasonlító előző időszak.
 * Egy hónapon belüli, 1-jétől induló időszaknál (pl. november 1–20.) az előző hónap azonos napjai (október 1–20.),
 * minden más esetben a közvetlenül megelőző, azonos hosszú időszak.
 */
export function previousWindow(from: string, to: string): PeriodWindow {
  if (from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7)) {
    const y = Number(from.slice(0, 4)),
      m = Number(from.slice(5, 7)),
      py = m === 1 ? y - 1 : y,
      pm = m === 1 ? 12 : m - 1,
      prefix = `${py}-${String(pm).padStart(2, '0')}`;
    return {
      from: prefix + '-01',
      to: `${prefix}-${String(Math.min(Number(to.slice(8)), monthLength(py, pm))).padStart(2, '0')}`,
    };
  }
  const length = daysBetween(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

export type MetricComparison = {
  value: number | null;
  previous: number | null;
  lastYear: number | null;
  previousPercent: number | null;
  lastYearPercent: number | null;
};
export type PeriodComparison = {
  previous: PeriodWindow & { days: number };
  lastYear: PeriodWindow & { days: number };
  days: number;
  /** Az összehasonlító időszak legalább feleannyi adatnapot tartalmaz-e, mint a vizsgált. */
  previousComparable: boolean;
  lastYearComparable: boolean;
  metrics: Record<ManagementMetric, MetricComparison>;
};

type Totals = ReturnType<typeof managementTotal>;
const metricValue = (t: Totals, k: ManagementMetric) =>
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
        : t.hasAfterwork
          ? t.afterwork
          : null;

export function periodComparison(
  records: Actual[],
  materials: MaterialBatch[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
): PeriodComparison | null {
  if (!validReportRange(from, to)) return null;
  const prev = previousWindow(from, to),
    ly = { from: shiftYears(from, 1), to: shiftYears(to, 1) };
  const current = managementTotal(records, materials, from, to, machine, arm),
    previous = managementTotal(records, materials, prev.from, prev.to, machine, arm),
    lastYear = managementTotal(records, materials, ly.from, ly.to, machine, arm);
  const enough = (days: number) => current.days > 0 && days >= current.days / 2;
  const metrics = Object.fromEntries(
    (['loads', 'products', 'kg', 'afterwork'] as ManagementMetric[]).map(k => {
      const value = metricValue(current, k),
        p = metricValue(previous, k),
        l = metricValue(lastYear, k);
      return [
        k,
        {
          value,
          previous: p,
          lastYear: l,
          previousPercent: metricDifference(p, value).percent,
          lastYearPercent: metricDifference(l, value).percent,
        },
      ];
    }),
  ) as Record<ManagementMetric, MetricComparison>;
  return {
    previous: { ...prev, days: previous.days },
    lastYear: { ...ly, days: lastYear.days },
    days: current.days,
    previousComparable: enough(previous.days),
    lastYearComparable: enough(lastYear.days),
    metrics,
  };
}

/** Gyors időszakválasztók a legfrissebb adatnaphoz igazítva. */
export function periodPresets(first: string, latest: string) {
  const monthStart = latest.slice(0, 7) + '-01';
  const threeMonths = (() => {
    const y = Number(latest.slice(0, 4)),
      m = Number(latest.slice(5, 7)) - 2,
      yy = m <= 0 ? y - 1 : y,
      mm = m <= 0 ? m + 12 : m;
    return `${yy}-${String(mm).padStart(2, '0')}-01`;
  })();
  const clamp = (s: string) => (s < first ? first : s);
  return [
    { key: 'month', label: 'Legutóbbi hónap', from: clamp(monthStart), to: latest },
    { key: 'quarter', label: 'Utolsó 3 hónap', from: clamp(threeMonths), to: latest },
    { key: 'ytd', label: 'Év eleje óta', from: clamp(latest.slice(0, 4) + '-01-01'), to: latest },
  ];
}

// ---------------------------------------------------------------- Terv–tény

export type PlanActualRow = {
  arm: string;
  machine: string;
  /** A betöltött tényadatú napokra eső napi célok összege (db). */
  planned: number;
  /** Leöntött termék azokon a napokon, amelyekre napi cél volt (db). */
  actual: number;
  /** Leöntött termék a kar minden betöltött napján, tervtől függetlenül (db). */
  actualAll: number;
  percent: number | null;
  difference: number;
  /** Tervezett és tényadattal rendelkező napok száma. */
  comparedDays: number;
  /** Tervtétel volt, de napi célmennyiség nélkül. */
  missingTargetDays: number;
  /** Tervezett napok, amelyekhez még nincs betöltött tényadat. */
  pendingDays: number;
};
export type PlanActualWeek = { week: string; planned: number; actual: number; percent: number | null };
export type PlanActual = {
  rows: PlanActualRow[];
  total: Omit<PlanActualRow, 'arm' | 'machine'>;
  weeks: PlanActualWeek[];
  hasPlans: boolean;
};

const pct = (actual: number, planned: number) => (planned > 0 ? (actual / planned) * 100 : null);

export function planVsActual(
  plans: Plan[],
  records: Actual[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
): PlanActual {
  const empty = {
    planned: 0,
    actual: 0,
    actualAll: 0,
    percent: null,
    difference: 0,
    comparedDays: 0,
    missingTargetDays: 0,
    pendingDays: 0,
  };
  if (!validReportRange(from, to)) return { rows: [], total: empty, weeks: [], hasPlans: false };
  const selectedArms = arms.filter(
    a => (machine === 'Mind' || a.machine === machine) && (arm === 'Mind' || a.id === arm),
  );
  // Egy nap akkor "betöltött", ha bármelyik karra van rá termelési tényadat (a NormaX napi export teljes napot tartalmaz).
  const loaded = new Set(records.filter(r => r.date >= from && r.date <= to).map(r => r.date));
  const produced = new Map<string, number>();
  for (const r of filterProduction(records, from, to, machine, arm))
    if (r.kind === 'Termék') produced.set(r.arm + '|' + r.date, (produced.get(r.arm + '|' + r.date) ?? 0) + r.qty);
  const inRange = plans.filter(p => p.date >= from && p.date <= to);
  const weekMap = new Map<string, { planned: number; actual: number }>(),
    comparedDates = new Set<string>();
  const rows = selectedArms.map(a => {
    const own = inRange.filter(p => p.arm === a.id);
    const targetByDay = new Map<string, number>(),
      plannedDays = new Set<string>();
    for (const p of own) {
      plannedDays.add(p.date);
      if (p.qty !== null) targetByDay.set(p.date, (targetByDay.get(p.date) ?? 0) + p.qty);
    }
    let planned = 0,
      actual = 0,
      comparedDays = 0,
      missingTargetDays = 0,
      pendingDays = 0;
    for (const day of plannedDays) {
      if (!loaded.has(day)) {
        pendingDays++;
        continue;
      }
      const target = targetByDay.get(day);
      if (target === undefined) {
        missingTargetDays++;
        continue;
      }
      const made = produced.get(a.id + '|' + day) ?? 0;
      planned += target;
      actual += made;
      comparedDays++;
      comparedDates.add(day);
      const w = weekMap.get(monday(day)) ?? { planned: 0, actual: 0 };
      w.planned += target;
      w.actual += made;
      weekMap.set(monday(day), w);
    }
    let actualAll = 0;
    for (const [key, qty] of produced) if (key.startsWith(a.id + '|')) actualAll += qty;
    return {
      arm: a.id,
      machine: a.machine,
      planned,
      actual,
      actualAll,
      percent: pct(actual, planned),
      difference: actual - planned,
      comparedDays,
      missingTargetDays,
      pendingDays,
    };
  });
  const sum = (k: keyof typeof empty) => rows.reduce((n, r) => n + (r[k] as number), 0);
  const total = {
    planned: sum('planned'),
    actual: sum('actual'),
    actualAll: sum('actualAll'),
    percent: pct(sum('actual'), sum('planned')),
    difference: sum('actual') - sum('planned'),
    comparedDays: comparedDates.size,
    missingTargetDays: sum('missingTargetDays'),
    pendingDays: sum('pendingDays'),
  };
  const weeks = [...weekMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, w]) => ({ week, ...w, percent: pct(w.actual, w.planned) }));
  return { rows, total, weeks, hasPlans: inRange.some(p => selectedArms.some(a => a.id === p.arm)) };
}

// ---------------------------------------------------------------- Minőség

export type ScrapMonth = { key: string; products: number; scrap: number; rate: number | null };

/** NormaX selejt a leöntött termékhez (Szerszám szerelés fázis) viszonyítva, havonta. */
export function scrapByMonth(
  records: Actual[],
  from: string,
  to: string,
  machine = 'Mind',
  arm = 'Mind',
): ScrapMonth[] {
  const map = new Map<string, { products: number; scrap: number }>();
  for (const r of filterProduction(records, from, to, machine, arm)) {
    if (r.kind !== 'Termék') continue;
    const m = map.get(r.date.slice(0, 7)) ?? { products: 0, scrap: 0 };
    m.products += r.qty;
    m.scrap += r.scrap ?? 0;
    map.set(r.date.slice(0, 7), m);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, m]) => ({ key, ...m, rate: m.products > 0 ? (m.scrap / m.products) * 100 : null }));
}

export type DefectRow = { defect: string; qty: number; entries: number; share: number; cumulative: number };

const defectKey = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');

/**
 * Kézi minőségügyi hibabejegyzések hibaok szerint, csökkenő sorrendben, halmozott aránnyal (Pareto).
 * Az azonos szövegű (kis- és nagybetűtől, szóközöktől függetlenül azonos) hibák összevonódnak.
 * A `limit` utáni okok egy „Egyéb” sorba kerülnek.
 */
export function defectPareto(entries: QualityEntry[], from: string, to: string, machine = 'Mind', limit = 8) {
  const selected = validReportRange(from, to)
    ? entries.filter(e => e.date >= from && e.date <= to && (machine === 'Mind' || e.machine === machine))
    : [];
  const groups = new Map<string, { defect: string; qty: number; entries: number }>();
  for (const e of selected) {
    const key = defectKey(e.defect),
      g = groups.get(key) ?? { defect: e.defect.trim().replace(/\s+/g, ' '), qty: 0, entries: 0 };
    g.qty += e.qty;
    g.entries++;
    groups.set(key, g);
  }
  const sorted = [...groups.values()].sort((a, b) => b.qty - a.qty || a.defect.localeCompare(b.defect, 'hu'));
  const head = sorted.slice(0, limit),
    tail = sorted.slice(limit);
  if (tail.length)
    head.push({
      defect: `Egyéb (${tail.length} hibaok)`,
      qty: tail.reduce((n, g) => n + g.qty, 0),
      entries: tail.reduce((n, g) => n + g.entries, 0),
    });
  const total = head.reduce((n, g) => n + g.qty, 0);
  let running = 0;
  const rows: DefectRow[] = head.map(g => {
    running += g.qty;
    return { ...g, share: total ? (g.qty / total) * 100 : 0, cumulative: total ? (running / total) * 100 : 0 };
  });
  return { rows, total, entries: selected.length };
}
