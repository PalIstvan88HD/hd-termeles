// MEO a SharePoint-listákból (Minőségirányítás – Dabas): a „JavSelAzonosito” (gyártott termékek ellenőrzése) sorai a
// meglévő MEO-tétel alakjára képezve (így a TV és a kimutatások számítása változatlan), az „UtomunkaEsJavitas” sorai
// külön utómunka-tételként. Tiszta függvények (a szerver és a teszt hívja).
import type { FieldItem, QualityCheck, QualityResult } from './field';

/** Egy tárolt SharePoint-sor: a lista elemazonosítója, létrehozás, létrehozó neve, a mezők (belső név → érték). */
export type SpRow = { id: string; created: string; by: string; f: Record<string, unknown> };
export type SpProducts = Map<string, { sku: string; name: string }>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const numOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(str(v).replace(',', '.')) || 0);

const results: Record<string, QualityResult> = {
  Megfelelt: 'ok',
  Javításra: 'repair',
  Selejt: 'scrap',
  // értékcsökkent: eladható, de hibás – a javítandók között számoljuk
  Értékcsökkent: 'repair',
};

function product(r: SpRow, products: SpProducts, textField?: string) {
  const p = products.get(str(r.f.TermekPontosNeveLookupId));
  return { name: (textField && str(r.f[textField])) || p?.name || '', sku: p?.sku ?? '' };
}

/** JavSelAzonosito-sor → MEO-tétel; a számlálósor és a „Nem ellenőrzött” kimarad (null). */
export function jsaItem(r: SpRow, products: SpProducts): FieldItem<QualityCheck> | null {
  const raw = str(r.f.Eredmeny);
  if (r.f.IsCounter === true || !(raw in results)) return null;
  const result = results[raw],
    p = product(r, products, 'TermekPontosNeveText');
  const repairClosed = r.f.JavitasSikerult === true || r.f.JavitasNEMsikerult === true;
  const note = [
    raw === 'Értékcsökkent' ? 'Értékcsökkent' : '',
    str(r.f.megjegyzes),
    str(r.f.Korrekcio) && 'Korrekció: ' + str(r.f.Korrekcio),
    r.f.JavitasSikerult === true ? 'Javítás sikerült' : r.f.JavitasNEMsikerult === true ? 'Javítás nem sikerült' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    id: 'sp-' + r.id,
    kind: 'quality',
    no: numOf(r.f.JSA_Sorszam) || Number(str(r.f.JSA_Azonosito).match(/(\d+)$/)?.[1] ?? r.id),
    createdAt: r.created,
    updatedAt: str(r.f.Modified) || r.created,
    by: r.by,
    data: {
      sku: p.sku,
      serial: str(r.f.Azonosito) || undefined,
      ...(numOf(r.f.SelejtSuly) > 0 ? { scrapKg: numOf(r.f.SelejtSuly) } : {}),
      product: p.name,
      qty: 1,
      result,
      defect: str(r.f.HibaTipusa),
      note,
      team: '',
      people: [],
      photos: [],
      queue: result === 'scrap' ? 'scrap' : result === 'repair' ? 'afterwork' : 'warehouse',
      status: result === 'ok' || (result === 'repair' && repairClosed) ? 'done' : 'open',
      messages: [],
      events: [],
    },
  };
}

export type AfterworkRow = {
  id: string;
  at: string;
  by: string;
  product: string;
  sku: string;
  /** Utómunka vagy Javítás */
  type: 'Utómunka' | 'Javítás';
  minutes: number;
  order: string;
  result: 'Megfelelt' | 'Javításra' | 'Selejt' | '';
  serial: string;
  note: string;
};
/** UtomunkaEsJavitas-sor → utómunka-tétel. */
export function afterworkItem(r: SpRow, products: SpProducts): AfterworkRow {
  const p = product(r, products),
    res = str(r.f.Eredmeny);
  return {
    id: 'sp-' + r.id,
    at: r.created,
    by: r.by,
    product: p.name || str(r.f.Title),
    sku: p.sku,
    type: str(r.f.UtomunkaVagyJavitas) === 'Javitas' ? 'Javítás' : 'Utómunka',
    minutes: numOf(r.f.MunkaIdeje),
    order: str(r.f.MegrendelesSzama),
    result: res === 'Megfelelt' || res === 'Javításra' || res === 'Selejt' ? res : '',
    serial: str(r.f.Azonosito),
    note: str(r.f.megjegyzes),
  };
}

export type AfterworkSummary = {
  afterwork: number;
  repair: number;
  minutes: number;
  ok: number;
  again: number;
  scrap: number;
  products: { name: string; qty: number; minutes: number }[];
};
const day = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(iso));
/** Utómunka-összesítő a [from, to] napokra (budapesti nap). */
export function afterworkSummary(rows: AfterworkRow[], from: string, to: string): AfterworkSummary {
  const l = rows.filter(r => day(r.at) >= from && day(r.at) <= to);
  const m = new Map<string, { name: string; qty: number; minutes: number }>();
  for (const r of l) {
    const k = r.product || r.sku || '—',
      e = m.get(k) ?? { name: k, qty: 0, minutes: 0 };
    e.qty++;
    e.minutes += r.minutes;
    m.set(k, e);
  }
  return {
    afterwork: l.filter(r => r.type === 'Utómunka').length,
    repair: l.filter(r => r.type === 'Javítás').length,
    minutes: l.reduce((n, r) => n + r.minutes, 0),
    ok: l.filter(r => r.result === 'Megfelelt').length,
    again: l.filter(r => r.result === 'Javításra').length,
    scrap: l.filter(r => r.result === 'Selejt').length,
    products: [...m.values()].sort((a, b) => b.qty - a.qty || b.minutes - a.minutes).slice(0, 10),
  };
}
