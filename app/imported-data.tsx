'use client';
// Adatimport alján: a kiválasztott importtípus betöltött adatai egy görgethető ablakban (fájlválasztóval és kereséssel).
import { useMemo, useState } from 'react';
import { Database, Search } from 'lucide-react';
import type { ImportKind } from '../lib/import-actions';
import type { State } from '../lib/model';

type Col = { key: string; label: string; num?: boolean };
type Source = { id: string; name: string; at?: string; cols: Col[]; rows: Record<string, unknown>[] };
const MAX_ROWS = 500;
const fmtCell = (v: unknown) =>
  v === null || v === undefined || v === ''
    ? '—'
    : typeof v === 'number'
      ? v.toLocaleString('hu-HU', { maximumFractionDigits: 2 })
      : typeof v === 'boolean'
        ? v
          ? 'igen'
          : 'nem'
        : Array.isArray(v)
          ? v.join(', ')
          : String(v);
const labels: Record<string, string> = {
  date: 'Dátum',
  arm: 'Öntőkar',
  product: 'Termék',
  kind: 'Típus',
  qty: 'Mennyiség',
  scrap: 'Selejt',
  employee: 'Dolgozó',
  phase: 'Munkafázis',
  sku: 'Cikkszám',
  group: 'Anyagcsoport',
  kg: 'kg',
  name: 'Megnevezés',
  ordered: 'Rendelt',
  ready: 'Kész',
  semi: 'Félkész',
  kell: 'Kell',
  customer: 'Vevő',
  orderDate: 'Rendelés dátuma',
  order: 'Rendelésszám',
  note: 'Megjegyzés',
  due: 'Határidő',
  unit: 'Egység',
  color: 'Szín',
  parent: 'Késztermék',
  component: 'Részalkatrész',
};
const numeric = new Set(['qty', 'scrap', 'kg', 'ordered', 'ready', 'semi', 'kell']);
const hidden = new Set(['row', 'sourceRow', 'key', 'skus', 'id', 'missingSku']);
/** Oszlopok az első néhány sor kulcsaiból (generikus importokhoz). */
function columnsOf(rows: Record<string, unknown>[]): Col[] {
  const keys: string[] = [];
  for (const r of rows.slice(0, 50))
    for (const k of Object.keys(r))
      if (!hidden.has(k) && !keys.includes(k) && (typeof r[k] !== 'object' || r[k] === null)) keys.push(k);
  return keys.map(k => ({ key: k, label: labels[k] ?? k, num: numeric.has(k) }));
}
const byTime = <T extends { at?: string }>(list: T[]) =>
  [...list].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));

export function importSources(data: State, kind: ImportKind): Source[] {
  if (kind === 'production')
    return byTime(data.imports).map(b => ({
      id: b.id,
      name: b.name,
      at: b.at,
      cols: ['date', 'arm', 'product', 'kind', 'qty', 'scrap', 'employee'].map(k => ({
        key: k,
        label: labels[k],
        num: numeric.has(k),
      })),
      rows: (b.records ?? []) as unknown as Record<string, unknown>[],
    }));
  if (kind === 'material')
    return byTime(data.materialImports ?? []).map(b => ({
      id: b.id,
      name: b.name + ' · ' + b.from + ' – ' + b.to,
      at: b.at,
      cols: ['date', 'sku', 'group', 'kg'].map(k => ({ key: k, label: labels[k], num: numeric.has(k) })),
      rows: b.records as unknown as Record<string, unknown>[],
    }));
  if (kind === 'catalog') return [];
  if (kind === 'castingList') {
    const s = data.orderData?.active as unknown as
      | { id?: string; name: string; importedAt?: string; rows?: Record<string, unknown>[] }
      | undefined;
    return s?.rows
      ? [
          {
            id: s.id ?? 'casting',
            name: s.name,
            at: s.importedAt,
            cols: ['name', 'ordered', 'ready', 'semi', 'kell'].map(k => ({
              key: k,
              label: labels[k],
              num: numeric.has(k),
            })),
            rows: s.rows,
          },
        ]
      : [];
  }
  const f = data.manufacturing?.[kind] as unknown as
    | { id?: string; name: string; at?: string; rows?: Record<string, unknown>[] }
    | null
    | undefined;
  return f?.rows ? [{ id: f.id ?? kind, name: f.name, at: f.at, cols: columnsOf(f.rows), rows: f.rows }] : [];
}

export default function ImportedData({ data, kind }: { data: State; kind: ImportKind }) {
  const sources = useMemo(() => importSources(data, kind), [data, kind]),
    [sourceId, setSourceId] = useState(''),
    [query, setQuery] = useState('');
  const source = sources.find(s => s.id === sourceId) ?? sources[0];
  const rows = useMemo(() => {
    if (!source) return [];
    const q = query.trim().toLocaleLowerCase('hu');
    return q
      ? source.rows.filter(r => source.cols.some(c => fmtCell(r[c.key]).toLocaleLowerCase('hu').includes(q)))
      : source.rows;
  }, [source, query]);
  return (
    <section className="imported-data" aria-label="Betöltött adatok">
      <header className="imported-data-head">
        <h3>
          <Database size={17} /> Betöltött adatok
        </h3>
        {sources.length > 1 && (
          <select
            aria-label="Betöltött fájl"
            value={source?.id ?? ''}
            onChange={e => {
              setSourceId(e.target.value);
              setQuery('');
            }}
          >
            {sources.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.at ? ' · ' + new Date(s.at).toLocaleDateString('hu-HU') : ''}
              </option>
            ))}
          </select>
        )}
        {source && (
          <label className="imported-data-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Keresés a sorokban"
              aria-label="Keresés a betöltött sorokban"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </label>
        )}
        {source && (
          <span className="imported-data-count">
            {sources.length === 1 && <b>{source.name} · </b>}
            {rows.length.toLocaleString('hu-HU')} sor
            {rows.length > MAX_ROWS ? ` · az első ${MAX_ROWS} látszik` : ''}
          </span>
        )}
      </header>
      {!source ? (
        <p className="imported-data-empty">Ehhez az importtípushoz még nincs betöltött adat.</p>
      ) : (
        <div className="imported-data-window">
          <table>
            <thead>
              <tr>
                {source.cols.map(c => (
                  <th key={c.key} className={c.num ? 'num' : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, MAX_ROWS).map((r, i) => (
                <tr key={i}>
                  {source.cols.map(c => (
                    <td key={c.key} className={c.num ? 'num' : undefined}>
                      {fmtCell(r[c.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="imported-data-empty">Nincs a keresésnek megfelelő sor.</p>}
        </div>
      )}
    </section>
  );
}
