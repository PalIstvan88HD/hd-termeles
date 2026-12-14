import { budapestToday, dateAdd, monday, type State, type ImportBatch } from './model';
import type { ProductionPreview } from './production-preview';
import { syncPlansWithProduction } from './plan-sync';
import { confirmToolChanges } from './preparation';

/**
 * Az öntéstábla automatikus frissítése termelési import után: az importált napok közül a mai és az előző heti
 * napokat a tényleges öntés szerint írja át (napra pontosan, a többi nap érintetlen). Régebbi napot nem módosít.
 */
export function syncImportedDays(state: State, dates: string[], today = budapestToday()) {
  const from = monday(dateAdd(today, -7));
  let next = state,
    synced = 0;
  for (const d of [...new Set(dates)].filter(d => d >= from && d <= today).sort()) {
    const s = syncPlansWithProduction(
      next,
      today,
      next.imports.flatMap(b => b.records),
      {
        onlyDate: d,
        week: monday(d),
      },
    );
    if (s.days.length) {
      next = s.state;
      synced++;
    }
  }
  return { state: next, synced };
}

// Read, validate and persist as one user action. Feedback is returned only after
// persistence succeeds; an invalid workbook never changes the current state.
export async function importProductionFile(
  file: File,
  state: State,
  read: (file: File) => Promise<ProductionPreview>,
  persist: (state: State, message: string) => Promise<void>,
) {
  const result = await read(file);
  if (result.errors.length)
    throw Error(
      `${result.errors.length} hibás sor. Az import nem történt meg. ${result.errors.slice(0, 5).join(' / ')}`,
    );
  if (!result.rows || !result.dates.length || !result.records.length)
    throw Error('A fájl nem tartalmaz importálható termelési adatot.');
  // Egy nap lecserélése csak akkor, ha a fájl érdemben lefedi: ha egy több napos fájlban egy korábbi napra jóval
  // kevesebb sor jön, mint amennyi már megvan (pl. egy kései sor), a nap megmarad, és csak az új sorok kerülnek hozzá.
  const old = new Map<string, number>(),
    fresh = new Map<string, number>();
  for (const b of state.imports) for (const r of b.records) old.set(r.date, (old.get(r.date) ?? 0) + 1);
  for (const r of result.records) fresh.set(r.date, (fresh.get(r.date) ?? 0) + 1);
  const thin = new Set(
    result.dates.filter(d => result.dates.length > 1 && (fresh.get(d) ?? 0) * 2 < (old.get(d) ?? 0)),
  );
  const days = new Set(result.dates.filter(d => !thin.has(d))),
    overlap = state.imports.some(batch => batch.dates.some(day => days.has(day)));
  const known = new Set(
    state.imports.flatMap(b => b.records.filter(r => thin.has(r.date)).map(r => JSON.stringify(r))),
  );
  const records = result.records.filter(r => !thin.has(r.date) || !known.has(JSON.stringify(r)));
  const imports = state.imports
    .map(batch => ({
      ...batch,
      dates: batch.dates.filter(day => !days.has(day)),
      records: batch.records.filter(record => !days.has(record.date)),
    }))
    .filter(batch => batch.dates.length);
  const batch: ImportBatch = {
    id: crypto.randomUUID(),
    name: file.name,
    at: new Date().toISOString(),
    dates: result.dates.filter(d => days.has(d) || records.some(r => r.date === d)),
    rows: result.rows,
    records,
    employeeColumn: result.employeeColumn,
  };
  const synced = syncImportedDays({ ...state, imports: [...imports, batch] }, result.dates);
  const changes = confirmToolChanges(synced.state, batch.records);
  const tail =
    (synced.synced ? ` · öntéstábla frissítve (${synced.synced} nap)` : '') +
    (changes.confirmed ? ` · ${changes.confirmed} szerszámcsere elvégzettnek jelölve` : '') +
    (thin.size ? ` · ${[...thin].join(', ')}: kevés sor, a meglévő adat megtartva és kiegészítve` : '');
  await persist(
    changes.state,
    `${file.name} importálva · ${result.rows} bejegyzés${overlap ? ' · korábbi napok lecserélve' : ''}${tail}`,
  );
  return `${file.name} · ${result.rows} munkabejegyzés · ${result.dates.length} nap betöltve${tail}.`;
}
