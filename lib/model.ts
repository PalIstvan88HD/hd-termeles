import type { AfterworkTask } from './afterwork-plan';
import type { MaterialInventory } from './material-stock';
import type { MachineTeamNorms, ProductionTeam, TeamMaterial, QualityEntry, TvSettings } from './production-teams';
import type { EmployeeProfile, ShiftGroupRotation } from './employee-profiles';
import type { MaterialBatch } from './materials';
import type { Manufacturing } from './manufacturing';
import type { OrderData } from './orders';
import type { CatalogItem } from './catalog';
import type { ToolStorage } from './tool-storage';
import type { TvItem } from './tv-content';
import type { EmployeeTarget, TargetChange } from './targets';
import type { QualityTask } from './quality-tasks';
export const arms = [
  { id: 'Ferry-1', machine: 'Ferry', shape: 'Egyenes' },
  { id: 'Ferry-2', machine: 'Ferry', shape: 'L alakú' },
  { id: 'Ferry-3', machine: 'Ferry', shape: 'Egyenes' },
  { id: 'Ferry-4', machine: 'Ferry', shape: 'L alakú' },
  { id: 'Ferry-5', machine: 'Ferry', shape: 'L alakú' },
  { id: 'Orex-1', machine: 'Orex', shape: 'L alakú' },
  { id: 'Orex-2', machine: 'Orex', shape: 'L alakú' },
  { id: 'Orex-3', machine: 'Orex', shape: 'Egyenes' },
  { id: 'RisingSun-A', machine: 'RisingSun', shape: 'L alakú' },
  { id: 'RisingSun-B', machine: 'RisingSun', shape: 'Egyenes' },
  { id: 'RisingSun-C', machine: 'RisingSun', shape: 'L alakú' },
];
export type Plan = {
  /** szerszámcsere napközben: a szerszámhely aznapi két fele (a: a régi termék, b: az új, amire cseréltek) */
  half?: 'a' | 'b';
  /** két szerszám egymásra szerelve ugyanazon a szerszámhelyen, egész nap együtt öntve (a két fél nem csere) */
  stacked?: boolean;
  /** a termékkel együtt, ugyanabban a szerszámban öntött fedél (termelési adatból) */
  lids?: { product: string; qty: number }[];
  prepHidden?: boolean;
  /** a karbantartó elutasította a forma előkészítését (indoklás); új előkészítési állapotnál törlődik */
  prepRejected?: string;
  demandDetached?: boolean;
  demandSkus?: string[];
  demandKey?: string;
  id: string;
  row?: number;
  date: string;
  arm: string;
  side: string;
  product: string;
  productId?: string;
  sku?: string;
  mold: string;
  qty: number | null;
  change: boolean;
  note: string;
  prep: string;
  done: boolean;
  updatedAt?: string;
};
export type Shift = {
  row?: number;
  moved?: boolean;
  id: string;
  date: string;
  shift: string;
  area: string;
  slot: string;
  name: string;
  status: string;
  hours: number;
  actual: number | null;
};
export type Actual = {
  date: string;
  arm: string;
  product: string;
  kind: string;
  qty: number;
  scrap: number;
  employee?: string;
  phase?: string;
  /** megrendelő a NormaX „Megrendelő” oszlopából; csak az utómunka-sorokon (a tárolt méret miatt) */
  customer?: string;
  /** a csoport első és utolsó munkakezdési időpontja („Munka kezdete”, ÓÓ:PP) – a szerszámcsere sorrendjéhez */
  start?: string;
  end?: string;
};
export type ImportBatch = {
  id: string;
  name: string;
  at: string;
  dates: string[];
  rows: number;
  records: Actual[];
  employeeColumn?: boolean;
};
export type State = {
  afterworkTasks?: AfterworkTask[];
  afterworkWorkdays?: Record<string, { saturday: boolean; sunday: boolean }>;
  materialInventory?: MaterialInventory;
  machineTeamNorms?: MachineTeamNorms[];
  productionTeams?: ProductionTeam[];
  teamMaterials?: TeamMaterial[];
  qualityEntries?: QualityEntry[];
  /** minőségügyi feladatlista (PDA: Napi feladataim) */
  qualityTasks?: QualityTask[];
  tvSettings?: TvSettings;
  shiftGroupRotation?: ShiftGroupRotation;
  jobRoles?: string[];
  employeeProfiles?: Record<string, EmployeeProfile>;
  inactiveEmployees?: string[];
  materialImports?: MaterialBatch[];
  /** Alapanyag-választás cikkszámonként: true = statisztikába véve, false = kihagyva (az alapértelmezés felülírása). */
  materialSelection?: Record<string, boolean>;
  shiftRows?: Record<string, number>;
  shiftWorkdays?: Record<string, { saturday?: boolean; sunday?: boolean }>;
  /** heti műszakszám az automatikus tervezéshez: 1 = mindenki délelőtt (alapból 2) */
  shiftModes?: Record<string, 1 | 2>;
  workCalendarSources?: Record<string, string>;
  manufacturing?: Manufacturing;
  orderData?: OrderData;
  plannerWorkdays?: Record<string, { saturday: boolean; sunday: boolean }>;
  plannerWeekends?: Record<string, boolean>;
  plannerRows?: Record<string, number>;
  catalog?: CatalogItem[];
  toolStorage?: ToolStorage;
  tvItems?: TvItem[];
  plans: Plan[];
  shifts: Shift[];
  imports: ImportBatch[];
  weeks: Record<string, { status: string; at: string }>;
  employees: string[];
  products: string[];
  settings: { am: number; pm: number };
  audit: { at: string; actor: string; text: string }[];
  employeeTargets?: EmployeeTarget[];
  targetHistory?: TargetChange[];
};
/** A mai nap (ÉÉÉÉ-HH-NN) budapesti idő szerint – a gép időzónájától függetlenül. */
export const budapestToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
/** Napléptetés ÉÉÉÉ-HH-NN alakban (UTC dél: időzóna- és óraátállítás-biztos). */
export function dateAdd(d: string, n: number) {
  return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}
export function monday(d: string) {
  const x = new Date(d + 'T12:00:00');
  return dateAdd(d, -((x.getDay() + 6) % 7));
}
export function weekDays(d: string) {
  return Array.from({ length: 7 }, (_, i) => dateAdd(d, i));
}
export function hu(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' });
}
export function norm(v: unknown) {
  return String(v ?? '')
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
export function parseCsv(t: string) {
  t = t.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/).find(l => l.includes('Darab') || l.includes('darab')) ?? t.split(/\r?\n/)[0];
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"') {
      if (q && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !q) {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (q) throw Error('Lezáratlan idézőjel a CSV-ben.');
  row.push(cell);
  if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
export const productionColumn = (value: unknown) => norm(value).replace(/\s+/g, ' ').trim();
export function productionHeader(rows: unknown[][]) {
  return rows.findIndex(r =>
    ['datum', 'gep koltseghely', 'munkafazis', 'beirt darabszam'].every(key =>
      r.some(v => productionColumn(v) === key),
    ),
  );
}
export function parseExport(rows: unknown[][]): {
  records: Actual[];
  rows: number;
  errors: string[];
  dates: string[];
  employeeColumn: boolean;
} {
  const hi = productionHeader(rows);
  if (hi < 0) throw Error('Hiányzó fejléc: Beírt darabszám, Gép költséghely.');
  const h = rows[hi].map(productionColumn);
  const ix = (s: string) => h.indexOf(productionColumn(s));
  const di = ix('Dátum'),
    ai = ix('Gép költséghely'),
    pi = ix('Munkafázis'),
    qi = ix('Beírt darabszám'),
    ni = ix('Munkalap neve'),
    si = ix('Selejt'),
    ti = ix('Munka kezdete'),
    ci = ix('Megrendelő');
  if ([di, ai, pi, qi].some(x => x < 0)) throw Error('Hiányzó kötelező oszlop: Dátum, Munkafázis vagy mennyiség.');
  const ei = ix('Alkalmazott');
  const employeeColumn = ei >= 0;
  const groups = new Map<string, Actual>(),
    errors: string[] = [];
  let count = 0;
  const dates = new Set<string>();
  rows.slice(hi + 1).forEach((r, j) => {
    if ([r[di], r[ai], r[pi]].every(v => norm(v) === '' || norm(v) === '0')) return;
    const raw = String(r[di] ?? '').trim();
    let date = '';
    if (r[di] instanceof Date) date = (r[di] as Date).toISOString().slice(0, 10);
    else {
      const m = raw.match(/(20\d{2})[.\-/ ]+(\d{1,2})[.\-/ ]+(\d{1,2})/);
      if (m) date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    }
    const arm = String(r[ai] ?? '').trim();
    // időpont a „Munka kezdete” értékből (pl. „2026. 11. 24. 5:33:29”), ha van benne
    const timeRaw = ti >= 0 && r[ti] != null && String(r[ti]).trim() ? String(r[ti]).trim() : raw;
    const tm = timeRaw.replace(/^.*?(20\d{2})[.\-/ ]+\d{1,2}[.\-/ ]+\d{1,2}\.?/, '').match(/(\d{1,2}):(\d{2})/);
    const time = tm && Number(tm[1]) < 24 ? tm[1].padStart(2, '0') + ':' + tm[2] : '';
    const qty = Number(
      String(r[qi] ?? '')
        .replace(/\s/g, '')
        .replace(',', '.'),
    );
    if (
      !date ||
      Number.isNaN(Date.parse(date)) ||
      new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date ||
      !Number.isFinite(qty) ||
      qty < 0
    ) {
      errors.push(`${hi + j + 2}. sor: hibás dátum vagy mennyiség.`);
      return;
    }
    if (!arms.some(a => a.id === arm) && !norm(arm).includes('utomunka')) {
      errors.push(`${hi + j + 2}. sor: ismeretlen gép/kar: ${arm}`);
      return;
    }
    dates.add(date);
    count++;
    const p = norm(r[pi]);
    const kind = p.includes('szerszam szereles')
      ? 'Termék'
      : p.includes('kemencebe kuldes')
        ? 'Kemencébe küldés'
        : p.includes('szerszamcsere')
          ? 'Szerszámcsere'
          : p.includes('keszremunkalas')
            ? 'Utómunka'
            : 'Egyéb';
    const employee = employeeColumn
      ? String(r[ei] ?? '')
          .normalize('NFC')
          .trim()
          .replace(/\s+/g, ' ')
      : undefined;
    const product = String(r[ni] ?? '').trim();
    const customer = ci >= 0 && norm(arm).includes('utomunka') ? String(r[ci] ?? '').replace(/[õÕûÛ]/g, c => ({ õ: 'ő', Õ: 'Ő', û: 'ű', Û: 'Ű' })[c]!).trim().slice(0, 200) : '';
    const key = JSON.stringify([date, arm, product, kind, employee, String(r[pi] ?? '').trim(), customer]);
    const rec = groups.get(key) ?? {
      date,
      arm,
      product,
      kind,
      qty: 0,
      scrap: 0,
      phase: String(r[pi] ?? '').trim(),
      ...(employeeColumn ? { employee } : {}),
      ...(customer ? { customer } : {}),
    };
    rec.qty += qty;
    if (time) {
      if (!rec.start || time < rec.start) rec.start = time;
      if (!rec.end || time > rec.end) rec.end = time;
    }
    const sc = Number(String(r[si] ?? 0).replace(',', '.'));
    rec.scrap += Number.isFinite(sc) ? sc : 0;
    groups.set(key, rec);
  });
  return { records: [...groups.values()], rows: count, errors, dates: [...dates].sort(), employeeColumn };
}
