// Üzemi TV · MEO és karbantartás: a nyitott selejt / javítandó tételek (egy tétel egy dia), a havi MEO-összesítő
// (darab, érték, csapat, hiba, termék) és a bent lévő hibabejelentések. Tiszta függvények (a TV-végpont és a teszt hívja).
import { dateAdd } from './model';
import type { CatalogItem } from './catalog';
import type { AfterworkSummary } from './sp-meo-map';
import {
  findProduct,
  itemCode,
  maintenanceCategories,
  statusLabels,
  type FieldItem,
  type MaintenanceTicket,
  type QualityCheck,
} from './field';

export type TvMeoItem = {
  id: string;
  code: string;
  kind: 'scrap' | 'repair';
  product: string;
  sku: string;
  /** a termék egyedi azonosítója (címke) */
  serial?: string;
  /** aki rögzítette (SharePoint) */
  by?: string;
  qty: number;
  defect: string;
  note: string;
  team: string;
  people: string[];
  photo: string | null;
  /** a termék képe a cikktörzsből (ha nincs fotó) */
  image?: string;
  at: string;
  value: number | null;
};
export type TvMeoStats = {
  month: string;
  checked: number;
  ok: number;
  repair: number;
  scrap: number;
  okRate: number | null;
  scrapValue: number | null;
  /** Selejt + javításra súlya a SharePoint SelejtSuly mezőből (kg). */
  kg: number;
  repairValue: number | null;
  /** ár nélküli selejt / javítandó darab (az értékben nem szerepel) */
  unpriced: number;
  teams: { name: string; people: string[]; scrap: number; repair: number; value: number | null }[];
  defects: { name: string; qty: number }[];
  products: { name: string; qty: number; kg: number; value: number | null }[];
  /** kollégánként (a tétel minden gyártójánál a teljes darab számít) */
  people: { name: string; scrap: number; repair: number }[];
  /** az utómunka-lista összesítője ugyanarra az időszakra */
  afterwork?: AfterworkSummary;
};
export type TvMaintItem = {
  id: string;
  code: string;
  category: string;
  asset: string;
  fault: string;
  description: string;
  status: MaintenanceTicket['status'];
  statusLabel: string;
  priority: MaintenanceTicket['priority'];
  assignee: string;
  photo: string | null;
  at: string;
  doneAt: string | null;
};

/** Nettó egységár a cikktörzsből (ERP eladási ár, különben webáruházas nettó); a 2-es/3-as cikkszám egymásra illeszkedik. */
export function unitPrice(catalog: CatalogItem[], sku: string, name: string): number | null {
  const products = catalog.filter(c => c.kind === 'product' && c.sku);
  const p = (sku && findProduct(products, sku)) || (name && products.find(c => c.name === name)) || null;
  return p?.erp?.net ?? p?.webPrice?.saleNet ?? p?.webPrice?.net ?? null;
}
const firstPhoto = (photos: { key: string; tag?: string }[]) =>
  (photos.find(p => p.tag !== 'label') ?? photos[0])?.key ?? null;

/** Nyitott selejt- és javítandó tételek (a gyűjtőben lévők), a legfrissebb elöl; legfeljebb `max`. */
export function tvMeoItems(items: FieldItem<QualityCheck>[], catalog: CatalogItem[], max = 30): TvMeoItem[] {
  return items
    .filter(i => i.data.status !== 'done' && (i.data.queue === 'scrap' || i.data.queue === 'afterwork'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, max)
    .map(i => {
      const price = unitPrice(catalog, i.data.sku, i.data.product),
        products = catalog.filter(c => c.kind === 'product' && c.sku),
        image = (
          (i.data.sku && findProduct(products, i.data.sku)) ||
          products.find(c => c.name === i.data.product)
        )?.attachments.find(a => a.type.startsWith('image/'))?.key;
      return {
        id: i.id,
        code: itemCode(i),
        kind: i.data.queue === 'scrap' ? 'scrap' : 'repair',
        product: i.data.product || i.data.sku,
        sku: i.data.sku,
        serial: i.data.serial,
        by: i.by,
        qty: i.data.qty,
        defect: i.data.defect,
        note: i.data.note,
        team: i.data.team,
        people: i.data.people,
        photo: firstPhoto(i.data.photos),
        image,
        at: i.createdAt,
        value: price === null ? null : price * i.data.qty,
      };
    });
}

/** A hónap (ÉÉÉÉ-HH) MEO-összesítője (TV). */
export const tvMeoStats = (
  items: FieldItem<QualityCheck>[],
  catalog: CatalogItem[],
  month: string,
  teams: { name: string; members: string[] }[] = [],
): TvMeoStats => ({ ...meoSummary(items, catalog, month + '-01', month + '-31', teams), month });
/** MEO-összesítő időszakra: selejt és javítandó darab, érték, csapatonként, kollégánként, hibánként, termékenként. */
export function meoSummary(
  items: FieldItem<QualityCheck>[],
  catalog: CatalogItem[],
  from: string,
  to: string,
  teams: { name: string; members: string[] }[] = [],
): TvMeoStats {
  const day = (i: FieldItem<QualityCheck>) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(i.createdAt));
  const rows = items.filter(i => day(i) >= from && day(i) <= to);
  const month = from.slice(0, 7);
  const sum = (f: (i: FieldItem<QualityCheck>) => boolean) => rows.filter(f).reduce((n, i) => n + i.data.qty, 0);
  const bad = rows.filter(i => i.data.result !== 'ok');
  const priceOf = (i: FieldItem<QualityCheck>) => unitPrice(catalog, i.data.sku, i.data.product);
  const value = (list: FieldItem<QualityCheck>[]) => {
    const priced = list.filter(i => priceOf(i) !== null);
    return priced.length ? priced.reduce((n, i) => n + priceOf(i)! * i.data.qty, 0) : null;
  };
  const group = <T>(
    key: (i: FieldItem<QualityCheck>) => string,
    make: (k: string, l: FieldItem<QualityCheck>[]) => T,
  ) => {
    const m = new Map<string, FieldItem<QualityCheck>[]>();
    for (const i of bad) {
      const k = key(i) || '—';
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()].map(([k, l]) => make(k, l));
  };
  const qty = (l: FieldItem<QualityCheck>[], r?: QualityCheck['result']) =>
    l.filter(i => !r || i.data.result === r).reduce((n, i) => n + i.data.qty, 0);
  const total = sum(() => true);
  return {
    month,
    checked: total,
    ok: sum(i => i.data.result === 'ok'),
    repair: sum(i => i.data.result === 'repair'),
    scrap: sum(i => i.data.result === 'scrap'),
    okRate: total ? (sum(i => i.data.result === 'ok') / total) * 100 : null,
    scrapValue: value(bad.filter(i => i.data.result === 'scrap')),
    kg: bad.reduce((n, i) => n + (i.data.scrapKg ?? 0), 0),
    repairValue: value(bad.filter(i => i.data.result === 'repair')),
    unpriced: bad.filter(i => priceOf(i) === null).reduce((n, i) => n + i.data.qty, 0),
    teams: group(
      i => i.data.team || i.data.people.join(' + '),
      (name, l) => ({
        name,
        people: teams.find(t => t.name === name)?.members ?? l[0].data.people,
        scrap: qty(l, 'scrap'),
        repair: qty(l, 'repair'),
        value: value(l.filter(i => i.data.result === 'scrap')),
      }),
    ).sort((a, b) => b.scrap + b.repair - (a.scrap + a.repair) || a.name.localeCompare(b.name, 'hu')),
    defects: group(
      i => i.data.defect,
      (name, l) => ({ name, qty: qty(l) }),
    ).sort((a, b) => b.qty - a.qty),
    products: group(
      i => i.data.product || i.data.sku,
      (name, l) => ({ name, qty: qty(l), kg: l.reduce((n, i) => n + (i.data.scrapKg ?? 0), 0), value: value(l) }),
    ).sort((a, b) => b.qty - a.qty),
    people: [...new Set(bad.flatMap(i => i.data.people))]
      .map(name => {
        const l = bad.filter(i => i.data.people.includes(name));
        return { name, scrap: qty(l, 'scrap'), repair: qty(l, 'repair') };
      })
      .sort((a, b) => b.scrap + b.repair - (a.scrap + a.repair) || a.name.localeCompare(b.name, 'hu')),
  };
}

/**
 * Bent lévő hibabejelentések (új, ütemezve, javítás alatt) és az elmúlt `doneDays` napban javítottak; az öntéstervi
 * szerszámcserék nem (azok a Szerszámcserék diákon vannak). Sorrend: sürgősség, majd a vezető sorrendje.
 */
export function tvMaintItems(items: FieldItem<MaintenanceTicket>[], now: Date, doneDays = 2, max = 30): TvMaintItem[] {
  const since = now.getTime() - doneDays * 864e5;
  const doneAt = (i: FieldItem<MaintenanceTicket>) =>
    [...i.data.events].reverse().find(e => e.text.startsWith('Kész'))?.at ?? i.updatedAt;
  const prio = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
  const stage = { progress: 0, queued: 1, new: 2, done: 3, rejected: 4 } as const;
  return items
    .filter(i => !i.data.source?.startsWith('plan:'))
    .filter(i => (i.data.status === 'done' ? Date.parse(doneAt(i)) >= since : i.data.status !== 'rejected'))
    .sort(
      (a, b) =>
        stage[a.data.status] - stage[b.data.status] ||
        prio[a.data.priority] - prio[b.data.priority] ||
        a.data.rank - b.data.rank,
    )
    .slice(0, max)
    .map(i => ({
      id: i.id,
      code: itemCode(i),
      category: maintenanceCategories.find(c => c.key === i.data.category)?.label ?? '',
      asset: i.data.asset,
      fault: i.data.faultType,
      description: i.data.description,
      status: i.data.status,
      statusLabel:
        i.data.status === 'progress'
          ? 'Javítás alatt'
          : i.data.status === 'done'
            ? 'Javítva'
            : statusLabels[i.data.status],
      priority: i.data.priority,
      assignee: i.data.assignee,
      photo: firstPhoto(i.data.photos),
      at: i.createdAt,
      doneAt: i.data.status === 'done' ? doneAt(i) : null,
    }));
}

// ---------------- Biztonság, ünnepeltek ----------------
const dayNum = (d: string) => Date.parse(d + 'T12:00:00Z') / 864e5;
const addDays = dateAdd;
export type TvSafety = { days: number; since: string; record: number };
/** Napok baleset nélkül az utolsó baleset napjától; record = a kézzel megadott eddigi rekord (0 = nincs megadva). */
export function tvSafety(s: { lastAccident?: string; accidentRecord?: number }, today: string): TvSafety | null {
  if (!s.lastAccident || s.lastAccident > today) return null;
  const days = Math.round(dayNum(today) - dayNum(s.lastAccident));
  return { days, since: s.lastAccident, record: s.accidentRecord ?? 0 };
}
export type TvCelebrations = {
  /** date: HH-NN; age: hány éves lesz (ha a születési év ismert) */
  birthdays: { name: string; date: string; today: boolean; age: number | null }[];
  newcomers: { name: string; joined: string; role: string }[];
  /** ha a héten nincs születésnap: a legközelebbi(ek); days = hány nap múlva */
  next: { name: string; date: string; days: number; age: number | null }[];
  /** a legrégebbi kollégák (adatlapon megadott belépéssel): teljes évek és az utolsó évforduló óta eltelt napok */
  seniority: { name: string; joined: string; years: number; days: number }[];
};
export const SENIORITY_COUNT = 6;
/** ÉÉÉÉ, HH-NN → napszám; a nem létező nap (02-29 nem szökőévben) átfordul 03-01-re */
const dayOf = (year: number, md: string) =>
  Date.UTC(year, Number(md.slice(0, 2)) - 1, Number(md.slice(3, 5)), 12) / 864e5;
/**
 * A hét születésnaposai (ma és a következő 6 nap; ha nincs, a legközelebbi), a legrégebbi kollégák és az elmúlt 30 nap új kollégái. Belépés: az adatlapon megadott nap,
 * ennek hiányában az első beosztott nap – de csak ha a beosztás-előzmény régebbi (különben mindenki „új” lenne).
 */
export function tvCelebrations(
  names: string[],
  profiles: Record<string, { birthday?: string; joined?: string; role?: string }>,
  shifts: { date: string; name: string }[],
  today: string,
  keyOf: (n: string) => string,
): TvCelebrations {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i)),
    week = days.map(d => d.slice(5));
  // a születési dátum ÉÉÉÉ-HH-NN (vagy régebbi adatnál csak HH-NN): a hónap-nap számít, az évből az életkor
  const birthdays = names
    .filter(n => profiles[keyOf(n)]?.birthday && week.includes(profiles[keyOf(n)].birthday!.slice(-5)))
    .map(n => {
      const b = profiles[keyOf(n)].birthday!,
        md = b.slice(-5),
        on = days[week.indexOf(md)];
      return {
        name: n,
        date: md,
        today: md === today.slice(5),
        age: b.length === 10 ? Number(on.slice(0, 4)) - Number(b.slice(0, 4)) : null,
      };
    })
    .sort((a, b) => week.indexOf(a.date) - week.indexOf(b.date) || a.name.localeCompare(b.name, 'hu'));
  const first = new Map<string, string>();
  let earliest = '';
  for (const s of shifts) {
    if (!s.name) continue;
    if (!earliest || s.date < earliest) earliest = s.date;
    const k = keyOf(s.name);
    if (!first.has(k) || s.date < first.get(k)!) first.set(k, s.date);
  }
  const from = addDays(today, -30);
  const newcomers = names
    .map(n => {
      const p = profiles[keyOf(n)];
      const inferred = first.get(keyOf(n));
      const joined = p?.joined || (inferred && earliest && dayNum(inferred) - dayNum(earliest) > 30 ? inferred : '');
      return { name: n, joined: joined ?? '', role: p?.role ?? '' };
    })
    .filter(x => x.joined && x.joined >= from && x.joined <= today)
    .sort((a, b) => b.joined.localeCompare(a.joined));
  // legközelebbi születésnap (csak ha a héten nincs): mindenki, aki a legkorábbi ilyen napon ünnepel
  const t = dayNum(today),
    year = Number(today.slice(0, 4));
  const upcoming = birthdays.length
    ? []
    : names
        .filter(n => /^(\d{4}-)?\d{2}-\d{2}$/.test(profiles[keyOf(n)]?.birthday ?? ''))
        .map(n => {
          const b = profiles[keyOf(n)].birthday!,
            md = b.slice(-5),
            y = dayOf(year, md) >= t ? year : year + 1;
          return {
            name: n,
            date: md,
            days: Math.round(dayOf(y, md) - t),
            age: b.length === 10 ? y - Number(b.slice(0, 4)) : null,
          };
        })
        .sort((a, b) => a.days - b.days || a.name.localeCompare(b.name, 'hu'));
  const next = upcoming.filter(x => x.days === upcoming[0]?.days);
  const seniority = names
    .map(n => ({ name: n, joined: profiles[keyOf(n)]?.joined ?? '' }))
    .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.joined) && x.joined <= today)
    .sort((a, b) => a.joined.localeCompare(b.joined) || a.name.localeCompare(b.name, 'hu'))
    .slice(0, SENIORITY_COUNT)
    .map(x => {
      const md = x.joined.slice(5),
        y = dayOf(year, md) <= t ? year : year - 1;
      return { ...x, years: y - Number(x.joined.slice(0, 4)), days: Math.round(t - dayOf(y, md)) };
    });
  return { birthdays, newcomers, next, seniority };
}
