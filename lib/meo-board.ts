// Üzemi TV · MEO-hibatábla: az időszak hibás darabjai (selejt, javításra, értékcsökkent) darabban, selejtsúlyban (kg) és
// értékben (Ft), a legutóbbi hibák képpel, hibával, súllyal és a valószínű gyártóval, valamint személyes rangsor.
// Gyártó: a MEO-adat (SharePoint) nem tartalmazza, ezért a gyártási adatokból keressük: a termék utolsó öntése az
// ellenőrzés napján vagy az előtte lévő 7 napban; a gyártási sor kollégája, ennek hiányában aki aznap azon a karon dolgozott.
import { findProduct, normText, type FieldItem, type QualityCheck } from './field';
import { unitPrice } from './tv-field';
import type { CatalogItem } from './catalog';
import { dateAdd } from './model';

export type MeoDefect = {
  id: string;
  at: string;
  product: string;
  sku: string;
  image?: string;
  result: 'scrap' | 'repair';
  /** Selejt / Javításra / Értékcsökkent */
  label: string;
  defect: string;
  note: string;
  serial: string;
  kg: number | null;
  value: number | null;
  /** a valószínű gyártók (gyártási adatokból); üres, ha nincs adat */
  people: string[];
  arms: string[];
  /** a gyártás napja (ÉÉÉÉ-HH-NN), ha megtaláltuk */
  made: string;
  by: string;
};
export type MeoBoard = {
  from: string;
  to: string;
  checked: number;
  ok: number;
  okRate: number | null;
  scrap: number;
  repair: number;
  kg: number;
  value: number | null;
  /** hibás darab ár nélkül (az értékben nem szerepel) */
  unpriced: number;
  /** hibás darab, amelyhez a gyártási adatokból nem találtunk gyártót */
  unknownMaker: number;
  items: MeoDefect[];
  people: { name: string; count: number; scrap: number; kg: number; value: number | null }[];
  defects: { name: string; count: number }[];
};

const plain = (s: string) => normText(s).replace(/^test\s+/, '');
const day = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(iso));

/**
 * Gyártókereső: termék + ellenőrzési nap → az utolsó öntés napja (legfeljebb 7 nappal korábbi), a karok és az aznapi
 * karon dolgozók. `actuals`: gyártási sorok (dátum, kar, termék); `staff`: [dátum, kolléga, kar, …] sorok.
 */
export function makerFinder(
  actuals: { date: string; arm: string; product: string; employee?: string }[],
  staff: [string, string, string, ...unknown[]][],
) {
  const byProduct = new Map<string, { date: string; arm: string; employee: string }[]>();
  for (const a of actuals) {
    const k = plain(a.product);
    if (!k) continue;
    const l = byProduct.get(k) ?? [];
    l.push({ date: a.date, arm: a.arm, employee: (a.employee ?? '').trim() });
    byProduct.set(k, l);
  }
  const people = new Map<string, Set<string>>();
  for (const [d, name, arm] of staff) {
    const k = d + '|' + arm;
    if (!people.has(k)) people.set(k, new Set());
    people.get(k)!.add(name);
  }
  return (product: string, checkDay: string) => {
    const from = dateAdd(checkDay, -7);
    const l = (byProduct.get(plain(product)) ?? []).filter(x => x.date <= checkDay && x.date >= from);
    const made = l
      .map(x => x.date)
      .sort()
      .at(-1);
    if (!made) return null;
    const that = l.filter(x => x.date === made),
      arms = [...new Set(that.map(x => x.arm))].sort(),
      named = [...new Set(that.map(x => x.employee).filter(Boolean))];
    return {
      made,
      arms,
      people: (named.length ? named : [...new Set(arms.flatMap(a => [...(people.get(made + '|' + a) ?? [])]))]).sort(),
    };
  };
}

const labelOf = (i: FieldItem<QualityCheck>) =>
  i.data.result === 'scrap' ? 'Selejt' : i.data.note.startsWith('Értékcsökkent') ? 'Értékcsökkent' : 'Javításra';

/** A MEO-hibatábla a [from, to] napokra (budapesti nap); `max` legutóbbi hiba részletesen. */
export function meoBoard(
  items: FieldItem<QualityCheck>[],
  catalog: CatalogItem[],
  findMaker: ReturnType<typeof makerFinder>,
  from: string,
  to: string,
  max = 6,
): MeoBoard {
  const rows = items.filter(i => day(i.createdAt) >= from && day(i.createdAt) <= to);
  const products = catalog.filter(c => c.kind === 'product' && c.sku);
  const bad: MeoDefect[] = rows
    .filter(i => i.data.result !== 'ok')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(i => {
      const price = unitPrice(catalog, i.data.sku, i.data.product),
        p =
          (i.data.sku && findProduct(products, i.data.sku)) ||
          products.find(c => plain(c.name) === plain(i.data.product)),
        m = findMaker(i.data.product, day(i.createdAt));
      return {
        id: i.id,
        at: i.createdAt,
        product: i.data.product || i.data.sku,
        sku: i.data.sku,
        image: p?.attachments.find(a => a.type.startsWith('image/'))?.key,
        result: i.data.result === 'scrap' ? 'scrap' : 'repair',
        label: labelOf(i),
        defect: i.data.defect,
        note: i.data.note,
        serial: i.data.serial ?? '',
        kg: i.data.scrapKg ?? null,
        value: price === null ? null : price * i.data.qty,
        people: m?.people ?? [],
        arms: m?.arms ?? [],
        made: m?.made ?? '',
        by: i.by,
      };
    });
  const sumValue = (l: MeoDefect[]) =>
    l.some(d => d.value !== null) ? l.reduce((n, d) => n + (d.value ?? 0), 0) : null;
  const byPerson = new Map<string, MeoDefect[]>();
  for (const d of bad) for (const n of d.people) byPerson.set(n, [...(byPerson.get(n) ?? []), d]);
  const byDefect = new Map<string, number>();
  for (const d of bad) byDefect.set(d.defect || 'Nincs megadva', (byDefect.get(d.defect || 'Nincs megadva') ?? 0) + 1);
  const ok = rows.filter(i => i.data.result === 'ok').length;
  return {
    from,
    to,
    checked: rows.length,
    ok,
    okRate: rows.length ? (ok / rows.length) * 100 : null,
    scrap: bad.filter(d => d.result === 'scrap').length,
    repair: bad.filter(d => d.result === 'repair').length,
    kg: bad.reduce((n, d) => n + (d.kg ?? 0), 0),
    value: sumValue(bad),
    unpriced: bad.filter(d => d.value === null).length,
    unknownMaker: bad.filter(d => !d.people.length).length,
    items: bad.slice(0, max),
    people: [...byPerson.entries()]
      .map(([name, l]) => ({
        name,
        count: l.length,
        scrap: l.filter(d => d.result === 'scrap').length,
        kg: l.reduce((n, d) => n + (d.kg ?? 0), 0),
        value: sumValue(l),
      }))
      .sort((a, b) => b.count - a.count || b.kg - a.kg || a.name.localeCompare(b.name, 'hu')),
    defects: [...byDefect.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  };
}
