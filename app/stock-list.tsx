'use client';
import { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Camera, LayoutGrid, List, PackageSearch, Search } from 'lucide-react';
import StockProductCard from './stock-product-card';
import type { State } from '../lib/model';
import {
  defaultStockFilter,
  filterStock,
  normalizeStockFilter,
  stockItems,
  stockSnapshotDate,
  stockTypeLabel,
  type StockFilter,
  type StockItem,
  type StockType,
} from '../lib/stock-list';

const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString('hu-HU', { maximumFractionDigits: 1 }));
const huDate = (d: string) => d.replace(/-/g, '. ') + '.';
const FILTER_KEY = 'hd-keszlet-szuro';

function loadFilter(): StockFilter {
  try {
    return normalizeStockFilter(JSON.parse(localStorage.getItem(FILTER_KEY) ?? '{}'));
  } catch {
    return defaultStockFilter;
  }
}

/** Aktuális készlet: a legfrissebb készlet-Excel tételei listában, képpel, szűrőkkel. */
export default function StockList({ data, onImport }: { data: State; onImport?: () => void }) {
  const stock = data.manufacturing?.stock ?? null;
  const items = useMemo(() => stockItems(data), [data.manufacturing?.stock, data.catalog, data.products]);
  const [filter, setFilter] = useState<StockFilter>(loadFilter);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<StockItem | null>(null);
  const [grid, setGrid] = useState(() => {
    try {
      return localStorage.getItem('hd-keszlet-racs') === '1';
    } catch {
      return false;
    }
  });
  const toggleGrid = (v: boolean) => {
    setGrid(v);
    try {
      localStorage.setItem('hd-keszlet-racs', v ? '1' : '0');
    } catch {
      // nem kritikus
    }
  };
  const set = (patch: Partial<StockFilter>) =>
    setFilter(old => {
      const next = { ...old, ...patch };
      try {
        localStorage.setItem(FILTER_KEY, JSON.stringify({ ...next, search: '' }));
      } catch {
        // a szűrő megjegyzése nem kritikus
      }
      return next;
    });
  const visible = useMemo(() => filterStock(items, filter), [items, filter]);
  const count = (t: StockType) => items.filter(i => i.type === t).length;
  const inStock = items.filter(i => (i.qty ?? 0) > 0).length;
  const zeros = items.filter(i => (i.qty ?? 0) === 0).length;
  const levels: [StockFilter['level'], string, number][] = [
    ['all', 'Mind', items.length],
    ['nonzero', '0 nélkül', items.length - zeros],
    ['zero', 'Csak 0', zeros],
    ['negative', 'Negatív', items.filter(i => (i.qty ?? 0) < 0).length],
  ];

  if (!stock)
    return (
      <section className="panel stock-empty">
        <PackageSearch size={36} />
        <h2>Még nincs betöltött készlet</h2>
        <p>
          Töltsd fel a készlet-Excelt (pl. „Készlet 11.24.xlsx”) az Adatimport → Készlet csempén, vagy másold a hálózati
          mappa <b>keszlet</b> almappájába.
        </p>
        {onImport && (
          <button type="button" className="button primary" onClick={onImport}>
            Készlet importálása
          </button>
        )}
      </section>
    );

  return (
    <section className="stock-list">
      <div className="panel stock-head">
        <div>
          <h2>Legfrissebb készlet</h2>
          <p>
            {stock.name} · készletnap: <b>{huDate(stockSnapshotDate(stock))}</b> · betöltve:{' '}
            {stock.at.slice(0, 16).replace('T', ' ')}
          </p>
        </div>
        <div className="stock-kpis">
          <span>
            <b>{items.length}</b> tétel
          </span>
          <span className="ok">
            <b>{inStock}</b> készleten
          </span>
          <span className="muted">
            <b>{items.length - inStock}</b> nincs készleten
          </span>
        </div>
      </div>

      <div className="panel stock-filters" role="search">
        <label className="stock-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Terméknév vagy cikkszám"
            aria-label="Keresés a készletben"
            value={filter.search}
            onChange={e => set({ search: e.target.value })}
          />
        </label>
        <div className="stock-chips" role="group" aria-label="Típus">
          {(['all', 'cast', 'finished', 'material', 'other'] as const).map(t => (
            <button
              key={t}
              type="button"
              className={'stock-chip' + (filter.type === t ? ' active' : '')}
              aria-pressed={filter.type === t}
              onClick={() => set({ type: t })}
            >
              {t === 'all' ? 'Mind' : stockTypeLabel[t]} <small>{t === 'all' ? items.length : count(t)}</small>
            </button>
          ))}
        </div>
        <div className="stock-chips stock-level" role="group" aria-label="Készlet">
          <span className="stock-chips-label">Készlet:</span>
          {levels.map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              className={'stock-chip' + (filter.level === key ? ' active' : '')}
              aria-pressed={filter.level === key}
              onClick={() => set({ level: key })}
            >
              {label} <small>{n}</small>
            </button>
          ))}
        </div>
        <label>
          Kép
          <select value={filter.image} onChange={e => set({ image: e.target.value as StockFilter['image'] })}>
            <option value="all">Mind</option>
            <option value="with">Van képe</option>
            <option value="without">Nincs képe</option>
          </select>
        </label>
        <label>
          Rendezés
          <select value={filter.sort} onChange={e => set({ sort: e.target.value as StockFilter['sort'] })}>
            <option value="name">Név</option>
            <option value="qty">Mennyiség</option>
            <option value="sku">Cikkszám</option>
          </select>
        </label>
        <button
          type="button"
          className="stock-chip stock-dir active"
          title={
            filter.dir === 'desc' ? 'Csökkenő sorrend – kattintásra növekvő' : 'Növekvő sorrend – kattintásra csökkenő'
          }
          onClick={() => set({ dir: filter.dir === 'desc' ? 'asc' : 'desc' })}
        >
          {filter.dir === 'desc' ? <ArrowDownWideNarrow size={15} /> : <ArrowUpNarrowWide size={15} />}
          {filter.dir === 'desc' ? 'Csökkenő' : 'Növekvő'}
        </button>
        <div className="stock-chips" role="group" aria-label="Nézet">
          <button
            type="button"
            className={'stock-chip' + (!grid ? ' active' : '')}
            aria-pressed={!grid}
            onClick={() => toggleGrid(false)}
          >
            <List size={15} /> Lista
          </button>
          <button
            type="button"
            className={'stock-chip' + (grid ? ' active' : '')}
            aria-pressed={grid}
            onClick={() => toggleGrid(true)}
          >
            <LayoutGrid size={15} /> Rács
          </button>
        </div>
        <span className="stock-count" role="status" aria-live="polite">
          {visible.length} / {items.length} tétel
        </span>
      </div>

      <div className={'panel stock-rows' + (grid ? ' stock-grid' : '')}>
        {visible.map(i => (
          <button
            type="button"
            key={i.sku + '|' + i.name}
            className={'stock-row' + ((i.qty ?? 0) > 0 ? '' : ' zero')}
            title="Termékkarton: készlet, mozgások, öntésterv, rendelések"
            onClick={() => setOpen(i)}
          >
            <div className="stock-thumb">
              {i.image && !failed[i.image.key] ? (
                <img
                  src={'/api/catalog/file?key=' + encodeURIComponent(i.image.key)}
                  alt=""
                  loading="lazy"
                  onError={() => setFailed(old => ({ ...old, [i.image!.key]: true }))}
                />
              ) : (
                <Camera size={22} aria-hidden="true" />
              )}
            </div>
            <div className="stock-name">
              <strong>{i.name.replace(/^\s*test\s+/i, '')}</strong>
              <small>
                {i.sku} · <span className={'stock-type stock-type-' + i.type}>{stockTypeLabel[i.type]}</span>
                {i.product && i.product.name !== i.name ? ' · ' + i.product.name : ''}
              </small>
            </div>
            <div className="stock-qty">
              <b>{fmt(i.qty)}</b>
              <small>{i.unit || (i.type === 'material' ? 'kg' : 'db')}</small>
            </div>
          </button>
        ))}
        {!visible.length && <p className="empty">Nincs a szűrőknek megfelelő tétel.</p>}
      </div>
      {open && <StockProductCard data={data} item={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
