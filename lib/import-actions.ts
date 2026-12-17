// Importálási műveletek fájlból: a kézi feltöltés és az automatikus (mappafigyelő) import ugyanezt használja.
// Mindegyik az új munkaterület-állapotot és egy rövid üzenetet ad vissza; a mentést a hívó végzi.
import type { State } from './model';
import { importCastingList } from './casting-list';
import { importManufacturing, type DemandFile, type StockFile } from './manufacturing';
import { addMaterialBatch, MaterialImportSkipped, type MaterialBatch } from './materials';

export type ImportKind = 'production' | 'castingList' | 'material' | 'orders' | 'components' | 'stock' | 'catalog';
export const importKinds: { key: ImportKind; label: string; hint: string }[] = [
  {
    key: 'production',
    label: 'Termelés',
    hint: 'Napi NormaX-export (XLS/XLSX). Az azonos napok korábbi adatát lecseréli.',
  },
  {
    key: 'castingList',
    label: 'Gyártási lista',
    hint: 'Munka1 lap: az IGEN jelölésű termékek az öntéstervező jóváhagyott listájába kerülnek.',
  },
  {
    key: 'material',
    label: 'Alapanyag',
    hint: 'Alapanyag-felhasználás költségexportja (natúr, fekete, színes, habosító).',
  },
  { key: 'orders', label: 'Rendelések', hint: 'Cikkszámos rendelési export a kimutatásokhoz.' },
  { key: 'components', label: 'Részalkatrészek', hint: 'Késztermékek és részalkatrészek kapcsolata a kimutatásokhoz.' },
  { key: 'stock', label: 'Készlet', hint: 'Aktuális (SharePoint) készletadatok a kimutatásokhoz.' },
  {
    key: 'catalog',
    label: 'Cikktörzs',
    hint: 'Cikktörzs-export: a meglévő termékeket kiegészíti, az új gyártott (2-es cikkszámú) cikkeket felveszi; a szerver az újakhoz képet, árat, súlyt keres a weboldalakon.',
  },
];
export const importLabel = (k: ImportKind) => importKinds.find(x => x.key === k)?.label ?? k;
export const isExcel = (name: string) => /\.xlsx?$/i.test(name) && !name.startsWith('~$');

export async function sha256(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map(v => v.toString(16).padStart(2, '0'))
    .join('');
}

/** Cikktörzs-export: meglévő termékek kiegészítése és az új gyártott cikkek felvétele (csak a ténylegesen változó tételek). */
export async function catalogFromFile(file: File, data: State) {
  if (file.size > 20_000_000) throw Error('Legfeljebb 20 MB-os Excel tölthető fel.');
  const { readErpWorkbook, planErpImport } = await import('./erp-import');
  const plan = planErpImport(data, readErpWorkbook(await file.arrayBuffer()), () => crypto.randomUUID());
  const current = data.catalog ?? [],
    byId = new Map(current.map(p => [p.id, p]));
  const changed = plan.items.filter(i => JSON.stringify(byId.get(i.id)) !== JSON.stringify(i));
  const updated = changed.length - plan.added.length;
  const message =
    `${file.name} · ${plan.rows} cikk · ${plan.added.length} új gyártott cikk` +
    (plan.added.length ? ' (' + plan.added.map(a => a.sku).join(', ') + ')' : '') +
    ` · ${updated} termék frissítve`;
  if (!changed.length) return { state: data, message, log: message, added: plan.added };
  const ids = new Set(changed.map(p => p.id));
  return {
    state: { ...data, catalog: [...current.filter(p => !ids.has(p.id)), ...changed] },
    message,
    log: 'Cikktörzs-import: ' + message,
    added: plan.added,
  };
}

export async function castingListFromFile(file: File, data: State, today: string, week?: string) {
  if (file.size > 10_000_000) throw Error('Legfeljebb 10 MB-os Excel tölthető fel.');
  const bytes = await file.arrayBuffer(),
    { parseCastingWorkbook } = await import('./casting-import'),
    parsed = parseCastingWorkbook(bytes, file.name, today);
  parsed.snapshot.hash = await sha256(bytes);
  if (week) parsed.snapshot.week = week;
  const rows = parsed.snapshot.rows,
    qty = rows.reduce((n, r) => n + Math.max(0, r.kell!), 0);
  const message =
    `${file.name} · Munka1 · ${rows.length} IGEN jelölésű termék · ${rows.filter(r => r.kell === 0).length} nullás tétel · ` +
    `${qty.toLocaleString('hu-HU')} db pozitív öntési igény` +
    (rows.some(r => r.kell! < 0)
      ? ' · nettó Kell: ' + rows.reduce((n, r) => n + r.kell!, 0).toLocaleString('hu-HU') + ' db'
      : '');
  return {
    state: importCastingList(data, parsed.snapshot),
    message,
    log: 'Jóváhagyott gyártási lista importálva: ' + message,
  };
}

export async function materialFromFile(file: File, data: State) {
  if (file.size > 25_000_000) throw Error('Legfeljebb 25 MB-os Excel választható.');
  const bytes = await file.arrayBuffer(),
    { parseMaterialWorkbook } = await import('./material-import'),
    preview = parseMaterialWorkbook(bytes, file.name, await sha256(bytes)),
    b: MaterialBatch = {
      ...preview.batch,
      ...(Number.isFinite(file.lastModified) && file.lastModified > 0
        ? { exportedAt: new Date(file.lastModified).toISOString() }
        : {}),
    };
  if (preview.errors.length) throw Error(preview.errors.slice(0, 6).join(' / '));
  if (preview.partial)
    throw Error(
      'Szűrt (pl. egy színre vagy vevőre leválogatott) exportnak tűnik: kevés sor jut egy napra. Nem töltöm be, mert felülírná a teljes alapanyag-adatot.',
    );
  if (!b.from || !b.to || b.from > b.to || b.records.some(r => r.date < b.from || r.date > b.to))
    throw Error('Az export időszaka nem állapítható meg egyértelműen. Importáld kézzel, és add meg az időszakot.');
  let state: State;
  try {
    state = addMaterialBatch(data, b);
  } catch (e) {
    if (e instanceof MaterialImportSkipped) return { state: data, message: b.name + ' · ' + e.message, log: '' };
    throw e;
  }
  const kg = b.records.filter(r => !r.off).reduce((n, r) => n + r.kg, 0);
  const message = `${b.name} · ${b.materialRows} alapanyagsor · ${kg.toLocaleString('hu-HU', { maximumFractionDigits: 2 })} kg · ${b.from} – ${b.to}${preview.headerless ? ' · fejléc nélkül felismerve' : ''}${preview.sheet ? ' · lap: ' + preview.sheet : ''}.`;
  return { state, message, log: 'Alapanyag-felhasználás importálva: ' + b.name };
}

/**
 * A fájl módosítási ideje, ha korábbi napra esik: a rendelési trend pillanatképe ehhez a naphoz kerül,
 * így egy mappa régi exportjainak beolvasása valódi előzményt ad (nem írja felül egymást a mai napon).
 */
export function exportDate(file: File, today: string): string | undefined {
  const ms = file.lastModified;
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  const at = new Date(ms),
    day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(at);
  return day < today ? at.toISOString() : undefined;
}

const statLabels = { orders: 'Rendelési tételek', components: 'Részalkatrészek', stock: 'SharePoint-készlet' };
export async function statisticsFromFile(
  kind: 'orders' | 'components' | 'stock',
  file: File,
  data: State,
  today: string,
  opts: { date?: string; sum?: boolean } = {},
) {
  if (file.size > 25_000_000) throw Error('Legfeljebb 25 MB-os Excel választható.');
  const bytes = await file.arrayBuffer(),
    hash = await sha256(bytes),
    { readManufacturingGrid, parseDemandGrid, stockColumns, parseStockGrid, readyFromWorkbook } = await import(
      './manufacturing-import'
    );
  // készlet: a dátum a fájlnévből (pl. „Készlet 11.24.xlsx”); régebbi fájl nem írja felül a frissebb készletet
  const stockLib = kind === 'stock' ? await import('./stock-list') : null;
  const stockDate = stockLib ? (opts.date ?? stockLib.stockFileDate(file.name, file.lastModified, today)) : '';
  const current = data.manufacturing?.stock;
  const currentDate = stockLib && current ? stockLib.stockSnapshotDate(current) : '';
  if (stockLib && !opts.date && currentDate > stockDate && current?.hash !== hash)
    return {
      state: data,
      message: `${file.name} (${stockDate}) régebbi, mint a betöltött készlet (${current!.name}, ${currentDate}) – az marad.`,
      log: '',
    };
  let parsed;
  try {
    const grid = readManufacturingGrid(bytes, file.name, kind);
    parsed =
      kind === 'stock'
        ? parseStockGrid(grid, file.name, hash, stockDate, stockColumns(grid), opts.sum ?? false)
        : parseDemandGrid(grid, file.name, hash, kind);
  } catch (e) {
    // Rendeléseknél a tagolt "Beérkezett megrendelés" export is elfogadott (a részletes megrendelésállomány formátuma).
    if (kind === 'orders') return backlogFromFile(file, bytes, hash, data, today, e as Error);
    throw e;
  }
  // a fejléc hiánya hibalistában is jöhet: rendeléseknél ilyenkor is a tagolt formátummal próbálkozunk
  if (kind === 'orders' && parsed.errors.some(e => /fejléc/i.test(e)))
    return backlogFromFile(file, bytes, hash, data, today, Error(parsed.errors.slice(0, 6).join(' ')));
  if (parsed.errors.length) throw Error(parsed.errors.slice(0, 6).join(' '));
  // rendelés-Excel: a Munka1 lap Kész oszlopa (megszámolt készlet) → gyártandó = rendelt − kész
  const ready = kind === 'orders' ? readyFromWorkbook(bytes) : undefined;
  if (ready) (parsed.file as DemandFile).ready = ready;
  return {
    state: importManufacturing(
      data,
      kind,
      parsed.file as DemandFile | StockFile,
      today,
      kind === 'orders' ? exportDate(file, today) : undefined,
    ),
    message:
      `${file.name} · ${parsed.file.rows.length} sor mentve a kimutatásokhoz.` +
      (ready ? ` Kész darab (Munka1): ${Object.keys(ready).length} termék.` : '') +
      (parsed.warnings.length ? ' ' + parsed.warnings.join(' ') : ''),
    log: statLabels[kind] + ' statisztikai import: ' + file.name,
  };
}

/** Tagolt megrendelésállomány ("Beérkezett megrendelés") importja, ha nincs kézi döntést igénylő eltérés. */
async function backlogFromFile(
  file: File,
  bytes: ArrayBuffer,
  hash: string,
  data: State,
  today: string,
  original: Error,
) {
  const { parseBacklogWorkbook, parseLegacyOrderWorkbook, resolveBacklog } = await import('./backlog-import');
  let preview,
    legacy = false;
  try {
    preview = parseBacklogWorkbook(bytes, file.name, hash);
  } catch {
    try {
      // régi, 2023-as tagolt export (cikkszám és hátralévő darab nélkül)
      preview = parseLegacyOrderWorkbook(bytes, file.name, hash);
      legacy = true;
    } catch {
      throw original; // egyik rendelésformátum sem: az eredeti hibaüzenet a beszédesebb
    }
  }
  if (preview.errors.length) throw Error(preview.errors.slice(0, 6).join(' / '));
  if (legacy) {
    const orders = preview.file;
    return {
      state: importManufacturing(data, 'orders', orders, today, exportDate(file, today)),
      message: `${file.name} · régi (2023-as) rendelésexport · ${orders.rows.length} tétel mentve.`,
      log: `Régi rendelésexport importálva: ${file.name} · ${orders.rows.length} tétel`,
    };
  }
  if (preview.reviews.length)
    throw Error(
      `Tagolt megrendelésállomány: ${preview.reviews.length} tétel mennyisége kézi ellenőrzést igényel. Importáld az Adatimport → Rendelések → Részletes, tagolt megrendelésállomány gombbal.`,
    );
  const orders = resolveBacklog(preview, {});
  return {
    state: importManufacturing(data, 'orders', orders, today, exportDate(file, today)),
    message: `${file.name} · tagolt megrendelésállomány · ${orders.rows.length} tétel mentve.`,
    log: `Megrendelésállomány importálva: ${file.name} · ${orders.rows.length} részletes tétel`,
  };
}

/** Az utolsó import adatai csempéhez (név, időpont). */
export function lastImport(data: State, kind: ImportKind): { name: string; at?: string } | null {
  if (kind === 'production') {
    const b = data.imports.at(-1);
    return b ? { name: b.name, at: b.at } : null;
  }
  if (kind === 'material') {
    const b = data.materialImports?.at(-1);
    return b ? { name: b.name, at: b.at } : null;
  }
  if (kind === 'catalog') return null;
  if (kind === 'castingList') {
    const s = data.orderData?.active;
    return s ? { name: s.name, at: s.importedAt } : null;
  }
  const f = data.manufacturing?.[kind];
  return f ? { name: f.name, at: f.at } : null;
}
