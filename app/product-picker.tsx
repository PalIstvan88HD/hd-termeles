'use client';
import { useState } from 'react';
import { filterCatalog, type CatalogItem } from '../lib/catalog';
export default function ProductPicker({
  items,
  value,
  onSelect,
}: {
  items: CatalogItem[];
  value: { product: string; sku?: string };
  onSelect: (p: CatalogItem) => void;
}) {
  const [name, setName] = useState(''),
    [sku, setSku] = useState(''),
    [open, setOpen] = useState(false);
  const found = filterCatalog(
    items.filter(p => p.kind === 'product'),
    name,
    sku,
  );
  return (
    <div className="product-picker">
      <div className="field">
        <span>Termék</span>
        <button type="button" className="product-selected" aria-expanded={open} onClick={() => setOpen(!open)}>
          {value.product
            ? `${value.product}${value.sku ? ' · ' + value.sku : ''}`
            : 'Termék kiválasztása név vagy cikkszám alapján'}{' '}
          <span>▾</span>
        </button>
      </div>
      {open && (
        <div
          className="product-search-panel"
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <div className="form-grid">
            <label className="field">
              <span>Keresés névre</span>
              <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Termék neve…" />
            </label>
            <label className="field">
              <span>Keresés cikkszámra</span>
              <input value={sku} onChange={e => setSku(e.target.value)} placeholder="Cikkszám…" />
            </label>
          </div>
          <p>{found.length} találat</p>
          <div className="product-results" role="group" aria-label="Termék találatok">
            {found.slice(0, 100).map(p => (
              <button
                type="button"
                key={p.id}
                onClick={() => {
                  onSelect(p);
                  setOpen(false);
                  setName('');
                  setSku('');
                }}
              >
                <strong>{p.name}</strong>
                <small>{p.sku || 'Cikkszám még nincs megadva'}</small>
              </button>
            ))}
            {!found.length && <p>Nincs találat. A Termékek és szerszámok menüben vehetsz fel új tételt.</p>}
            {found.length > 100 && <p>Az első 100 találat látható. Szűkítsd a keresést.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
