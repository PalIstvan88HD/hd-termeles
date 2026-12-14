'use client';
import { useState, useRef, useEffect } from 'react';
import { PackageOpen, X, SlidersHorizontal, Search } from 'lucide-react';
import type { State } from '../lib/model';
import { norm } from '../lib/model';
import { inventorySummary, inventoryTotals } from '../lib/material-stock';
import { mergeMaterials } from '../lib/materials';
const groups = [
  { id: 'black', label: 'Fekete' },
  { id: 'white', label: 'Fehér' },
  { id: 'color', label: 'Színes' },
] as const;
type Group = (typeof groups)[number]['id'];
const groupOf = (color: string): Group => {
  const c = norm(color).trim();
  return c === 'fekete' || c === 'black'
    ? 'black'
    : ['feher', 'white', 'natur', 'natural'].includes(c)
      ? 'white'
      : 'color';
};
const fmt = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU', { maximumFractionDigits: 3 }));
/** Felhasználás színcsoportonként (kg) az alapanyag-importból: készletlista hiányában ezt mutatjuk. */
export function materialUsageByGroup(data: State, from: string, to: string) {
  const usage: Record<Group, number> = { black: 0, white: 0, color: 0 };
  let any = false;
  for (const r of mergeMaterials(data.materialImports ?? []))
    if (r.date >= from && r.date <= to) {
      const c = norm(r.group);
      usage[c.startsWith('fekete') ? 'black' : c.startsWith('natur') || c.startsWith('feher') ? 'white' : 'color'] +=
        r.kg;
      any = true;
    }
  return any ? usage : null;
}
export default function MaterialStockCard({
  data,
  onManage,
  onOpenImport,
  month,
}: {
  data: State;
  onManage: () => void;
  /** Készletlista hiányában a csempe az alapanyag-importhoz visz. */
  onOpenImport?: () => void;
  /** A felhasználás hónapja (ÉÉÉÉ-HH), ha nincs készletlista. */
  month?: string;
}) {
  const summary = inventorySummary(data),
    usage =
      !summary.source && month
        ? materialUsageByGroup(
            data,
            month + '-01',
            new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0, 12)).toISOString().slice(0, 10),
          )
        : null,
    [open, setOpen] = useState<Group | null>(null),
    [color, setColor] = useState(''),
    [search, setSearch] = useState(''),
    dialog = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector<HTMLElement>('button,input,select')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'Tab') {
        const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select');
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      trigger.current?.focus();
    };
  }, [open]);
  const groupRows = summary.rows.filter(r => groupOf(r.color) === open),
    label = groups.find(g => g.id === open)?.label ?? '',
    colors = [...new Set(groupRows.map(r => r.color))].sort((a, b) => a.localeCompare(b, 'hu')),
    rows = groupRows.filter(
      r =>
        (!color || r.color === color) &&
        (!search || [r.sku, r.name].some(v => v.toLocaleLowerCase('hu').includes(search.toLocaleLowerCase('hu')))),
    ),
    filtered = inventoryTotals(rows);
  return (
    <>
      <div className="material-stock-tiles" role="group" aria-label="Aktuális alapanyagkészlet színenként">
        {groups.map(group => {
          const materialRows = summary.rows.filter(r => groupOf(r.color) === group.id),
            total = inventoryTotals(materialRows),
            single = total.massKg === null && total.otherTotals.length === 1 ? total.otherTotals[0] : null;
          return (
            <button
              key={group.id}
              className={'stat material-stock-stat material-stock-' + group.id}
              type="button"
              onClick={e => {
                if (!summary.source) {
                  (onOpenImport ?? onManage)();
                  return;
                }
                trigger.current = e.currentTarget;
                setColor('');
                setSearch('');
                setOpen(group.id);
              }}
              aria-label={
                summary.source
                  ? group.label + ' alapanyagkészlet · bontás megnyitása'
                  : group.label + ' alapanyag-felhasználás · alapanyag-import megnyitása'
              }
            >
              <span className="stat-top">
                <span>
                  {group.label} {summary.source ? 'alapanyagkészlet' : 'alapanyag · felhasználás'}
                </span>
                <span className="stat-icon">
                  <PackageOpen />
                </span>
              </span>
              <span className="stat-value">
                {summary.source
                  ? fmt(total.massKg ?? single?.qty ?? (materialRows.length ? null : 0))
                  : usage
                    ? fmt(Math.round(usage[group.id]))
                    : '—'}
                <small>{summary.source ? (total.massKg !== null ? 'kg' : (single?.unit ?? 'kg')) : 'kg'}</small>
              </span>
              <span className="material-stock-sub">
                {summary.source
                  ? `${materialRows.length} figyelt anyag · készletnap: ${summary.source.date}`
                  : usage
                    ? 'A hónap felhasználása · készletlista még nincs betöltve'
                    : 'Erre a hónapra nincs alapanyag-adat'}
              </span>
              <span className="material-stock-link">
                {summary.source
                  ? 'Bontás megnyitása' + (total.missingQuantity || total.missingUnit ? ' · hiányos adat' : '')
                  : 'Alapanyag-import megnyitása'}
              </span>
            </button>
          );
        })}
      </div>
      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setOpen(null);
          }}
        >
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="material-stock-title"
            className="modal material-stock-dialog"
          >
            <div className="panel-head">
              <div>
                <h2 id="material-stock-title">{label} alapanyagkészlet</h2>
                <p>
                  {summary.source
                    ? summary.source.date + ' · ' + summary.source.name
                    : 'Tölts be készletlistát az Alapanyagkészlet menüben.'}
                </p>
              </div>
              <button className="icon-button" aria-label="Készletbontás bezárása" onClick={() => setOpen(null)}>
                <X />
              </button>
            </div>
            <div className="inventory-total-chips">
              {filtered.massKg !== null && <strong>{fmt(filtered.massKg)} kg</strong>}
              {filtered.otherTotals.map(t => (
                <strong key={t.unit}>
                  {fmt(t.qty)} {t.unit}
                </strong>
              ))}
            </div>
            <div className="inventory-filters">
              <label>
                <Search size={16} />
                <input
                  aria-label="Alapanyag keresése a készletbontásban"
                  type="search"
                  placeholder="Anyagnév vagy cikkszám"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </label>
              <label>
                Szín
                <select aria-label="Készletbontás színszűrője" value={color} onChange={e => setColor(e.target.value)}>
                  <option value="">Minden szín</option>
                  {colors.map(c => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <button
                className="button"
                onClick={() => {
                  setOpen(null);
                  onManage();
                }}
              >
                <SlidersHorizontal size={16} />
                Megjelenített anyagok
              </button>
            </div>
            {!!(filtered.missingQuantity || filtered.missingUnit || filtered.negative) && (
              <p className="notice">
                {filtered.missingQuantity ? `${filtered.missingQuantity} anyag készlete nem ismert. ` : ''}
                {filtered.missingUnit ? `${filtered.missingUnit} anyagnál mértékegységet kell megadni a menüben. ` : ''}
                {filtered.negative ? 'A negatív forráskészlet ellenőrizendő.' : ''}A kilogramm csak az ismert
                tömegadatokat összesíti.
              </p>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Alapanyag</th>
                    <th>Szín</th>
                    <th>Készleten</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                        <small>{r.sku}</small>
                      </td>
                      <td>{r.color}</td>
                      <td className="num">
                        {fmt(r.qty)} {r.unit || '· nincs egység'}
                        {!r.present && <small>Nincs a legutóbbi listán</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && (
              <p className="notice">
                Nincs a szűrésnek megfelelő figyelt alapanyag. A Megjelenített anyagok gombbal választhatsz.
              </p>
            )}
            <p className="footnote">
              {open === 'white' ? 'A Fehér csoport a Natúr néven tárolt alapanyagokat is tartalmazza. ' : ''}
              {open === 'color'
                ? 'A Színes csoport a fekete, fehér és natúr kivételével minden figyelt anyagot tartalmaz, a még besorolatlan tételeket is. '
                : ''}
              A menüben kijelölt alapanyagok legutóbbi készletpillanatképe. Nem fogyás és nem számított készlet. A
              különböző mértékegységeket nem adjuk össze.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
