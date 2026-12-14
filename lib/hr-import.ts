// Kollégák adatai a személyzeti adattáblából (SharePoint „Munkavállalói adattábla Dabas”): név szerinti egyeztetés,
// új kollégák felvétele, munkakör, felettes, műszakrend, belépés, születési dátum és a működéshez kellő HR-adatok.
// Bér-, bank-, TAJ-, adó-, lakcím- és családi adatot NEM vesz át (a programban nincs jogosultságkezelés).
import type { State } from './model';
import { cleanEmployeeName, employeeKey } from './employees';
import { jobRoles, type EmployeeProfile } from './employee-profiles';

/** Egy sor: oszlopcím → érték (a SharePoint-oszlopok magyar címével). */
export type HrRow = Record<string, string>;
/** A HR-adatokba átvett oszlopok (minden más kimarad). */
export const hrColumns = [
  'Telefonszám',
  'E-mail',
  'Munkakör (munkaszerződés)',
  'Munkakör (FEOR)',
  'FEOR kód',
  'Munkarend',
  'Státusz',
  'Munkaviszony',
  'Munkaviszony vége',
  'Próbaidő vége',
  'Egészségügyi alk.',
  'Egészségügyi alk. következő vizsgálat',
  'Tűzvédelmi vizsga lejárata',
  'Tűzvédelmi szakvizsga',
  'Targonca jogosítvány',
  'Emelőgép alk. lejárata',
  'Darukezelői jog.',
  'Elsősegélynyújtó',
  'M&T oktatás',
  'Teherkötöző oktatás',
  'Jogosítvány',
  'Pótszabadság gyermek után',
] as const;
/** A szerződés szerinti munkakör → a program munkaköre (a beosztás ezekhez igazodik); ismeretlen → saját név. */
const roleMap: [RegExp, string][] = [
  [/term[eé]kgy[aá]rt[oó].*g[eé]pkezel|g[eé]pkezel/i, 'Gépkezelő'],
  [/hegeszt|ut[oó]munk/i, 'Utómunkás'],
  [/^rakt[aá]ros/i, 'Raktáros'],
  [/^m[uű]szakvezet/i, 'Műszakvezető'],
  [/^karbantart[oó]$/i, 'Karbantartó'],
  [/termel[eé]s ?vezet/i, 'Termelésvezető'],
  [/min[oő]s[eé]g.*vezet/i, 'Minőségügyi vezető'],
  [/m[uű]szaki vezet/i, 'Karbantartás vezető'],
];
export const programRole = (contract: string) =>
  roleMap.find(([re]) => re.test(contract.trim()))?.[1] ?? cleanEmployeeName(contract);
/** Dátum ÉÉÉÉ-HH-NN (a SharePoint UTC időbélyegéből Budapest szerint). */
const day = (v: string | undefined) =>
  v ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(v)) : '';
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}T/.test(v);

/** Kolléga a programban: pontos név, vagy a program neve a táblabeli név eleje (pl. „Fazakas Mihály” ~ „… Zsolt”). */
export function matchEmployee(names: string[], name: string) {
  const k = employeeKey(name);
  return (
    names.find(n => employeeKey(n) === k) ??
    names.find(n => k.startsWith(employeeKey(n) + ' ') || employeeKey(n).startsWith(k + ' ')) ??
    null
  );
}

export type HrImportReport = { updated: string[]; added: string[]; roles: string[]; renamed: [string, string][] };
/**
 * Átvétel: a meglévő kolléga munkaköre és műszakrendje NEM változik (azon a beosztás alapul), csak az üres mezők
 * töltődnek; a születési dátum, a belépés és a HR-adatok frissülnek. Új kolléga: munkakör, felettes, műszakrend is.
 */
export function planHrImport(state: State, rows: HrRow[]): { state: State; report: HrImportReport } {
  const report: HrImportReport = { updated: [], added: [], roles: [], renamed: [] };
  let employees = [...state.employees];
  const profiles = { ...(state.employeeProfiles ?? {}) };
  let roles = [...jobRoles(state)];
  const inactive = new Set(state.inactiveEmployees ?? []);
  const addRole = (r: string) => {
    if (r && !roles.some(x => employeeKey(x) === employeeKey(r))) {
      roles = [...roles, r];
      report.roles.push(r);
    }
    return roles.find(x => employeeKey(x) === employeeKey(r)) ?? r;
  };
  for (const row of rows) {
    const sp = cleanEmployeeName(row['Név'] ?? '');
    if (!sp) continue;
    const existing = matchEmployee(employees, sp);
    const name = existing ?? sp;
    if (existing && employeeKey(existing) !== employeeKey(sp)) report.renamed.push([existing, sp]);
    const key = employeeKey(name);
    const old: EmployeeProfile | undefined = profiles[key];
    const hr: Record<string, string> = {};
    for (const c of hrColumns) {
      const v = (row[c] ?? '').trim();
      if (v) hr[c] = isDate(v) ? day(v) : v;
    }
    const contract = row['Munkakör (munkaszerződés)'] ?? '';
    const role = contract ? addRole(programRole(contract)) : '';
    const managerRole = row['Közvetlen felettes'] ? addRole(programRole(row['Közvetlen felettes'])) : '';
    const shiftCount: 1 | 2 = /,/.test(row['Munkarend'] ?? '') ? 2 : 1;
    const birthday = day(row['Születési dátum']),
      joined = day(row['Belépés dátuma']);
    const next: EmployeeProfile = {
      ...(old ?? { role: '', shiftCount }),
      role: old?.role || role,
      shiftCount: old ? old.shiftCount : shiftCount,
      ...(old?.managerRole || !managerRole || managerRole === (old?.role || role) ? {} : { managerRole }),
      ...(birthday ? { birthday } : {}),
      ...(joined ? { joined } : {}),
      hr,
    };
    profiles[key] = next;
    if (!existing) {
      employees = [...employees, name];
      report.added.push(name);
    } else report.updated.push(name);
    // a táblában aktív kolléga a programban is aktív; lejárt munkaviszony → inaktív
    const end = hr['Munkaviszony vége'];
    if ((row['Státusz'] ?? 'Aktív') !== 'Aktív' || (end && end < day(new Date().toISOString()))) inactive.add(employeeKey(name));
    else inactive.delete(employeeKey(name));
  }
  return {
    state: { ...state, employees, employeeProfiles: profiles, jobRoles: roles, inactiveEmployees: [...inactive] },
    report,
  };
}

/**
 * Jelenléti ív (havi szabadságblokk): a megjelölt napokból összefüggő szabadságszakaszok. A közbeeső nem munkanapok
 * (hétvége, ünnep) nem bontják a szakaszt; a szakasz munkanapon kezdődik és végződik.
 */
export function leaveRanges(month: string, days: number[], isWorkday: (d: string) => boolean) {
  const dates = [...new Set(days)]
    .sort((a, b) => a - b)
    .map(d => month + '-' + String(d).padStart(2, '0'))
    .filter(isWorkday);
  const out: { from: string; to: string }[] = [];
  const next = (d: string) => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  for (const d of dates) {
    const last = out.at(-1);
    if (last) {
      let x = next(last.to);
      while (x < d && !isWorkday(x)) x = next(x);
      if (x === d) {
        last.to = d;
        continue;
      }
    }
    out.push({ from: d, to: d });
  }
  return out;
}
/** Jelenléti ív neve → kolléga a programban („K.Rőth Dorina” ~ „Rőth Dorina”); nem talált név: null (nem vesszük fel). */
export const matchSheetName = (names: string[], raw: string) =>
  matchEmployee(names, cleanEmployeeName(raw.replace(/^\s*\p{Lu}\.\s*/u, '')));
