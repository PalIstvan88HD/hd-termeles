export type Attachment = {
  key: string;
  name: string;
  type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  size: number;
};
/** Webáruházas ár (tartalydepo.hu): listaár nettó/bruttó, akció esetén az akciós ár is. */
export type WebPrice = {
  sku: string;
  url: string;
  net: number;
  gross: number;
  saleNet?: number;
  saleGross?: number;
  at: string;
};
/** A vállalatirányítási cikktörzsből (cikkszám-import): megnevezés, termékcsoport, mértékegység, eladási ár. */
export type ErpInfo = { name: string; group: string; unit: string; net: number | null; gross: number | null };
export type ProductColor = { color: string; material?: string; kg?: number | null };
export type CatalogItem = {
  /** Karelőzmény a régi öntéstervekből: karazonosító → hányszor volt rajta (automatikus beosztáshoz). */
  arms?: Record<string, number>;
  /** Fedélnél: a testtel együtt öntődik (a test csempéjére kerül), vagy saját szerszámhelyen. Üres = a név alapján. */
  lid?: 'with-body' | 'own';
  webPrice?: WebPrice;
  erp?: ErpInfo;
  weightKg?: number | null;
  blackKg?: number | null;
  naturalKg?: number | null;
  /** Színösszetétel: soronként szín szövegesen (pl. „Narancs”), alapanyag-cikkszám és mennyiség (kg/db); a fekete
   *  termék pl. natúr + fekete sorból áll. */
  colors?: ProductColor[];
  /** Kemencebeállítás: kemencében töltött idő (perc) és hőfok (°C). */
  ovenMinutes?: number | null;
  ovenTempC?: number | null;
  /** Szerszámcseréhez: milyen magasítás, plusz súly kell. */
  toolChangeNote?: string;
  serialNumber?: string;
  /** a weboldalakról név szerint talált, még nem jóváhagyott kép (bizonytalan találat; a listában pirossal jelölve) */
  webSuggestion?: Partial<Attachment> & { title: string; page: string; score: number; weightKg?: number; source?: 'pda' };
  /** elutasított webes javaslatok oldalai (ezeket a keresés többé nem ajánlja) */
  webRejected?: string[];
  id: string;
  kind: 'product' | 'tool';
  sku: string;
  name: string;
  toolIds: string[];
  note: string;
  attachments: Attachment[];
};
export const searchKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('hu')
    .trim();
export function catalogItems(items: CatalogItem[] = [], legacy: string[] = []): CatalogItem[] {
  const names = new Set(items.filter(x => x.kind === 'product').map(x => searchKey(x.name)));
  return [
    ...items,
    ...legacy
      .filter(n => !names.has(searchKey(n)))
      .map(name => ({
        id: 'legacy:' + name,
        kind: 'product' as const,
        sku: '',
        name,
        toolIds: [],
        note: '',
        attachments: [],
      })),
  ];
}
export function filterCatalog(items: CatalogItem[], name: string, sku: string) {
  return items
    .filter(p => searchKey(p.name).includes(searchKey(name)) && searchKey(p.sku).includes(searchKey(sku)))
    .sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}
export function importCatalog(rows: unknown[][], kind: 'product' | 'tool', current: CatalogItem[]) {
  const key = (v: unknown) => searchKey(String(v ?? '')).replace(/[ _-]/g, '');
  const head = rows[0]?.map(key) ?? [];
  const ni = head.findIndex(h => ['nev', 'termek', 'termeknev', 'megnevezes', 'szerszamnev'].includes(h));
  const si = head.findIndex(h => ['cikkszam', 'azonosito', 'szerszamazonosito', 'sku'].includes(h));
  const ti = head.findIndex(h => ['szerszam', 'szerszamok', 'szerszamcikkszam'].includes(h));
  const no = head.findIndex(h => h === 'megjegyzes');
  if (ni < 0 || si < 0) throw Error('Kötelező oszlopok: Cikkszám és Név.');
  if (rows.length > 5001) throw Error('Legfeljebb 5000 sor importálható egyszerre.');
  const errors: string[] = [],
    seen = new Set<string>();
  const items: CatalogItem[] = [];
  let updates = 0;
  rows.slice(1).forEach((row, i) => {
    if (row.every(v => v === null || v === undefined || v === '')) return;
    const name = String(row[ni] ?? '').trim(),
      sku = String(row[si] ?? '').trim(),
      k = searchKey(sku);
    if (!name || !sku) {
      errors.push(`${i + 2}. sor: hiányzó név vagy cikkszám.`);
      return;
    }
    if (name.length > 500 || sku.length > 100) {
      errors.push(`${i + 2}. sor: túl hosszú név vagy cikkszám.`);
      return;
    }
    if (seen.has(k)) {
      errors.push(`${i + 2}. sor: ismétlődő cikkszám: ${sku}`);
      return;
    }
    seen.add(k);
    const old = current.find(p => p.kind === kind && searchKey(p.sku) === k);
    if (old) updates++;
    const codes =
      ti >= 0
        ? String(row[ti] ?? '')
            .split(/[;|]/)
            .map(s => s.trim())
            .filter(Boolean)
        : [];
    const toolIds: string[] = [];
    for (const code of codes) {
      const tool = current.find(t => t.kind === 'tool' && searchKey(t.sku) === searchKey(code));
      if (!tool) errors.push(`${i + 2}. sor: ismeretlen szerszám: ${code}. Előbb importáld a szerszámokat.`);
      else toolIds.push(tool.id);
    }
    const mass = (names: string[], previous: number | null | undefined) => {
      const idx = head.findIndex(h => names.includes(h));
      if (idx < 0) return previous;
      if (row[idx] === null || row[idx] === undefined || row[idx] === '') return null;
      const value = Number(String(row[idx]).replace(',', '.'));
      if (!Number.isFinite(value) || value < 0 || value > 100000) {
        errors.push(`${i + 2}. sor: hibás kg érték (${head[idx]}).`);
        return previous;
      }
      return value;
    };
    const serial = head.findIndex(h => ['sorozatszam', 'szerszamsorozatszam'].includes(h));
    const serialNumber = serial < 0 ? old?.serialNumber : String(row[serial] ?? '').trim();
    if (serialNumber && serialNumber.length > 150) errors.push(`${i + 2}. sor: túl hosszú sorozatszám.`);
    items.push({
      weightKg: mass(['sulykg', 'termeksulykg', 'suly'], old?.weightKg),
      blackKg: mass(['feketekg', 'feketetoltetkg'], old?.blackKg),
      naturalKg: mass(['naturkg', 'naturtoltetkg'], old?.naturalKg),
      serialNumber,
      // a táblázatban nincs színoszlop: a kézzel megadott szín megmarad
      ...(old?.colors?.length ? { colors: old.colors } : {}),
      ...(old?.ovenMinutes != null ? { ovenMinutes: old.ovenMinutes } : {}),
      ...(old?.ovenTempC != null ? { ovenTempC: old.ovenTempC } : {}),
      ...(old?.toolChangeNote ? { toolChangeNote: old.toolChangeNote } : {}),
      id: old?.id ?? crypto.randomUUID(),
      kind,
      sku,
      name,
      toolIds: ti >= 0 && kind === 'product' ? toolIds : (old?.toolIds ?? []),
      note: no >= 0 ? String(row[no] ?? '') : (old?.note ?? ''),
      attachments: old?.attachments ?? [],
    });
  });
  return { items, errors, updates, added: items.length - updates };
}
