import { filterProduction, validReportRange } from './report';
import type { Actual } from './model';
export type ForecastMetric = 'loads' | 'products';
export type ForecastMonth = {
  month: string;
  actual: number | null;
  partialActual: number | null;
  expected: number | null;
  low: number | null;
  high: number | null;
  reference: string | null;
  fallback: boolean;
  days: number;
};
export type ForecastModel = {
  metric: ForecastMetric;
  points: ForecastMonth[];
  trainingMonths: number;
  lastTraining: string | null;
  method: 'seasonal' | 'seasonal-trend';
  annualFactor: number;
  backtestMonths: number;
  mae: number | null;
  wape: number | null;
  band: 'backtest' | 'scenario';
  ready: boolean;
  stale: boolean;
};
type Observation = { month: string; value: number };
export function monthDistance(a: string, b: string) {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}
export function addMonths(month: string, n: number) {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
}
function monthEnd(month: string) {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
}
function quantile(values: number[], q: number) {
  const a = [...values].sort((a, b) => a - b);
  if (!a.length) return 0;
  const at = (a.length - 1) * q,
    lo = Math.floor(at);
  return a[lo] + (a[Math.ceil(at)] - a[lo]) * (at - lo);
}
function growth(training: Observation[]) {
  const index = new Map(training.map(p => [p.month, p.value])),
    ratios = training
      .flatMap(p => {
        const prior = index.get(addMonths(p.month, -12));
        return prior !== undefined && prior > 0 ? [p.value / prior] : [];
      })
      .slice(-6);
  return ratios.length >= 3 ? Math.min(1.2, Math.max(0.8, 1 + (quantile(ratios, 0.5) - 1) * 0.5)) : 1;
}
function estimate(training: Observation[], target: string, method: ForecastModel['method']) {
  const reference = training.findLast(p => p.month.slice(5) === target.slice(5)),
    recent = training.slice(-6),
    base = reference?.value ?? recent.reduce((n, p) => n + p.value, 0) / recent.length,
    anchor = reference?.month ?? training.at(-1)!.month,
    factor = method === 'seasonal-trend' ? growth(training) : 1;
  return {
    value: Math.max(0, base * Math.pow(factor, Math.min(2, monthDistance(anchor, target) / 12))),
    reference: reference?.month ?? null,
    fallback: !reference,
  };
}
export function productionForecast(
  records: Actual[],
  asOf: string,
  machine = 'Mind',
  arm = 'Mind',
  end = String(Number(asOf.slice(0, 4)) + 1) + '-12',
): ForecastModel[] {
  const current = asOf.slice(0, 7),
    available = records.filter(r => validReportRange(r.date, r.date) && r.date <= asOf),
    firstDate = available.reduce((v, r) => (r.date < v ? r.date : v), asOf),
    start = firstDate.slice(0, 7),
    latest = available.reduce((v, r) => (r.date > v ? r.date : v), ''),
    selected = filterProduction(available, firstDate, asOf, machine, arm),
    months = Array.from({ length: Math.max(0, monthDistance(start, end) + 1) }, (_, i) => addMonths(start, i));
  return (['loads', 'products'] as const).map(metric => {
    const kind = metric === 'loads' ? 'Kemencébe küldés' : 'Termék',
      observed = new Map<string, { value: number; days: Set<string> }>();
    for (const r of selected) {
      if (r.kind !== kind) continue;
      const month = r.date.slice(0, 7),
        v = observed.get(month) ?? { value: 0, days: new Set<string>() };
      v.value += r.qty;
      v.days.add(r.date);
      observed.set(month, v);
    }
    const completed = (month: string) =>
      month < current && !!latest && (month < latest.slice(0, 7) || latest >= monthEnd(month));
    const training: Observation[] = [...observed]
        .filter(([month]) => completed(month))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, v]) => ({ month, value: v.value })),
      ready = training.length >= 12;
    // Rolling-origin holdout: predict each held-out month using only earlier observations.
    const folds = training.slice(12).slice(-6),
      errors = { seasonal: [] as number[], 'seasonal-trend': [] as number[] };
    for (const target of folds) {
      const past = training.filter(p => p.month < target.month);
      for (const method of ['seasonal', 'seasonal-trend'] as const)
        errors[method].push(Math.abs(estimate(past, target.month, method).value - target.value));
    }
    const mean = (v: number[]) => (v.length ? v.reduce((n, x) => n + x, 0) / v.length : null),
      naive = mean(errors.seasonal),
      adjusted = mean(errors['seasonal-trend']),
      method: ForecastModel['method'] =
        folds.length >= 3 && adjusted !== null && naive !== null && adjusted < naive * 0.95
          ? 'seasonal-trend'
          : 'seasonal',
      mae = mean(errors[method]),
      sum = folds.reduce((n, p) => n + p.value, 0),
      wape = folds.length && sum > 0 ? (errors[method].reduce((n, v) => n + v, 0) / sum) * 100 : null,
      band = folds.length >= 3 ? 'backtest' : 'scenario',
      lastTraining = training.at(-1)?.month ?? null;
    const points = months.map(month => {
      const obs = observed.get(month),
        future = month >= current,
        base: ForecastMonth = {
          month,
          actual: obs && completed(month) ? obs.value : null,
          partialActual: obs && !completed(month) ? obs.value : null,
          expected: null,
          low: null,
          high: null,
          reference: null,
          fallback: false,
          days: obs?.days.size ?? 0,
        };
      if (!ready || !future) return base;
      const prediction = estimate(training, month, method),
        horizon = Math.max(1, monthDistance(lastTraining!, month)),
        minimum = prediction.value * (prediction.fallback ? 0.4 : 0.1),
        width =
          (band === 'backtest'
            ? Math.max(quantile(errors[method], 0.8), minimum)
            : Math.max(prediction.value * 0.25, minimum)) * Math.sqrt(1 + horizon / 12);
      return {
        ...base,
        expected: Math.round(prediction.value),
        low: Math.max(0, Math.floor(prediction.value - width)),
        high: Math.ceil(prediction.value + width),
        reference: prediction.reference,
        fallback: prediction.fallback,
      };
    });
    return {
      metric,
      points,
      trainingMonths: training.length,
      lastTraining,
      method,
      annualFactor: method === 'seasonal-trend' ? growth(training) : 1,
      backtestMonths: folds.length,
      mae,
      wape,
      band,
      ready,
      stale: !lastTraining || monthDistance(lastTraining, current) > 2,
    };
  });
}
export function forecastExportRows(models: ForecastModel[], scope: string, asOf: string) {
  const loads = models.find(m => m.metric === 'loads'),
    products = models.find(m => m.metric === 'products');
  return [
    [
      'Hónap',
      'Gépkör',
      'Becslés dátuma',
      'Karszám tény',
      'Karszám részidőszaki tény',
      'Karszám becslés',
      'Karszám sáv alja',
      'Karszám sáv teteje',
      'Darabszám tény',
      'Darabszám részidőszaki tény',
      'Darabszám becslés',
      'Darabszám sáv alja',
      'Darabszám sáv teteje',
    ],
    ...(loads?.points ?? products?.points ?? []).map((p, i) => {
      const l = loads?.points[i],
        r = products?.points[i];
      return [
        p.month,
        scope,
        asOf,
        l?.actual ?? null,
        l?.partialActual ?? null,
        l?.expected ?? null,
        l?.low ?? null,
        l?.high ?? null,
        r?.actual ?? null,
        r?.partialActual ?? null,
        r?.expected ?? null,
        r?.low ?? null,
        r?.high ?? null,
      ];
    }),
  ];
}
