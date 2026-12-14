import { env } from 'cloudflare:workers';
import type { State } from './model';
import { weekDays } from './model';
import { baseCalendar, calendarSources, parseWorkChanges, type WorkCalendar } from './work-calendar';
const pending = new Map<string, Promise<WorkCalendar>>();
export async function loadWorkCalendar(
  year: number,
  state: Pick<State, 'workCalendarSources'> = {},
  force = false,
): Promise<WorkCalendar> {
  const source = state.workCalendarSources?.[String(year)] ?? calendarSources[String(year)];
  const key = 'work-calendar/' + year + '.json';
  let cached: WorkCalendar | null = null;
  try {
    cached = (await (await env.BUCKET?.get(key))?.json<WorkCalendar>()) ?? null;
  } catch {}
  if (
    !force &&
    cached?.checkedAt &&
    Date.now() - Date.parse(cached.checkedAt) < 86400000 &&
    cached.source === (source ?? cached.source)
  )
    return cached;
  const lock = year + ':' + (source ?? '');
  if (pending.has(lock)) return pending.get(lock)!;
  const task = (async () => {
    const result = cached ?? baseCalendar(year);
    const next: WorkCalendar = { ...result, holidays: { ...result.holidays }, warnings: [], online: false };
    let ok = false;
    const all = await Promise.allSettled([
      fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/HU`, { signal: AbortSignal.timeout(9000) }).then(
        async r => {
          if (!r.ok) throw Error('Ünnepnapi forrás nem elérhető.');
          const data = (await r.json()) as {
            date: string;
            localName: string;
            countryCode: string;
            global: boolean;
            types: string[];
          }[];
          if (
            !Array.isArray(data) ||
            data.length < 8 ||
            data.length > 30 ||
            data.some(d => !d.date.startsWith(year + '-') || d.countryCode !== 'HU')
          )
            throw Error('Az ünnepnapi válasz hibás.');
          const holidays: Record<string, string> = {};
          for (const d of data) if (d.global && d.types.includes('Public')) holidays[d.date] = d.localName;
          next.holidays = holidays;
          ok = true;
        },
      ),
      source
        ? fetch(source, { signal: AbortSignal.timeout(9000) }).then(async r => {
            if (!r.ok) throw Error('A hivatalos munkarend nem elérhető.');
            const html = await r.text();
            if (html.length > 3000000) throw Error('Túl nagy munkarendforrás.');
            Object.assign(next, parseWorkChanges(html, year));
            next.changesVerified = true;
            next.source = source;
            ok = true;
          })
        : Promise.reject(Error('Ehhez az évhez nincs hivatalos áthelyezési rendelet beállítva.')),
    ]);
    for (const r of all) if (r.status === 'rejected') next.warnings.push((r.reason as Error).message);
    next.online = all.every(r => r.status === 'fulfilled');
    if (ok) next.checkedAt = new Date().toISOString();
    if (!ok) next.warnings.push('Az utolsó ismert naptárt használjuk.');
    try {
      await env.BUCKET?.put(key, JSON.stringify(next), { httpMetadata: { contentType: 'application/json' } });
    } catch {
      next.warnings.push('A naptár gyorsítótárazása nem sikerült.');
    }
    return next;
  })();
  pending.set(lock, task);
  try {
    return await task;
  } finally {
    pending.delete(lock);
  }
}
export async function calendarsForWeek(state: State, week: string) {
  const years = [...new Set(weekDays(week).map(d => Number(d.slice(0, 4))))];
  const entries = await Promise.all(years.map(async y => [String(y), await loadWorkCalendar(y, state)] as const));
  return Object.fromEntries(entries);
}
