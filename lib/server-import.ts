// Szerver-üzemmód: a figyelt mappákba érkező Excel-fájlok feldolgozása a szerveren (böngésző nélkül), pontosan
// ugyanazokkal a függvényekkel, mint a program Adatimport menüje. A szerver (10_Szerver/server.js) ezt a modult
// egyetlen fájlba csomagolva tölti be; az állapot beolvasását és mentését a szerver végzi.
import type { State } from './model';
import type { ImportKind } from './import-actions';
import { catalogFromFile, castingListFromFile, materialFromFile, statisticsFromFile } from './import-actions';
import { importProductionFile } from './production-import';
import { readProductionFile } from './production-preview';

/** added: cikktörzs-importnál az új cikkek (a szerver ezekhez keres képet, árat, súlyt) */
export type ServerImportResult = {
  state: State | null;
  message: string;
  log: string;
  added?: { name: string; sku: string }[];
};

/** Egy fájl importja az adott állapotra. `state: null` = nincs változás (pl. már betöltött fájl). */
export async function runServerImport(
  kind: ImportKind,
  bytes: Uint8Array<ArrayBuffer>,
  name: string,
  mtime: number | undefined,
  state: State,
  today: string,
): Promise<ServerImportResult> {
  const file = new File([bytes], name, mtime ? { lastModified: mtime } : undefined);
  if (kind === 'production') {
    let saved: { state: State; message: string } | null = null;
    const message = await importProductionFile(file, state, readProductionFile, async (next, log) => {
      saved = { state: next, message: log };
    });
    const s = saved as { state: State; message: string } | null;
    return { state: s?.state ?? null, message, log: s?.message ?? message };
  }
  if (kind === 'catalog') {
    const c = await catalogFromFile(file, state);
    return { state: c.state === state ? null : c.state, message: c.message, log: c.log, added: c.added };
  }
  const r =
    kind === 'castingList'
      ? await castingListFromFile(file, state, today)
      : kind === 'material'
        ? await materialFromFile(file, state)
        : // a mappába tett készletfájlnál nincs kit megkérdezni: az ismétlődő cikkszámok összeadódnak (az üzenet jelzi)
          await statisticsFromFile(kind, file, state, today, kind === 'stock' ? { sum: true } : {});
  return { state: r.state === state ? null : r.state, message: r.message, log: r.log };
}
export { enrichCatalog } from './catalog-enrich';
