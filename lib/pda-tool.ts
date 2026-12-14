// PDA › Karbantartás › Öntőszerszám létrehozása: 4 jegyű formaszám, hozzá egy vagy több késztermék-cikkszám, fotó,
// tárhely, súly és megjegyzés. A szerszám a törzsadatba (Termék- és szerszámtörzs, „tool”) kerül, a termékekhez
// kapcsolva (toolIds), a tárhely a szerszám-tárhelykezelésbe. Meglévő formaszámnál kiegészíti a meglévő szerszámot.
import type { Attachment, CatalogItem } from './catalog';
import { searchKey } from './catalog';
import type { State } from './model';
import { locationLabel, moveTool, storageOf } from './tool-storage';

export type PdaToolInput = {
  number: string;
  skus: string[];
  location: string;
  weightKg: number | null;
  note: string;
  photo?: Attachment;
};
export const moldNumber = (s: string) => /^\d{4}$/.test(s.trim());
/** Tárhely keresése a beírt kód vagy „Raktár · kód” alapján (több raktárban azonos kódnál a teljes név kell). */
export function findLocation(state: Pick<State, 'toolStorage'>, text: string) {
  const storage = storageOf(state.toolStorage),
    t = searchKey(text);
  if (!t) return null;
  const full = storage.locations.filter(l => searchKey(locationLabel(storage, l.id)) === t);
  const byCode = full.length ? full : storage.locations.filter(l => searchKey(l.code) === t);
  if (byCode.length > 1) throw Error(`A(z) ${text} kód több raktárban is van; válaszd a listából (Raktár · kód).`);
  if (!byCode.length) throw Error(`Ismeretlen tárhely: ${text}. A tárhelyeket a gépen, a Szerszámtárolás oldalon lehet felvenni.`);
  return byCode[0];
}
export function registerPdaTool(state: State, input: PdaToolInput, by: string, at: string) {
  const number = input.number.trim();
  if (!moldNumber(number)) throw Error('Az öntőforma száma 4 jegyű szám legyen.');
  const catalog = state.catalog ?? [];
  const skus = [...new Set(input.skus.map(s => s.trim()).filter(Boolean))];
  if (!skus.length) throw Error('Adj meg legalább egy késztermék-cikkszámot.');
  const products = skus.map(sku => {
    const p = catalog.find(x => x.kind === 'product' && searchKey(x.sku) === searchKey(sku));
    if (!p) throw Error(`A(z) ${sku} cikkszám nincs a Termékek között.`);
    return p;
  });
  const location = input.location.trim() ? findLocation(state, input.location) : null;
  const existing = catalog.find(x => x.kind === 'tool' && x.sku.trim() === number);
  const id = existing?.id ?? crypto.randomUUID();
  const stamp = `${at.slice(0, 16).replace('T', ' ')} ${by} (PDA)`;
  const tool: CatalogItem = existing
    ? {
        ...existing,
        ...(input.weightKg ? { weightKg: input.weightKg } : {}),
        note: [existing.note, input.note.trim() && `${stamp}: ${input.note.trim()}`].filter(Boolean).join('\n').slice(0, 5000),
        attachments: input.photo ? [...existing.attachments, input.photo].slice(-30) : existing.attachments,
      }
    : {
        id,
        kind: 'tool',
        sku: number,
        name: `Öntőforma ${number} · ${products[0].name}`.slice(0, 300),
        toolIds: [],
        note: input.note.trim() ? `${stamp}: ${input.note.trim()}` : '',
        attachments: input.photo ? [input.photo] : [],
        ...(input.weightKg ? { weightKg: input.weightKg } : {}),
      };
  const linked = new Set(products.map(p => p.id));
  const nextCatalog = [
    ...catalog.map(x =>
      x.id === id ? tool : linked.has(x.id) && !x.toolIds.includes(id) ? { ...x, toolIds: [...x.toolIds, id] } : x,
    ),
    ...(existing ? [] : [tool]),
  ];
  let toolStorage = state.toolStorage;
  if (location) {
    const moved = moveTool(storageOf(state.toolStorage), nextCatalog, id, { status: 'stored', locationId: location.id }, at);
    toolStorage = moved.changed
      ? { ...moved.storage, moves: moved.storage.moves.map((m, i, all) => (i === all.length - 1 ? { ...m, actor: by } : m)) }
      : moved.storage;
  }
  return {
    state: { ...state, catalog: nextCatalog, ...(toolStorage ? { toolStorage } : {}) },
    created: !existing,
    tool,
    message:
      `Öntőforma ${number} ${existing ? 'kiegészítve' : 'létrehozva'} a PDA-ról (${by}): ${products.map(p => p.sku).join(', ')}` +
      (location ? ` · tárhely: ${locationLabel(storageOf(toolStorage), location.id)}` : ''),
  };
}
