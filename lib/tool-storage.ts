// Szerszámok tárhelykezelése: Raktár → Tárhely → Szerszám. Három termékkör: öntőszerszám (a termék- és
// szerszámtörzsből), formaszerszám és kézi szerszám (saját nyilvántartás). Egy öntőszerszám több formaszerszám-darabból
// állhat össze; egy darab több öntőszerszámhoz is tartozhat.
// Egy szerszámnak egyszerre egy helye van: tárhelyen, gépen (karon), javításon vagy kiadva. Minden mozgás naplózódik.
import type { CatalogItem } from './catalog';
import { searchKey } from './catalog';

export type Warehouse = { id: string; name: string; note?: string };
export type StorageLocation = {
  id: string;
  warehouseId: string;
  code: string;
  capacity?: number | null;
  note?: string;
};
export type ToolStatus = 'stored' | 'machine' | 'repair' | 'out';
export type ToolPlacement = {
  toolId: string;
  status: ToolStatus;
  locationId?: string | null;
  arm?: string;
  since: string;
  note?: string;
};
export type ToolMove = {
  id: string;
  at: string;
  actor: string;
  toolId: string;
  from: string;
  to: string;
  note?: string;
};
export type StorageCategory = 'cast' | 'form' | 'hand';
export const categoryLabel: Record<StorageCategory, string> = {
  cast: 'Öntőszerszám',
  form: 'Formaszerszám',
  hand: 'Kézi szerszám',
};
/** Saját nyilvántartású szerszám (formaszerszám-darab vagy kézi szerszám). */
export type StorageItem = {
  id: string;
  category: 'form' | 'hand';
  sku: string;
  name: string;
  serialNumber?: string;
  note?: string;
};
export type ToolStorage = {
  warehouses: Warehouse[];
  locations: StorageLocation[];
  placements: ToolPlacement[];
  moves: ToolMove[];
  items?: StorageItem[];
  /** Öntőszerszám (törzsadat-azonosító) → az összerakásához használható formaszerszám-darabok. */
  assemblies?: Record<string, string[]>;
};
/** Egységes szerszámlista mindhárom termékkörből (a tárhelykezelés ezt használja). */
export type StockTool = CatalogItem & { category: StorageCategory };

export const MAX_MOVES = 5000;
export const statusLabel: Record<ToolStatus | 'none', string> = {
  stored: 'Tárhelyen',
  machine: 'Gépen',
  repair: 'Javításon',
  out: 'Kiadva / külső helyen',
  none: 'Nincs helye',
};
export const emptyStorage = (): ToolStorage => ({ warehouses: [], locations: [], placements: [], moves: [] });
export const storageOf = (s?: ToolStorage | null): ToolStorage => s ?? emptyStorage();

const uid = () => crypto.randomUUID();
const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

export function occupancy(storage: ToolStorage) {
  const map = new Map<string, string[]>();
  for (const p of storage.placements)
    if (p.status === 'stored' && p.locationId) map.set(p.locationId, [...(map.get(p.locationId) ?? []), p.toolId]);
  return map;
}
export function placementOf(storage: ToolStorage, toolId: string) {
  return storage.placements.find(p => p.toolId === toolId);
}
export function locationLabel(storage: ToolStorage, locationId?: string | null) {
  const loc = storage.locations.find(l => l.id === locationId);
  if (!loc) return '';
  const wh = storage.warehouses.find(w => w.id === loc.warehouseId);
  return `${wh?.name ?? '?'} · ${loc.code}`;
}
export function placementLabel(storage: ToolStorage, p?: ToolPlacement) {
  if (!p) return statusLabel.none;
  if (p.status === 'stored') return locationLabel(storage, p.locationId) || statusLabel.none;
  if (p.status === 'machine') return p.arm ? `Gépen · ${p.arm}` : statusLabel.machine;
  return statusLabel[p.status] + (p.note ? ` · ${p.note}` : '');
}
export function sortCodes<T extends { code: string }>(list: T[]) {
  return [...list].sort((a, b) => a.code.localeCompare(b.code, 'hu', { numeric: true }));
}

export function addWarehouse(storage: ToolStorage, name: string, note = ''): ToolStorage {
  const n = clean(name);
  if (!n) throw Error('Add meg a raktár nevét.');
  if (n.length > 100) throw Error('A raktár neve legfeljebb 100 karakter lehet.');
  if (storage.warehouses.some(w => searchKey(w.name) === searchKey(n))) throw Error('Ilyen nevű raktár már van.');
  return { ...storage, warehouses: [...storage.warehouses, { id: uid(), name: n, note: note.trim() }] };
}
export function renameWarehouse(storage: ToolStorage, id: string, name: string, note?: string): ToolStorage {
  const n = clean(name);
  if (!n) throw Error('Add meg a raktár nevét.');
  if (storage.warehouses.some(w => w.id !== id && searchKey(w.name) === searchKey(n)))
    throw Error('Ilyen nevű raktár már van.');
  return {
    ...storage,
    warehouses: storage.warehouses.map(w => (w.id === id ? { ...w, name: n, note: note ?? w.note } : w)),
  };
}
export function removeWarehouse(storage: ToolStorage, id: string): ToolStorage {
  const ids = new Set(storage.locations.filter(l => l.warehouseId === id).map(l => l.id));
  if (storage.placements.some(p => p.status === 'stored' && p.locationId && ids.has(p.locationId)))
    throw Error('A raktárban még van szerszám. Előbb helyezd át őket.');
  return {
    ...storage,
    warehouses: storage.warehouses.filter(w => w.id !== id),
    locations: storage.locations.filter(l => l.warehouseId !== id),
  };
}

/** Tárhelykódok sorozata, pl. ("A-", 1, 12, 2) → A-01 … A-12. Üres előtag esetén csak a számok. */
export function codeRange(prefix: string, from: number, to: number, pad = 2) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) throw Error('Hibás tartomány.');
  if (to - from >= 500) throw Error('Egyszerre legfeljebb 500 tárhely vehető fel.');
  return Array.from({ length: to - from + 1 }, (_, i) => prefix + String(from + i).padStart(pad, '0'));
}
/** Csarnok + raktárrendszer + oszlop + polc, pl. ("2", "A", 1, 2, 1, 3) → 2A-01-01, 2A-01-02, 2A-01-03, 2A-02-01 … */
export function shelfCodes(hall: string, rack: string, colFrom: number, colTo: number, shelfFrom: number, shelfTo: number) {
  const head = (hall.trim() + rack.trim()).toUpperCase();
  if (!head) throw Error('Add meg a csarnokot és a raktárrendszert.');
  const cols = codeRange(head + '-', colFrom, colTo, Math.max(2, String(colTo).length));
  const shelves = codeRange('-', shelfFrom, shelfTo, Math.max(2, String(shelfTo).length));
  if (cols.length * shelves.length > 500) throw Error('Egyszerre legfeljebb 500 tárhely vehető fel.');
  return cols.flatMap(c => shelves.map(s => c + s));
}
export function addLocations(
  storage: ToolStorage,
  warehouseId: string,
  codes: string[],
  capacity: number | null = 1,
): { storage: ToolStorage; added: number; skipped: string[] } {
  if (!storage.warehouses.some(w => w.id === warehouseId)) throw Error('Válassz raktárt.');
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 999))
    throw Error('A kapacitás 1 és 999 közötti egész szám lehet, vagy üres (korlátlan).');
  const existing = new Set(storage.locations.filter(l => l.warehouseId === warehouseId).map(l => searchKey(l.code)));
  const skipped: string[] = [];
  const fresh: StorageLocation[] = [];
  for (const raw of codes) {
    const code = clean(raw);
    if (!code) continue;
    if (code.length > 50) throw Error(`Túl hosszú tárhelykód: ${code}`);
    if (existing.has(searchKey(code))) {
      skipped.push(code);
      continue;
    }
    existing.add(searchKey(code));
    fresh.push({ id: uid(), warehouseId, code, capacity });
  }
  if (storage.locations.length + fresh.length > 10000) throw Error('Legfeljebb 10 000 tárhely lehet.');
  return { storage: { ...storage, locations: [...storage.locations, ...fresh] }, added: fresh.length, skipped };
}
export function updateLocation(
  storage: ToolStorage,
  id: string,
  patch: { code?: string; capacity?: number | null; note?: string },
): ToolStorage {
  const loc = storage.locations.find(l => l.id === id);
  if (!loc) throw Error('Ismeretlen tárhely.');
  const code = patch.code !== undefined ? clean(patch.code) : loc.code;
  if (!code) throw Error('Add meg a tárhely kódját.');
  if (
    storage.locations.some(
      l => l.id !== id && l.warehouseId === loc.warehouseId && searchKey(l.code) === searchKey(code),
    )
  )
    throw Error('Ebben a raktárban már van ilyen kódú tárhely.');
  const capacity = patch.capacity !== undefined ? patch.capacity : loc.capacity;
  const used = occupancy(storage).get(id)?.length ?? 0;
  if (capacity != null && used > capacity)
    throw Error(`A tárhelyen most ${used} szerszám van; ennél kisebb kapacitás nem adható meg.`);
  return {
    ...storage,
    locations: storage.locations.map(l => (l.id === id ? { ...l, code, capacity, note: patch.note ?? l.note } : l)),
  };
}
export function removeLocation(storage: ToolStorage, id: string): ToolStorage {
  if (occupancy(storage).get(id)?.length) throw Error('A tárhelyen szerszám van. Előbb helyezd át.');
  return { ...storage, locations: storage.locations.filter(l => l.id !== id) };
}

export type MoveTarget = { status: ToolStatus | 'none'; locationId?: string | null; arm?: string; note?: string };

/** Szerszám áthelyezése; a mozgásnaplóba „honnan → hová” bejegyzés kerül. A mozgatót a szerver tölti ki. */
export function moveTool(storage: ToolStorage, tools: CatalogItem[], toolId: string, target: MoveTarget, at: string) {
  const tool = tools.find(t => t.id === toolId && t.kind === 'tool');
  if (!tool) throw Error('Ismeretlen szerszám.');
  const before = placementOf(storage, toolId);
  let next: ToolPlacement | undefined;
  if (target.status === 'stored') {
    const loc = storage.locations.find(l => l.id === target.locationId);
    if (!loc) throw Error('Válassz tárhelyet.');
    const inside = (occupancy(storage).get(loc.id) ?? []).filter(id => id !== toolId);
    if (loc.capacity != null && inside.length >= loc.capacity)
      throw Error(`A(z) ${locationLabel(storage, loc.id)} tárhely megtelt (${loc.capacity} hely).`);
    next = { toolId, status: 'stored', locationId: loc.id, since: at, note: target.note?.trim() || undefined };
  } else if (target.status === 'machine') {
    next = {
      toolId,
      status: 'machine',
      arm: target.arm || undefined,
      since: at,
      note: target.note?.trim() || undefined,
    };
  } else if (target.status === 'repair' || target.status === 'out') {
    next = { toolId, status: target.status, since: at, note: target.note?.trim() || undefined };
  }
  const from = placementLabel(storage, before),
    to = placementLabel(storage, next);
  if (
    before &&
    next &&
    before.status === next.status &&
    (before.locationId ?? null) === (next.locationId ?? null) &&
    (before.arm ?? '') === (next.arm ?? '') &&
    (before.note ?? '') === (next.note ?? '')
  )
    return { storage, changed: false, from, to, tool };
  const placements = storage.placements.filter(p => p.toolId !== toolId);
  if (next) placements.push(next);
  const move: ToolMove = { id: uid(), at, actor: '', toolId, from, to, note: target.note?.trim() || undefined };
  return {
    storage: { ...storage, placements, moves: [...storage.moves, move].slice(-MAX_MOVES) },
    changed: true,
    from,
    to,
    tool,
  };
}

export type StorageSummary = {
  tools: number;
  stored: number;
  machine: number;
  repair: number;
  out: number;
  none: number;
  locations: number;
  usedLocations: number;
  freeSlots: number | null;
};
export function storageSummary(storage: ToolStorage, tools: CatalogItem[]): StorageSummary {
  const toolIds = new Set(tools.filter(t => t.kind === 'tool').map(t => t.id));
  const s: StorageSummary = {
    tools: toolIds.size,
    stored: 0,
    machine: 0,
    repair: 0,
    out: 0,
    none: 0,
    locations: storage.locations.length,
    usedLocations: 0,
    freeSlots: 0,
  };
  const placed = new Set<string>();
  for (const p of storage.placements) {
    if (!toolIds.has(p.toolId)) continue;
    placed.add(p.toolId);
    s[p.status]++;
  }
  s.none = toolIds.size - placed.size;
  const occ = occupancy(storage);
  for (const l of storage.locations) {
    const used = occ.get(l.id)?.length ?? 0;
    if (used) s.usedLocations++;
    if (l.capacity == null) s.freeSlots = null;
    else if (s.freeSlots !== null) s.freeSlots += Math.max(0, l.capacity - used);
  }
  return s;
}

// ---------------------------------------------------------------- termékkörök és összeállítások

export function stockTools(catalog: CatalogItem[] | undefined, storage: ToolStorage): StockTool[] {
  const cast = (catalog ?? []).filter(t => t.kind === 'tool').map(t => ({ ...t, category: 'cast' as const }));
  const own = (storage.items ?? []).map(i => ({
    id: i.id,
    kind: 'tool' as const,
    sku: i.sku,
    name: i.name,
    serialNumber: i.serialNumber,
    note: i.note ?? '',
    toolIds: [],
    attachments: [],
    category: i.category,
  }));
  return [...cast, ...own].sort(
    (a, b) =>
      'cfh'.indexOf(a.category[0]) - 'cfh'.indexOf(b.category[0]) ||
      a.sku.localeCompare(b.sku, 'hu', { numeric: true }),
  );
}
export function saveItem(storage: ToolStorage, input: StorageItem): ToolStorage {
  const item = {
    ...input,
    sku: clean(input.sku),
    name: clean(input.name),
    serialNumber: input.serialNumber?.trim() || undefined,
    note: input.note?.trim() || undefined,
  };
  if (!item.sku || !item.name) throw Error('A cikkszám és a megnevezés kötelező.');
  if (item.sku.length > 100 || item.name.length > 300) throw Error('Túl hosszú cikkszám vagy megnevezés.');
  if (
    (storage.items ?? []).some(
      i => i.id !== item.id && i.category === item.category && searchKey(i.sku) === searchKey(item.sku),
    )
  )
    throw Error(`Ilyen cikkszámú ${categoryLabel[item.category].toLowerCase()} már van.`);
  const items = (storage.items ?? []).some(i => i.id === item.id)
    ? (storage.items ?? []).map(i => (i.id === item.id ? item : i))
    : [...(storage.items ?? []), item];
  // kézi szerszámmá alakított darab kikerül az összeállításokból
  const assemblies =
    item.category === 'hand'
      ? Object.fromEntries(
          Object.entries(storage.assemblies ?? {}).map(([k, v]) => [k, v.filter(id => id !== item.id)]),
        )
      : storage.assemblies;
  return { ...storage, items, assemblies };
}
export function removeItem(storage: ToolStorage, id: string): ToolStorage {
  return {
    ...storage,
    items: (storage.items ?? []).filter(i => i.id !== id),
    placements: storage.placements.filter(p => p.toolId !== id),
    assemblies: Object.fromEntries(
      Object.entries(storage.assemblies ?? {}).map(([k, v]) => [k, v.filter(x => x !== id)]),
    ),
  };
}
/** Egy öntőszerszám összeállítása: mely formaszerszám-darabokból rakható össze. */
export function setAssembly(storage: ToolStorage, castId: string, partIds: string[]): ToolStorage {
  const forms = new Set((storage.items ?? []).filter(i => i.category === 'form').map(i => i.id));
  const parts = [...new Set(partIds)].filter(id => forms.has(id));
  const assemblies = { ...(storage.assemblies ?? {}) };
  if (parts.length) assemblies[castId] = parts;
  else delete assemblies[castId];
  return { ...storage, assemblies };
}
/** Mely öntőszerszámokhoz tartozik egy formaszerszám-darab. */
export function partOf(storage: ToolStorage, partId: string) {
  return Object.entries(storage.assemblies ?? {})
    .filter(([, parts]) => parts.includes(partId))
    .map(([castId]) => castId);
}
/** Összerakhatóság: minden darab tárhelyen (vagy már gépen) van-e. */
export function assemblyStatus(storage: ToolStorage, castId: string) {
  const parts = (storage.assemblies?.[castId] ?? []).map(id => ({
    id,
    item: (storage.items ?? []).find(i => i.id === id),
    placement: placementOf(storage, id),
  }));
  const available = parts.filter(
    p => p.placement && (p.placement.status === 'stored' || p.placement.status === 'machine'),
  );
  return { parts, ready: parts.length > 0 && available.length === parts.length, available: available.length };
}
/**
 * Elhelyezés Excelből: kötelező oszlopok Szerszám (cikkszám), Raktár, Tárhely.
 * A hiányzó raktárak és tárhelyek automatikusan létrejönnek, kapacitáskorlát nélkül.
 */
export function importPlacements(rows: unknown[][], storage: ToolStorage, tools: CatalogItem[], at: string) {
  const key = (v: unknown) => searchKey(String(v ?? '')).replace(/[ _-]/g, '');
  const head = rows[0]?.map(key) ?? [];
  const ti = head.findIndex(h =>
    ['szerszam', 'szerszamcikkszam', 'cikkszam', 'azonosito', 'szerszamazonosito'].includes(h),
  );
  const wi = head.findIndex(h => ['raktar', 'raktarnev'].includes(h));
  const li = head.findIndex(h => ['tarhely', 'tarhelykod', 'hely', 'polc'].includes(h));
  const ni = head.findIndex(h => h === 'megjegyzes');
  if (ti < 0 || wi < 0 || li < 0) throw Error('Kötelező oszlopok: Szerszám (cikkszám), Raktár, Tárhely.');
  if (rows.length > 5001) throw Error('Legfeljebb 5000 sor importálható egyszerre.');
  const errors: string[] = [];
  let next = storage,
    moved = 0,
    newWarehouses = 0,
    newLocations = 0;
  const seen = new Set<string>();
  const toolList = tools.filter(t => t.kind === 'tool');
  rows.slice(1).forEach((row, i) => {
    if (row.every(v => v === null || v === undefined || String(v).trim() === '')) return;
    const line = i + 2;
    const sku = String(row[ti] ?? '').trim(),
      whName = clean(String(row[wi] ?? '')),
      code = clean(String(row[li] ?? ''));
    if (!sku || !whName || !code) return void errors.push(`${line}. sor: hiányzó szerszám, raktár vagy tárhely.`);
    const tool = toolList.find(t => searchKey(t.sku) === searchKey(sku));
    if (!tool) return void errors.push(`${line}. sor: ismeretlen szerszám: ${sku}`);
    if (seen.has(tool.id)) return void errors.push(`${line}. sor: a(z) ${sku} szerszám többször szerepel.`);
    seen.add(tool.id);
    try {
      let wh = next.warehouses.find(w => searchKey(w.name) === searchKey(whName));
      if (!wh) {
        next = addWarehouse(next, whName);
        wh = next.warehouses.at(-1)!;
        newWarehouses++;
      }
      let loc = next.locations.find(l => l.warehouseId === wh!.id && searchKey(l.code) === searchKey(code));
      if (!loc) {
        next = addLocations(next, wh.id, [code], null).storage;
        loc = next.locations.at(-1)!;
        newLocations++;
      }
      const r = moveTool(
        next,
        tools,
        tool.id,
        { status: 'stored', locationId: loc.id, note: ni >= 0 ? String(row[ni] ?? '') : undefined },
        at,
      );
      next = r.storage;
      if (r.changed) moved++;
    } catch (e) {
      errors.push(`${line}. sor: ${(e as Error).message}`);
    }
  });
  return { storage: next, moved, newWarehouses, newLocations, errors };
}

/** Szerveroldali ellenőrzés: hivatkozások, egyediség, kapacitás. */
export function validateToolStorage(storage: ToolStorage | undefined, catalog: CatalogItem[]) {
  if (!storage) return;
  const whIds = new Set<string>(),
    whNames = new Set<string>();
  for (const w of storage.warehouses) {
    if (whIds.has(w.id) || whNames.has(searchKey(w.name))) throw Error('Ismétlődő raktár.');
    whIds.add(w.id);
    whNames.add(searchKey(w.name));
  }
  const locIds = new Set<string>(),
    codes = new Set<string>();
  for (const l of storage.locations) {
    if (!whIds.has(l.warehouseId)) throw Error('Tárhely ismeretlen raktárban.');
    const k = l.warehouseId + ':' + searchKey(l.code);
    if (locIds.has(l.id) || codes.has(k)) throw Error('Ismétlődő tárhely.');
    locIds.add(l.id);
    codes.add(k);
  }
  const itemIds = new Set<string>(),
    itemCodes = new Set<string>();
  for (const i of storage.items ?? []) {
    const k = i.category + ':' + searchKey(i.sku);
    if (itemIds.has(i.id) || itemCodes.has(k)) throw Error('Ismétlődő szerszám-nyilvántartási tétel.');
    if (!i.sku.trim() || !i.name.trim()) throw Error('A szerszámhoz cikkszám és megnevezés kell.');
    itemIds.add(i.id);
    itemCodes.add(k);
  }
  const castIds = new Set(catalog.filter(t => t.kind === 'tool').map(t => t.id));
  const forms = new Set((storage.items ?? []).filter(i => i.category === 'form').map(i => i.id));
  for (const [castId, parts] of Object.entries(storage.assemblies ?? {}))
    if (!castIds.has(castId) || parts.some(p => !forms.has(p))) throw Error('Hibás szerszám-összeállítás.');
  const tools = new Set([...castIds, ...itemIds]);
  const placed = new Set<string>();
  const used = new Map<string, number>();
  for (const p of storage.placements) {
    if (!tools.has(p.toolId)) throw Error('Elhelyezés ismeretlen szerszámhoz.');
    if (placed.has(p.toolId)) throw Error('Egy szerszámnak csak egy helye lehet.');
    placed.add(p.toolId);
    if (p.status === 'stored') {
      if (!p.locationId || !locIds.has(p.locationId)) throw Error('Elhelyezés ismeretlen tárhelyen.');
      used.set(p.locationId, (used.get(p.locationId) ?? 0) + 1);
    }
  }
  for (const l of storage.locations)
    if (l.capacity != null && (used.get(l.id) ?? 0) > l.capacity) throw Error(`A(z) ${l.code} tárhely túltelt.`);
}
