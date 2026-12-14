'use client';
import { useState, useRef } from 'react';
import { Upload, PackageOpen, Search, Check, Plus, ChevronDown, ChevronRight } from 'lucide-react';
import type { State } from '../lib/model';
import MaterialStockChart from './material-stock-chart';
import { stockKey } from '../lib/manufacturing';
import {
  inventoryMaterials,
  currentInventory,
  inventorySource,
  inventoryUnits,
  inventoryUnit,
  materialColor,
  applyInventorySnapshot,
  type InventoryMaterial,
  type InventoryUnit,
} from '../lib/material-stock';
const fmt = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU', { maximumFractionDigits: 3 }));
export default function MaterialStockManager({
  data,
  busy,
  save,
  today,
}: {
  data: State;
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
  today: string;
}) {
  const [changes, setChanges] = useState<Record<string, Partial<InventoryMaterial>>>({}),
    [search, setSearch] = useState(''),
    [hideZero, setHideZero] = useState(() => readFlag('hd-alapanyag-0', true)),
    [listOpen, setListOpen] = useState(() => readFlag('hd-alapanyag-lista', true)),
    [color, setColor] = useState(''),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [date, setDate] = useState(today),
    [allMaterials, setAllMaterials] = useState(false),
    [sumDuplicates, setSumDuplicates] = useState(false),
    [defaultUnit, setDefaultUnit] = useState<InventoryUnit>(''),
    fileInput = useRef<HTMLInputElement>(null),
    lock = useRef(false),
    locked = busy || working;
  const source = inventorySource(data),
    items = inventoryMaterials(data),
    registered = new Set(items.map(i => i.id)),
    extra = (source?.rows ?? []).filter(r => !registered.has(stockKey(r))),
    colors = [...new Set(currentInventory(data).map(i => changes[i.id]?.color ?? i.color))].sort((a, b) =>
      a.localeCompare(b, 'hu'),
    );
  const rows = currentInventory(data)
    .filter(
      r =>
        (!color || r.color === color) &&
        (!hideZero || (r.qty ?? 0) !== 0) &&
        (!search || [r.name, r.sku].some(v => v.toLocaleLowerCase('hu').includes(search.toLocaleLowerCase('hu')))),
    )
    .map(r => ({ ...r, ...changes[r.id] }));
  async function store(next: State, text: string) {
    if (locked || lock.current) return false;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    try {
      if (!(await save(next, text))) throw Error('A mentés nem sikerült. A választott beállítások megmaradtak.');
      setMessage(text);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  async function read(file: File) {
    if (locked || lock.current) return;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    try {
      if (file.size > 25000000) throw Error('Legfeljebb 25 MB-os készletlista tölthető fel.');
      if (
        !/^20\d\d-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date
      )
        throw Error('Érvényes készletnapot adj meg az importbeállításokban.');
      const { readManufacturingGrid, stockColumns, parseStockGrid } = await import('../lib/manufacturing-import');
      const bytes = await file.arrayBuffer();
      const grid = readManufacturingGrid(bytes, file.name, 'stock'),
        keys = grid.headers.map(h =>
          h
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, ''),
        );
      if (keys.includes('tipus') && keys.includes('datum') && keys.includes('termekcsoport'))
        throw Error('Ez költség- vagy felhasználási export. Aktuális készletlistát tölts fel.');
      if (defaultUnit && !/(kg|db)$/.test(keys[stockColumns(grid).qty] ?? '')) {
        const at = keys.findIndex(k => ['mertekegyseg', 'me', 'egyseg', 'unit', 'uom'].includes(k));
        if (at < 0) {
          grid.headers.push('Mértékegység');
          grid.rows = grid.rows.map(r => [
            ...Array.from({ length: grid.headers.length - 1 }, (_, i) => r[i] ?? null),
            defaultUnit,
          ]);
        } else
          grid.rows = grid.rows.map(r =>
            r[at]
              ? r
              : Array.from({ length: grid.headers.length }, (_, i) => (i === at ? defaultUnit : (r[i] ?? null))),
          );
      }
      const cols = stockColumns(grid);
      if (cols.qty < 0 || (cols.sku < 0 && cols.name < 0))
        throw Error('Készletmennyiség, valamint cikkszám vagy anyagnév oszlop szükséges.');
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
          .map(v => v.toString(16).padStart(2, '0'))
          .join(''),
        parsed = parseStockGrid(grid, file.name, hash, date, cols, sumDuplicates);
      if (parsed.errors.length) throw Error(parsed.errors.slice(0, 6).join(' '));
      const next = applyInventorySnapshot(data, parsed.file, allMaterials);
      if (!(await save(next, 'Alapanyag-készletpillanatkép betöltve · ' + file.name)))
        throw Error('A készlet mentése nem sikerült. A korábbi készlet maradt érvényes.');
      setMessage(
        file.name +
          ' · ' +
          parsed.file.rows.length +
          ' készlettétel mentve · ' +
          inventoryMaterials(next).filter(i => !registered.has(i.id)).length +
          ' új alapanyag felvéve.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  function update(id: string, value: Partial<InventoryMaterial>) {
    setChanges(old => ({ ...old, [id]: { ...old[id], ...value } }));
  }
  async function persist() {
    const next = {
      ...data,
      materialInventory: {
        ...data.materialInventory,
        items: items.map(i => ({
          ...i,
          ...changes[i.id],
          color: (changes[i.id]?.color ?? i.color).trim() || 'Nincs besorolva',
        })),
      },
    };
    if (await store(next, 'Megjelenített alapanyagok, színek és egységek mentve')) setChanges({});
  }
  return (
    <div className="inventory-manager">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <PackageOpen size={25} />
              Alapanyagkészlet
            </h2>
            <p>{source ? `${source.date} · ${source.name}` : 'Még nincs aktuális készletlista.'}</p>
          </div>
          <button type="button" className="button primary" disabled={locked} onClick={() => fileInput.current?.click()}>
            <Upload size={16} />
            Készletlista importálása
          </button>
        </div>
        <p className="footnote">
          Alapból az Adatimport menüben betöltött SharePoint-készletet olvassuk. Az itt betöltött külön alapanyaglista
          nem módosítja a gyártási termékek készletét. Minden import új pillanatkép; ismételt feltöltéssel nem
          duplázódik a mennyiség.
        </p>
        <input
          type="file"
          ref={fileInput}
          hidden
          accept=".xls,.xlsx"
          aria-label="Alapanyag-készletfájl kiválasztása"
          disabled={locked}
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void read(f);
          }}
        />
        <details className="inventory-import-options">
          <summary title="Készletnap, fájltartalom, hiányzó mértékegység és külön raktárhelyek összeadása">
            Import beállításai
          </summary>
          <div className="form-grid">
            <label className="field">
              Készlet napja
              <input type="date" required value={date} disabled={locked} onChange={e => setDate(e.target.value)} />
            </label>
            <label className="field">
              Ha nincs egység a fájlban
              <select
                value={defaultUnit}
                disabled={locked}
                onChange={e => setDefaultUnit(e.target.value as InventoryUnit)}
              >
                <option value="">Nem feltételezünk egységet</option>
                {inventoryUnits.map(u => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="check-field">
            <input
              type="checkbox"
              checked={allMaterials}
              disabled={locked}
              onChange={e => setAllMaterials(e.target.checked)}
            />
            A fájl kizárólag alapanyagokat tartalmaz · minden új tétel alapanyag
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={sumDuplicates}
              disabled={locked}
              onChange={e => setSumDuplicates(e.target.checked)}
            />
            Azonos cikkszámú sorok külön készlethelyek · összeadhatók
          </label>
        </details>
        {data.materialInventory?.snapshot && (
          <button
            type="button"
            className="text-button"
            disabled={locked}
            onClick={() =>
              void store(
                { ...data, materialInventory: { ...data.materialInventory!, snapshot: null, items } },
                'A közös SharePoint-készlet használata visszaállítva',
              )
            }
          >
            Közös SharePoint-készlet használata
          </button>
        )}
        {working && (
          <p className="notice" role="status">
            Ellenőrzés és mentés…
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="photo-success" role="status">
            <Check size={16} />
            {message}
          </p>
        )}
      </section>
      <MaterialStockChart data={data} />
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <button
                type="button"
                className="text-button"
                aria-expanded={listOpen}
                onClick={() => setListOpen(saveFlag('hd-alapanyag-lista', !listOpen))}
              >
                {listOpen ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
              </button>
              Megjelenített alapanyagok
            </h2>
            <p>A kijelölt anyagok kerülnek az áttekintő csempéjére. A színszűrő a listát szűri.</p>
          </div>
          <button
            className="button primary"
            disabled={locked || !Object.keys(changes).length}
            onClick={() => void persist()}
          >
            Beállítások mentése
          </button>
        </div>
        {listOpen && (
          <>
            <div className="inventory-filters">
              <label>
                <Search size={16} />
                <input
                  aria-label="Alapanyag keresése"
                  placeholder="Név vagy cikkszám"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </label>
              <label>
                Szín
                <select aria-label="Alapanyagok színszűrője" value={color} onChange={e => setColor(e.target.value)}>
                  <option value="">Minden szín</option>
                  {colors.map(c => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={hideZero}
                  onChange={e => setHideZero(saveFlag('hd-alapanyag-0', e.target.checked))}
                />
                0 készletűek elrejtése
              </label>
            </div>
            <div className="inventory-bulk-actions">
              <button
                className="text-button"
                disabled={locked}
                onClick={() => rows.forEach(r => update(r.id, { visible: true }))}
              >
                Láthatók kijelölése
              </button>
              <button
                className="text-button"
                disabled={locked}
                onClick={() => rows.forEach(r => update(r.id, { visible: false }))}
              >
                Láthatók kijelölésének törlése
              </button>
              <button
                className="text-button"
                disabled={locked || !rows.some(r => !r.unit)}
                onClick={() => rows.filter(r => !r.unit).forEach(r => update(r.id, { unit: 'kg' }))}
              >
                Hiányzó egységek beállítása: kg
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Csempén</th>
                    <th>Alapanyag</th>
                    <th>Szín</th>
                    <th>Készleten</th>
                    <th>Egység</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={r.name + ' megjelenítése'}
                          checked={r.visible}
                          disabled={locked}
                          onChange={e => update(r.id, { visible: e.target.checked })}
                        />
                      </td>
                      <td>
                        <strong>{r.name}</strong>
                        <small>
                          {r.sku}
                          {!r.present ? ' · nincs a legutóbbi listán' : ''}
                        </small>
                      </td>
                      <td>
                        <input
                          className="inventory-color-input"
                          aria-label={r.name + ' színe'}
                          value={r.color}
                          maxLength={100}
                          disabled={locked || !!r.sourceColor}
                          list="material-colors"
                          onChange={e => update(r.id, { color: e.target.value })}
                        />
                      </td>
                      <td className="num">{fmt(r.qty)}</td>
                      <td>
                        <select
                          aria-label={r.name + ' mértékegysége'}
                          value={r.unit}
                          disabled={locked || !!r.sourceUnit}
                          onChange={e => update(r.id, { unit: e.target.value as InventoryUnit })}
                        >
                          <option value="">Nincs megadva</option>
                          {inventoryUnits.map(u => (
                            <option key={u}>{u}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <datalist id="material-colors">
              {[
                'Natúr',
                'Fekete',
                'Fehér',
                'Piros',
                'Kék',
                'Zöld',
                'Sárga',
                'Narancs',
                'Szürke',
                'Barna',
                'Gránit',
                'Antracit',
                'Nincs besorolva',
              ].map(c => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
            {!rows.length && (
              <p className="notice">
                Nincs a szűrésnek megfelelő alapanyag. Új anyagot az alábbi besorolásból vagy alapanyag-készletfájlból
                vehetsz át.
              </p>
            )}
          </>
        )}
      </section>
      <details className="panel inventory-unclassified">
        <summary title="A készletlistán szereplő, még nem alapanyagként nyilvántartott tételek">
          Új tételek besorolása · {extra.length}
        </summary>
        <p className="footnote">
          Az egyértelmű alapanyagcsoportokat és új 101… anyagcikkszámokat automatikusan felismerjük. Más új alapanyagot
          itt jelölhetsz ki; készterméket ne sorolj át.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Készlettétel</th>
                <th>Csoport</th>
                <th>Mennyiség</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {extra
                .filter(
                  r =>
                    !search ||
                    [r.name, r.sku].some(v => v.toLocaleLowerCase('hu').includes(search.toLocaleLowerCase('hu'))),
                )
                .slice(0, 300)
                .map(r => (
                  <tr key={stockKey(r)}>
                    <td>
                      {r.name}
                      <small>{r.sku}</small>
                    </td>
                    <td>{r.group || '—'}</td>
                    <td>
                      {fmt(r.qty)} {r.unit || ''}
                    </td>
                    <td>
                      <button
                        className="button"
                        disabled={locked}
                        onClick={() =>
                          void store(
                            {
                              ...data,
                              materialInventory: {
                                ...data.materialInventory,
                                items: [
                                  ...items,
                                  {
                                    id: stockKey(r),
                                    sku: r.sku,
                                    name: r.name || r.sku,
                                    color: materialColor(r),
                                    unit: inventoryUnit(r.unit),
                                    visible: true,
                                  },
                                ],
                              },
                            },
                            r.name + ' alapanyagként felvéve',
                          )
                        }
                      >
                        <Plus size={16} />
                        Alapanyagként felveszem
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** Összecsukás / szűrő megjegyzése a böngészőben (nem kritikus, ha nem sikerül). */
export function readFlag(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
export function saveFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // nem kritikus
  }
  return value;
}
