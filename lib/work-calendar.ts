import { dateAdd, weekDays } from './model.ts';
import { MONTHS as months } from './format';
export type WorkCalendar = {
  year: number;
  holidays: Record<string, string>;
  workdays: string[];
  restDays: string[];
  checkedAt: string | null;
  source: string;
  changesVerified: boolean;
  online: boolean;
  warnings: string[];
};
export const calendarSources: Record<string, string> = { '2026': 'https://njt.jog.gov.hu/jogszabaly/2025-10-20-2X' };
export function baseCalendar(year: number): WorkCalendar {
  const y = String(year),
    holidays: Record<string, string> = {};
  for (const [date, name] of [
    ['01-01', 'Újév'],
    ['03-15', 'Nemzeti ünnep'],
    ['05-01', 'A munka ünnepe'],
    ['08-20', 'Államalapítás ünnepe'],
    ['10-23', 'Nemzeti ünnep'],
    ['11-01', 'Mindenszentek'],
    ['12-25', 'Karácsony'],
    ['12-26', 'Karácsony másnapja'],
  ])
    holidays[y + '-' + date] = name;
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  holidays[dateAdd(easter, -2)] = 'Nagypéntek';
  holidays[dateAdd(easter, 1)] = 'Húsvéthétfő';
  holidays[dateAdd(easter, 50)] = 'Pünkösdhétfő';
  return {
    year,
    holidays,
    workdays: year === 2026 ? ['2026-01-10', '2026-08-08', '2026-12-12'] : [],
    restDays: year === 2026 ? ['2026-01-02', '2026-08-21', '2026-12-24'] : [],
    checkedAt: null,
    source: calendarSources[y] ?? 'https://njt.jog.gov.hu/jogszabaly/2012-1-00-00',
    changesVerified: year === 2026,
    online: false,
    warnings: [
      'Az online ellenőrzés még nem történt meg.',
      ...(year === 2026 ? [] : ['Ehhez az évhez nincs ellenőrzött áthelyezési rendelet beállítva.']),
    ],
  };
}
export function calendarDay(date: string, calendars: Record<string, WorkCalendar> = {}) {
  const c = calendars[date.slice(0, 4)] ?? baseCalendar(Number(date.slice(0, 4)));
  if (c.holidays[date]) return { type: 'holiday', label: c.holidays[date] };
  if (c.workdays.includes(date)) return { type: 'working-saturday', label: 'Áthelyezett munkanap' };
  if (c.restDays.includes(date)) return { type: 'rest', label: 'Áthelyezett pihenőnap' };
  return { type: 'normal', label: '' };
}
export function shiftWeekend(
  state: { shiftWorkdays?: Record<string, { saturday?: boolean; sunday?: boolean }> },
  week: string,
  calendars: Record<string, WorkCalendar> = {},
) {
  const days = weekDays(week),
    automatic = calendarDay(days[5], calendars).type === 'working-saturday';
  return {
    saturday: automatic || state.shiftWorkdays?.[week]?.saturday === true,
    sunday: state.shiftWorkdays?.[week]?.sunday === true,
  };
}
export function parseWorkChanges(html: string, year: number) {
  const text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/\s+/g, ' ')
    .normalize('NFC');
  if (!text.includes(year + '') || !text.includes('munkarend')) throw Error('A munkarend forrása nem értelmezhető.');
    const re = new RegExp(
    `${year}\\.\\s*(${months.join('|')})\\s+(\\d{1,2})\\s*\\.,?\\s*(?:hétfő|kedd|szerda|csütörtök|péntek|szombat|vasárnap)\\s+(munkanap|pihenőnap)`,
    'gi',
  );
  const workdays: string[] = [],
    restDays: string[] = [];
  for (const hit of text.matchAll(re)) {
    const date = `${year}-${String(months.indexOf(hit[1].toLocaleLowerCase('hu')) + 1).padStart(2, '0')}-${hit[2].padStart(2, '0')}`;
    if (new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date) throw Error('Hibás dátum a munkarendben.');
    (hit[3] === 'munkanap' ? workdays : restDays).push(date);
  }
  if (!workdays.length || workdays.length !== restDays.length)
    throw Error('Az áthelyezések nem olvashatók ki teljesen.');
  return { workdays: [...new Set(workdays)].sort(), restDays: [...new Set(restDays)].sort() };
}
