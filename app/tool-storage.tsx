'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CircleCheck,
  CircleAlert,
  Download,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import ImportSuccess from './import-success';
import './tool-storage.css';
import { printLabels } from './location-labels';
import { arms, budapestToday, type State } from '../lib/model';
import { searchKey, type CatalogItem } from '../lib/catalog';
import Choice from './choice';
import {
  addLocations,
  addWarehouse,
  assemblyStatus,
  categoryLabel,
  partOf,
  removeItem,
  saveItem,
  setAssembly,
  stockTools,
  shelfCodes,
  importPlacements,
  locationLabel,
  moveTool,
  occupancy,
  placementLabel,
  placementOf,
  removeLocation,
  removeWarehouse,
  renameWarehouse,
  sortCodes,
  statusLabel,
  storageOf,
  storageSummary,
  updateLocation,
  type MoveTarget,
  type StockTool,
  type StorageCategory,
  type StorageItem,
  type ToolStatus,
  type ToolStorage,
} from '../lib/tool-storage';

export type ToolStorageView = 'map' | 'tools' | 'assemblies' | 'moves';
type Save = (s: State, m: string) => Promise<boolean>;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const statusClass = (s: ToolStatus | 'none') => 'ts-status ts-' + s;
const newItem = (category: 'form' | 'hand'): StorageItem => ({ id: crypto.randomUUID(), category, sku: '', name: '' });
/** Párbeszédablak bezárása Esc billentyűvel. */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
}

export default function ToolStorageManager({
  data,
  save,
  busy,
  view,
}: {
  data: State;
  save: Save;
  busy: boolean;
  view: ToolStorageView;
}) {
  const storage = useMemo(() => storageOf(data.toolStorage), [data.toolStorage]);
  const tools = useMemo(() => stockTools(data.catalog, storage), [data.catalog, storage]);
  const [editing, setEditing] = useState<StorageItem | null>(null);

  const summary = useMemo(() => storageSummary(storage, tools), [storage, tools]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [moving, setMoving] = useState<{ tool: CatalogItem; locationId?: string } | null>(null);

  // A mentést a felső értesítés (toast) jelzi; külön sáv csak az Excel-importnál jelenik meg.
  async function commit(next: ToolStorage, message: string, banner = false) {
    setError('');
    setSuccess('');
    const ok = await save({ ...data, toolStorage: next }, message);
    if (ok && banner) setSuccess(message);
    return ok;
  }
  function attempt<T>(fn: () => T): T | undefined {
    try {
      return fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    }
  }

  return (
    <div className="tool-storage">
      <div className="ts-kpis">
        <Kpi label="Szerszám" value={summary.tools} />
        <Kpi label="Tárhelyen" value={summary.stored} tone="stored" />
        <Kpi label="Gépen" value={summary.machine} tone="machine" />
        <Kpi label="Javításon / kiadva" value={summary.repair + summary.out} tone="repair" />
        <Kpi label="Nincs helye" value={summary.none} tone="none" />
        <Kpi
          label="Foglalt tárhely"
          value={summary.usedLocations}
          suffix={`/ ${summary.locations}`}
          hint={summary.freeSlots === null ? 'van korlátlan tárhely' : `${summary.freeSlots} szabad hely`}
        />
      </div>
      {success && <ImportSuccess title="Elhelyezés mentve" message={success} onDismiss={() => setSuccess('')} />}
      {error && (
        <div role="alert" className="error">
          {error}
          <button className="icon-button" aria-label="Hiba bezárása" onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}
      {!tools.length && (
        <p className="notice">
          Még nincs szerszám. Öntőszerszámot a Termékek és szerszámok menüben, formaszerszámot és kézi szerszámot a
          Szerszámok helye nézetben vehetsz fel.
        </p>
      )}
      {view === 'map' && (
        <WarehouseMap
          storage={storage}
          tools={tools}
          busy={busy}
          attempt={attempt}
          commit={commit}
          onMove={(tool, locationId) => setMoving({ tool, locationId })}
        />
      )}
      {view === 'tools' && (
        <ToolList
          storage={storage}
          tools={tools}
          busy={busy}
          attempt={attempt}
          commit={commit}
          setError={setError}
          onMove={tool => setMoving({ tool })}
          onEdit={setEditing}
        />
      )}
      {view === 'assemblies' && (
        <AssemblyView storage={storage} tools={tools} busy={busy} attempt={attempt} commit={commit} />
      )}
      {editing && (
        <ItemDialog
          item={editing}
          storage={storage}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async item => {
            const next = attempt(() => saveItem(storage, item));
            if (
              next &&
              (await commit(next, `${categoryLabel[item.category]} mentve: ${item.sku.trim()} · ${item.name.trim()}`))
            )
              setEditing(null);
          }}
          onDelete={async () => {
            if (
              !confirm(
                `Törlöd: ${editing.sku} · ${editing.name}? A helye és az összeállításokban való szerepe is törlődik.`,
              )
            )
              return;
            if (await commit(removeItem(storage, editing.id), `Szerszám törölve: ${editing.sku} · ${editing.name}`))
              setEditing(null);
          }}
        />
      )}
      {view === 'moves' && <MoveLog storage={storage} tools={tools} />}
      {moving && (
        <MoveDialog
          storage={storage}
          tool={moving.tool}
          presetLocation={moving.locationId}
          busy={busy}
          onClose={() => setMoving(null)}
          onSave={async target => {
            const r = attempt(() => moveTool(storage, tools, moving.tool.id, target, new Date().toISOString()));
            if (!r) return;
            if (!r.changed) return setMoving(null);
            if (await commit(r.storage, `Szerszám áthelyezve: ${r.tool.sku} · ${r.tool.name}: ${r.from} → ${r.to}`))
              setMoving(null);
          }}
        />
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  suffix,
  hint,
  tone,
}: {
  label: string;
  value: number;
  suffix?: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className={'ts-kpi' + (tone ? ' ts-kpi-' + tone : '')}>
      <span>{label}</span>
      <strong>
        {value.toLocaleString('hu-HU')}
        {suffix && <small> {suffix}</small>}
      </strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

type Shared = {
  storage: ToolStorage;
  tools: StockTool[];
  busy: boolean;
  attempt: <T>(fn: () => T) => T | undefined;
  commit: (next: ToolStorage, message: string, banner?: boolean) => Promise<boolean>;
};

function WarehouseMap({
  storage,
  tools,
  busy,
  attempt,
  commit,
  onMove,
}: Shared & { onMove: (t: CatalogItem, locationId?: string) => void }) {
  const [selected, setSelected] = useState(storage.warehouses[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [rename, setRename] = useState<{ name: string; note: string } | null>(null);
  const [range, setRange] = useState({
    hall: '2',
    rack: 'A',
    colFrom: '1',
    colTo: '1',
    shelfFrom: '1',
    shelfTo: '5',
    capacity: '1',
  });
  const rangeCodes = () =>
    shelfCodes(
      range.hall,
      range.rack,
      Number(range.colFrom),
      Number(range.colTo),
      Number(range.shelfFrom),
      Number(range.shelfTo),
    );
  const rangeField = (key: 'hall' | 'rack' | 'colFrom' | 'colTo' | 'shelfFrom' | 'shelfTo', label: string) => (
    <label key={key}>
      <span>{label}</span>
      <input
        {...(key === 'hall' || key === 'rack'
          ? { maxLength: 10, className: 'ts-short' }
          : { type: 'number', min: 0, className: 'ts-short' })}
        value={range[key]}
        onChange={e => setRange({ ...range, [key]: e.target.value })}
      />
    </label>
  );
  const [openLoc, setOpenLoc] = useState<string | null>(null);
  // matricanyomtatás: kijelölő mód (a csempére kattintás kijelöl), kijelölt tárhely-azonosítók
  const [printSel, setPrintSel] = useState<Set<string> | null>(null);
  const [separate, setSeparate] = useState(true);
  const occ = useMemo(() => occupancy(storage), [storage]);
  const wh = storage.warehouses.find(w => w.id === selected) ?? storage.warehouses[0];
  const locs = sortCodes(storage.locations.filter(l => l.warehouseId === wh?.id));
  const toolById = useMemo(() => new Map(tools.map(t => [t.id, t])), [tools]);
  const stats = (id: string) => {
    const ls = storage.locations.filter(l => l.warehouseId === id);
    const used = ls.filter(l => occ.get(l.id)?.length).length;
    const toolsIn = ls.reduce((n, l) => n + (occ.get(l.id)?.length ?? 0), 0);
    return { count: ls.length, used, toolsIn };
  };
  const loc = storage.locations.find(l => l.id === openLoc);
  return (
    <div className="ts-map">
      <aside className="panel ts-warehouses">
        <div className="panel-head">
          <div>
            <h2>Raktárak</h2>
            <p>
              {storage.warehouses.length} raktár · {storage.locations.length} tárhely
            </p>
          </div>
        </div>
        <ul>
          {storage.warehouses.map(w => {
            const s = stats(w.id);
            const pct = s.count ? Math.round((s.used / s.count) * 100) : 0;
            return (
              <li key={w.id}>
                <button
                  className={w.id === wh?.id ? 'ts-wh active' : 'ts-wh'}
                  onClick={() => {
                    setSelected(w.id);
                    setRename(null);
                  }}
                >
                  <WarehouseIcon size={18} />
                  <span>
                    <strong>{w.name}</strong>
                    <small>
                      {s.count} tárhely · {s.toolsIn} szerszám
                    </small>
                    <i className="ts-fill" aria-hidden="true">
                      <b style={{ width: pct + '%' }} />
                    </i>
                  </span>
                  <em>{pct}%</em>
                </button>
              </li>
            );
          })}
        </ul>
        <form
          className="ts-inline-form"
          onSubmit={async e => {
            e.preventDefault();
            const next = attempt(() => addWarehouse(storage, newName));
            if (next && (await commit(next, `Új raktár: ${newName.trim()}`))) {
              setSelected(next.warehouses.at(-1)!.id);
              setNewName('');
            }
          }}
        >
          <input
            aria-label="Új raktár neve"
            placeholder="Új raktár neve…"
            maxLength={100}
            value={newName}
            onChange={e => setNewName(e.target.value)}
          />
          <button className="button primary" disabled={busy || !newName.trim()}>
            <Plus size={16} /> Raktár
          </button>
        </form>
      </aside>
      <section className="panel ts-locations">
        {!wh ? (
          <div className="ts-empty">
            <WarehouseIcon size={40} />
            <h2>Még nincs raktár</h2>
            <p>
              Vegyél fel egy raktárt (pl. „Főraktár” vagy „Szerszámcsarnok”), majd add hozzá a tárhelyeit (polc, rekesz,
              hely).
            </p>
          </div>
        ) : (
          <>
            <div className="panel-head">
              {rename ? (
                <form
                  className="ts-inline-form"
                  onSubmit={async e => {
                    e.preventDefault();
                    const next = attempt(() => renameWarehouse(storage, wh.id, rename.name, rename.note));
                    if (next && (await commit(next, `Raktár módosítva: ${wh.name} → ${rename.name.trim()}`)))
                      setRename(null);
                  }}
                >
                  <input
                    aria-label="Raktár neve"
                    maxLength={100}
                    value={rename.name}
                    onChange={e => setRename({ ...rename, name: e.target.value })}
                  />
                  <input
                    aria-label="Megjegyzés"
                    placeholder="Megjegyzés (pl. helyszín)"
                    maxLength={1000}
                    value={rename.note}
                    onChange={e => setRename({ ...rename, note: e.target.value })}
                  />
                  <button className="button primary" disabled={busy}>
                    Mentés
                  </button>
                  <button type="button" className="button" onClick={() => setRename(null)}>
                    Mégse
                  </button>
                </form>
              ) : (
                <div>
                  <h2>{wh.name}</h2>
                  <p>
                    {wh.note ? wh.note + ' · ' : ''}
                    {locs.length} tárhely · {locs.filter(l => occ.get(l.id)?.length).length} foglalt
                  </p>
                </div>
              )}
              {!rename && (
                <div className="ts-actions">
                  <button className="button" onClick={() => setPrintSel(printSel ? null : new Set())}>
                    <Printer size={15} /> Matrica nyomtatás
                  </button>
                  <button className="button" onClick={() => setRename({ name: wh.name, note: wh.note ?? '' })}>
                    <Pencil size={15} /> Átnevezés
                  </button>
                  <button
                    className="button danger"
                    disabled={busy}
                    onClick={async () => {
                      if (!confirm(`Törlöd a(z) ${wh.name} raktárt és ${locs.length} üres tárhelyét?`)) return;
                      const next = attempt(() => removeWarehouse(storage, wh.id));
                      if (next) await commit(next, `Raktár törölve: ${wh.name}`);
                    }}
                  >
                    <Trash2 size={15} /> Törlés
                  </button>
                </div>
              )}
            </div>
            <form
              className="ts-range"
              onSubmit={async e => {
                e.preventDefault();
                const r = attempt(() =>
                  addLocations(storage, wh.id, rangeCodes(), range.capacity === '' ? null : Number(range.capacity)),
                );
                if (!r) return;
                if (!r.added)
                  return attempt(() => {
                    throw Error('Ezek a tárhelyek már mind léteznek.');
                  });
                await commit(
                  r.storage,
                  `${wh.name}: ${r.added} új tárhely${r.skipped.length ? ` (${r.skipped.length} már létezett)` : ''}`,
                );
              }}
            >
              <strong>Tárhelyek felvétele</strong>
              {rangeField('hall', 'Csarnok')}
              {rangeField('rack', 'Raktárrendszer')}
              {rangeField('colFrom', 'Oszlop tól')}
              {rangeField('colTo', 'Oszlop ig')}
              {rangeField('shelfFrom', 'Polc tól')}
              {rangeField('shelfTo', 'Polc ig')}
              <label>
                <span>Férőhely / tárhely</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  placeholder="korlátlan"
                  value={range.capacity}
                  onChange={e => setRange({ ...range, capacity: e.target.value })}
                />
              </label>
              <button className="button primary" disabled={busy}>
                <Plus size={16} /> Hozzáadás
              </button>
              <small>
                Minta:{' '}
                {(() => {
                  try {
                    const c = rangeCodes();
                    return c.length > 1 ? `${c[0]} … ${c.at(-1)} (${c.length} db)` : c[0];
                  } catch {
                    return '—';
                  }
                })()}
              </small>
            </form>
            {printSel && (
              <div className="ts-print">
                <strong>Matrica nyomtatás (90 × 25 mm)</strong>
                <span>Kattints a tárhelyekre a kijelöléshez · {printSel.size} kijelölve</span>
                <button type="button" className="button" onClick={() => setPrintSel(new Set(locs.map(l => l.id)))}>
                  Mind
                </button>
                <button type="button" className="button" onClick={() => setPrintSel(new Set())}>
                  Egyik sem
                </button>
                <label>
                  <input type="checkbox" checked={separate} onChange={e => setSeparate(e.target.checked)} /> Külön
                  matrica a vonalkódnak és a névnek
                </label>
                <button
                  type="button"
                  className="button primary"
                  disabled={!printSel.size}
                  onClick={() =>
                    printLabels(
                      locs.filter(l => printSel.has(l.id)).map(l => l.code),
                      separate,
                    )
                  }
                >
                  <Printer size={15} /> Nyomtatás ({printSel.size * (separate ? 2 : 1)} matrica)
                </button>
                <small>A nyomtatási ablakban válaszd ki a címkenyomtatót; papírméret 90 × 25 mm, margó nélkül.</small>
              </div>
            )}
            {locs.length ? (
              <div className="ts-grid">
                {locs.map(l => {
                  const inside = occ.get(l.id) ?? [];
                  const full = l.capacity != null && inside.length >= l.capacity;
                  return (
                    <button
                      key={l.id}
                      className={
                        'ts-cell' +
                        (inside.length ? ' used' : '') +
                        (full ? ' full' : '') +
                        (printSel?.has(l.id) ? ' print-on' : '')
                      }
                      aria-pressed={printSel ? printSel.has(l.id) : undefined}
                      onClick={() =>
                        printSel
                          ? setPrintSel(s => {
                              const n = new Set(s);
                              if (!n.delete(l.id)) n.add(l.id);
                              return n;
                            })
                          : setOpenLoc(l.id)
                      }
                      title={inside.map(id => toolById.get(id)?.name).join(', ') || 'Üres tárhely'}
                    >
                      <span className="ts-code">{l.code}</span>
                      <span className="ts-cap">
                        {inside.length}
                        {l.capacity != null ? ` / ${l.capacity}` : ''}
                      </span>
                      <span className="ts-chips">
                        {inside.slice(0, 3).map(id => (
                          <i key={id}>{toolById.get(id)?.sku || '?'}</i>
                        ))}
                        {inside.length > 3 && <i>+{inside.length - 3}</i>}
                        {!inside.length && <em>üres</em>}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="footnote">
                Ebben a raktárban még nincs tárhely. Add meg a fenti sávban a csarnokot, raktárrendszert, oszlopokat és
                polcokat (pl. 2A-01-01 … 2A-01-05).
              </p>
            )}
          </>
        )}
      </section>
      {loc && (
        <LocationDialog
          key={loc.id}
          storage={storage}
          tools={tools}
          busy={busy}
          attempt={attempt}
          commit={commit}
          locationId={loc.id}
          onClose={() => setOpenLoc(null)}
          onMove={t => {
            setOpenLoc(null);
            onMove(t, loc.id);
          }}
        />
      )}
    </div>
  );
}

function LocationDialog({
  storage,
  tools,
  busy,
  attempt,
  commit,
  locationId,
  onClose,
  onMove,
}: Shared & { locationId: string; onClose: () => void; onMove: (t: CatalogItem) => void }) {
  const loc = storage.locations.find(l => l.id === locationId)!;
  const inside = (occupancy(storage).get(loc.id) ?? [])
    .map(id => tools.find(t => t.id === id))
    .filter(Boolean) as CatalogItem[];
  const [form, setForm] = useState({
    code: loc.code,
    capacity: loc.capacity == null ? '' : String(loc.capacity),
    note: loc.note ?? '',
  });
  const [pick, setPick] = useState('');
  const candidates = tools.filter(t => placementOf(storage, t.id)?.locationId !== loc.id);
  const full = loc.capacity != null && inside.length >= loc.capacity;
  useEscape(onClose);
  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <section className="modal ts-dialog" role="dialog" aria-modal="true" aria-labelledby="ts-loc-title">
        <div className="modal-heading">
          <h2 id="ts-loc-title">Tárhely · {locationLabel(storage, loc.id)}</h2>
          <button className="icon-button" aria-label="Bezárás" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <h3>Szerszámok ezen a tárhelyen</h3>
        {inside.length ? (
          <ul className="ts-inside">
            {inside.map(t => (
              <li key={t.id}>
                <span>
                  <strong>{t.sku}</strong> {t.name}
                  {t.serialNumber && <small> · {t.serialNumber}</small>}
                </span>
                <button className="button" disabled={busy} onClick={() => onMove(t)}>
                  <ArrowRightLeft size={15} /> Kivétel / áthelyezés
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="footnote">A tárhely üres.</p>
        )}
        <form
          className="ts-inline-form"
          onSubmit={async e => {
            e.preventDefault();
            const r = attempt(() =>
              moveTool(storage, tools, pick, { status: 'stored', locationId: loc.id }, new Date().toISOString()),
            );
            if (
              r?.changed &&
              (await commit(r.storage, `Szerszám betárolva: ${r.tool.sku} · ${r.tool.name}: ${r.from} → ${r.to}`))
            )
              setPick('');
          }}
        >
          <select aria-label="Szerszám betárolása" value={pick} onChange={e => setPick(e.target.value)} disabled={full}>
            <option value="">{full ? 'A tárhely megtelt' : 'Szerszám betárolása ide…'}</option>
            {candidates.map(t => (
              <option key={t.id} value={t.id}>
                {t.sku} · {t.name} — most: {placementLabel(storage, placementOf(storage, t.id))}
              </option>
            ))}
          </select>
          <button className="button primary" disabled={busy || !pick || full}>
            Betárolás
          </button>
        </form>
        <h3>Tárhely adatai</h3>
        <form
          className="ts-loc-form"
          onSubmit={async e => {
            e.preventDefault();
            const next = attempt(() =>
              updateLocation(storage, loc.id, {
                code: form.code,
                capacity: form.capacity === '' ? null : Number(form.capacity),
                note: form.note.trim(),
              }),
            );
            if (next && (await commit(next, `Tárhely módosítva: ${locationLabel(storage, loc.id)}`))) onClose();
          }}
        >
          <label className="field">
            <span>Kód</span>
            <input
              required
              maxLength={50}
              value={form.code}
              onChange={e => setForm({ ...form, code: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Férőhely (üres = korlátlan)</span>
            <input
              type="number"
              min={1}
              max={999}
              value={form.capacity}
              onChange={e => setForm({ ...form, capacity: e.target.value })}
            />
          </label>
          <label className="field ts-wide">
            <span>Megjegyzés</span>
            <input maxLength={1000} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          </label>
          <div className="modal-actions ts-wide">
            <button
              type="button"
              className="button danger"
              disabled={busy || inside.length > 0}
              title={inside.length ? 'Csak üres tárhely törölhető' : ''}
              onClick={async () => {
                if (!confirm(`Törlöd a(z) ${loc.code} tárhelyet?`)) return;
                const next = attempt(() => removeLocation(storage, loc.id));
                if (next && (await commit(next, `Tárhely törölve: ${locationLabel(storage, loc.id)}`))) onClose();
              }}
            >
              <Trash2 size={15} /> Tárhely törlése
            </button>
            <button className="button primary" disabled={busy}>
              Mentés
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ToolList({
  storage,
  tools,
  busy,
  attempt,
  commit,
  setError,
  onMove,
  onEdit,
}: Shared & { setError: (s: string) => void; onMove: (t: CatalogItem) => void; onEdit: (i: StorageItem) => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'' | StorageCategory>('');
  const [wh, setWh] = useState('');
  const [status, setStatus] = useState<'' | ToolStatus | 'none'>('');
  const [pending, setPending] = useState<ReturnType<typeof importPlacements> | null>(null);
  const [reading, setReading] = useState(false);
  const rows = tools
    .map(t => {
      const p = placementOf(storage, t.id);
      const loc = storage.locations.find(l => l.id === p?.locationId);
      return { t, p, loc, s: (p?.status ?? 'none') as ToolStatus | 'none' };
    })
    .filter(
      r =>
        (!q ||
          searchKey(`${r.t.sku} ${r.t.name} ${r.t.serialNumber ?? ''} ${r.loc?.code ?? ''}`).includes(searchKey(q))) &&
        (!status || r.s === status) &&
        (!cat || r.t.category === cat) &&
        (!wh || r.loc?.warehouseId === wh),
    );
  async function exportExcel() {
    const { default: write } = await import('write-excel-file/browser');
    await write([
      [
        'Szerszám',
        'Termékkör',
        'Név',
        'Sorozatszám',
        'Állapot',
        'Raktár',
        'Tárhely',
        'Gép/kar',
        'Mióta',
        'Megjegyzés',
      ].map(value => ({ value, fontWeight: 'bold' as const })),
      ...rows.map(r => [
        { value: r.t.sku },
        { value: categoryLabel[r.t.category] },
        { value: r.t.name },
        { value: r.t.serialNumber ?? '' },
        { value: statusLabel[r.s] },
        { value: storage.warehouses.find(w => w.id === r.loc?.warehouseId)?.name ?? '' },
        { value: r.loc?.code ?? '' },
        { value: r.p?.arm ?? '' },
        { value: r.p ? fmtDate(r.p.since) : '' },
        { value: r.p?.note ?? '' },
      ]),
    ]).toFile(`szerszam-tarhelyek-${budapestToday()}.xlsx`);
  }
  async function template() {
    const { default: write } = await import('write-excel-file/browser');
    await write([
      [{ value: 'Szerszám' }, { value: 'Raktár' }, { value: 'Tárhely' }, { value: 'Megjegyzés' }],
      [{ value: tools[0]?.sku ?? 'SZ-001' }, { value: 'Főraktár' }, { value: 'A-01' }, { value: '' }],
    ]).toFile('szerszam-tarhely-import-minta.xlsx');
  }
  return (
    <>
      <section className="panel">
        <div className="ts-toolbar">
          <label className="ts-search">
            <Search size={16} />
            <input
              aria-label="Keresés"
              placeholder="Cikkszám, név, sorozatszám vagy tárhely…"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </label>
          <select aria-label="Raktár" value={wh} onChange={e => setWh(e.target.value)}>
            <option value="">Minden raktár</option>
            {storage.warehouses.map(w => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select aria-label="Állapot" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
            <option value="">Minden állapot</option>
            {(['stored', 'machine', 'repair', 'out', 'none'] as const).map(s => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
          <span className="ts-count">{rows.length} szerszám</span>
          <button className="button primary" disabled={busy} onClick={() => onEdit(newItem('form'))}>
            <Plus size={15} /> Formaszerszám
          </button>
          <button className="button" disabled={busy} onClick={() => onEdit(newItem('hand'))}>
            <Plus size={15} /> Kézi szerszám
          </button>
          <button className="button" onClick={() => exportExcel().catch(e => setError(e.message))}>
            <Download size={15} /> Excel
          </button>
          <label className="button file-button">
            <Upload size={15} /> Elhelyezés Excelből
            <input
              type="file"
              accept=".xls,.xlsx"
              disabled={busy || reading}
              onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setReading(true);
                setPending(null);
                try {
                  const { firstExcelRows } = await import('../lib/excel');
                  setPending(
                    importPlacements(
                      firstExcelRows(await f.arrayBuffer(), f.name),
                      storage,
                      tools,
                      new Date().toISOString(),
                    ),
                  );
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setReading(false);
                }
              }}
            />
          </label>
          <button className="text-button" onClick={() => template().catch(e => setError(e.message))}>
            Minta
          </button>
        </div>
        <Choice
          label="Termékkör"
          size="sm"
          value={cat}
          onChange={setCat}
          options={[
            { value: '' as const, label: 'Minden' },
            ...(['cast', 'form', 'hand'] as const).map(c => ({
              value: c,
              label: `${categoryLabel[c]} (${tools.filter(t => t.category === c).length})`,
            })),
          ]}
        />
        {reading && <p role="status">Feldolgozás…</p>}
        {pending && (
          <div className="catalog-preview">
            <h3>Elhelyezés előnézete</h3>
            <p>
              {pending.moved} szerszám kerül tárhelyre · {pending.newWarehouses} új raktár · {pending.newLocations} új
              tárhely · {pending.errors.length} hiba
            </p>
            {pending.errors.length > 0 && (
              <div className="error">
                Hibás sorok miatt az import nem menthető.
                <br />
                {pending.errors.slice(0, 15).join(' / ')}
              </div>
            )}
            <div className="photo-actions">
              <button
                className="button primary"
                disabled={busy || !!pending.errors.length || !pending.moved}
                onClick={async () => {
                  if (await commit(pending.storage, `Szerszám-elhelyezés Excelből: ${pending.moved} szerszám`, true))
                    setPending(null);
                }}
              >
                Import mentése
              </button>
              <button className="button" onClick={() => setPending(null)}>
                Elvetés
              </button>
            </div>
          </div>
        )}
        <div className="table-wrap">
          <table className="ts-table">
            <thead>
              <tr>
                <th>Cikkszám</th>
                <th>Kör</th>
                <th>Név</th>
                <th>Sorozatszám</th>
                <th>Hely</th>
                <th>Mióta</th>
                <th>Megjegyzés</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 300).map(r => (
                <tr key={r.t.id}>
                  <td>
                    <strong>{r.t.sku}</strong>
                  </td>
                  <td>
                    <span className={'ts-cat ts-cat-' + r.t.category}>{categoryLabel[r.t.category]}</span>
                  </td>
                  <td>
                    {r.t.name}
                    {r.t.category === 'form' && partOf(storage, r.t.id).length > 0 && (
                      <small className="ts-muted"> · {partOf(storage, r.t.id).length} öntőszerszámhoz</small>
                    )}
                  </td>
                  <td>{r.t.serialNumber || '—'}</td>
                  <td>
                    <span className={statusClass(r.s)}>
                      {r.s === 'stored'
                        ? locationLabel(storage, r.p?.locationId)
                        : r.s === 'machine' && r.p?.arm
                          ? `Gépen · ${r.p.arm}`
                          : statusLabel[r.s]}
                    </span>
                  </td>
                  <td>{r.p ? fmtDate(r.p.since) : '—'}</td>
                  <td>{r.p?.note || ''}</td>
                  <td>
                    <button className="button" disabled={busy} onClick={() => onMove(r.t)}>
                      <ArrowRightLeft size={15} /> Áthelyezés
                    </button>
                    {r.t.category !== 'cast' && (
                      <button
                        className="icon-button"
                        aria-label="Szerkesztés"
                        disabled={busy}
                        onClick={() => onEdit((storage.items ?? []).find(i => i.id === r.t.id)!)}
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 300 && <p>Az első 300 szerszám látható. Szűkítsd a keresést.</p>}
      </section>
    </>
  );
}

function MoveLog({ storage, tools }: { storage: ToolStorage; tools: CatalogItem[] }) {
  const [q, setQ] = useState('');
  const byId = new Map(tools.map(t => [t.id, t]));
  const list = [...storage.moves].reverse().filter(m => {
    const t = byId.get(m.toolId);
    return (
      !q ||
      searchKey(`${t?.sku ?? ''} ${t?.name ?? ''} ${m.from} ${m.to} ${m.actor} ${m.note ?? ''}`).includes(searchKey(q))
    );
  });
  return (
    <section className="panel">
      <div className="ts-toolbar">
        <label className="ts-search">
          <Search size={16} />
          <input
            aria-label="Keresés a naplóban"
            placeholder="Szerszám, hely vagy személy…"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </label>
        <span className="ts-count">{list.length} mozgás · az utolsó 5000 marad meg</span>
      </div>
      <div className="table-wrap">
        <table className="ts-table">
          <thead>
            <tr>
              <th>Időpont</th>
              <th>Szerszám</th>
              <th>Honnan</th>
              <th></th>
              <th>Hová</th>
              <th>Ki</th>
              <th>Megjegyzés</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 300).map(m => {
              const t = byId.get(m.toolId);
              return (
                <tr key={m.id}>
                  <td>{fmtDate(m.at)}</td>
                  <td>
                    <strong>{t?.sku ?? 'Törölt szerszám'}</strong> {t?.name}
                  </td>
                  <td className="ts-muted">{m.from}</td>
                  <td aria-hidden="true">→</td>
                  <td>{m.to}</td>
                  <td>{m.actor}</td>
                  <td>{m.note ?? ''}</td>
                </tr>
              );
            })}
            {!list.length && (
              <tr>
                <td colSpan={7} className="ts-muted">
                  Még nincs szerszámmozgás.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MoveDialog({
  storage,
  tool,
  presetLocation,
  busy,
  onClose,
  onSave,
}: {
  storage: ToolStorage;
  tool: CatalogItem;
  presetLocation?: string;
  busy: boolean;
  onClose: () => void;
  onSave: (t: MoveTarget) => void;
}) {
  const current = placementOf(storage, tool.id);
  const occ = occupancy(storage);
  const firstLoc =
    storage.locations.find(l => l.id === current?.locationId) ?? storage.locations.find(l => l.id === presetLocation);
  const [status, setStatus] = useState<ToolStatus | 'none'>(presetLocation ? 'machine' : (current?.status ?? 'stored'));
  const [wh, setWh] = useState(firstLoc?.warehouseId ?? storage.warehouses[0]?.id ?? '');
  const [loc, setLoc] = useState(current?.status === 'stored' ? (current.locationId ?? '') : '');
  const [arm, setArm] = useState(current?.arm ?? '');
  // A megjegyzés a mostani mozgáshoz tartozik, ezért üresen indul.
  const [note, setNote] = useState('');
  const locs = sortCodes(storage.locations.filter(l => l.warehouseId === wh));
  useEscape(onClose);
  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <section className="modal ts-dialog" role="dialog" aria-modal="true" aria-labelledby="ts-move-title">
        <div className="modal-heading">
          <h2 id="ts-move-title">
            {tool.sku} · {tool.name}
          </h2>
          <button className="icon-button" aria-label="Bezárás" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p className="ts-now">
          Jelenleg: <span className={statusClass(current?.status ?? 'none')}>{placementLabel(storage, current)}</span>
        </p>
        <form
          onSubmit={e => {
            e.preventDefault();
            onSave({
              status,
              locationId: status === 'stored' ? loc : null,
              arm: status === 'machine' ? arm : undefined,
              note,
            });
          }}
        >
          <div className="segmented ts-status-pick" role="radiogroup" aria-label="Új hely">
            {(['stored', 'machine', 'repair', 'out', 'none'] as const).map(s => (
              <button
                type="button"
                role="radio"
                aria-checked={status === s}
                key={s}
                className={status === s ? 'selected' : ''}
                onClick={() => setStatus(s)}
              >
                {s === 'none' ? 'Hely törlése' : statusLabel[s]}
              </button>
            ))}
          </div>
          {status === 'stored' && (
            <div className="ts-loc-form">
              <label className="field">
                <span>Raktár</span>
                <select
                  value={wh}
                  onChange={e => {
                    setWh(e.target.value);
                    setLoc('');
                  }}
                >
                  {storage.warehouses.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Tárhely</span>
                <select required value={loc} onChange={e => setLoc(e.target.value)}>
                  <option value="">Válassz…</option>
                  {locs.map(l => {
                    const used = (occ.get(l.id) ?? []).filter(id => id !== tool.id).length;
                    const full = l.capacity != null && used >= l.capacity;
                    return (
                      <option key={l.id} value={l.id} disabled={full}>
                        {l.code} ·{' '}
                        {full ? 'megtelt' : l.capacity == null ? `${used} szerszám` : `${l.capacity - used} szabad`}
                      </option>
                    );
                  })}
                </select>
              </label>
              {!storage.warehouses.length && (
                <p className="footnote ts-wide">Előbb vegyél fel raktárt a Raktárak és tárhelyek menüben.</p>
              )}
            </div>
          )}
          {status === 'machine' && (
            <label className="field">
              <span>Gép / kar</span>
              <select value={arm} onChange={e => setArm(e.target.value)}>
                <option value="">Nincs megadva</option>
                {arms.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Megjegyzés</span>
            <input
              maxLength={1000}
              placeholder={status === 'repair' ? 'pl. javító cég, hiba' : status === 'out' ? 'pl. kinek adtuk ki' : ''}
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="button" onClick={onClose}>
              Mégse
            </button>
            <button className="button primary" disabled={busy || (status === 'stored' && !loc)}>
              Áthelyezés mentése
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** Formaszerszám vagy kézi szerszám felvétele / szerkesztése (saját cikkszám, sorozatszám). */
function ItemDialog({
  item,
  storage,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  item: StorageItem;
  storage: ToolStorage;
  busy: boolean;
  onClose: () => void;
  onSave: (i: StorageItem) => void;
  onDelete: () => void;
}) {
  const [form, setForm] = useState(item);
  const exists = (storage.items ?? []).some(i => i.id === item.id);
  useEscape(onClose);
  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <section className="modal ts-dialog" role="dialog" aria-modal="true" aria-labelledby="ts-item-title">
        <div className="modal-heading">
          <h2 id="ts-item-title">
            {categoryLabel[form.category]} {exists ? 'szerkesztése' : 'felvétele'}
          </h2>
          <button className="icon-button" aria-label="Bezárás" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <form
          className="ts-loc-form"
          onSubmit={e => {
            e.preventDefault();
            onSave(form);
          }}
        >
          <div className="field ts-wide">
            <span>Termékkör</span>
            <Choice
              label="Termékkör"
              size="sm"
              value={form.category}
              onChange={category => setForm({ ...form, category })}
              options={[
                { value: 'form' as const, label: categoryLabel.form },
                { value: 'hand' as const, label: categoryLabel.hand },
              ]}
            />
          </div>
          <label className="field">
            <span>Cikkszám</span>
            <input
              required
              maxLength={100}
              value={form.sku}
              onChange={e => setForm({ ...form, sku: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Sorozatszám</span>
            <input
              maxLength={150}
              value={form.serialNumber ?? ''}
              onChange={e => setForm({ ...form, serialNumber: e.target.value })}
            />
          </label>
          <label className="field ts-wide">
            <span>Megnevezés</span>
            <input
              required
              maxLength={300}
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="field ts-wide">
            <span>Megjegyzés</span>
            <input
              maxLength={2000}
              value={form.note ?? ''}
              onChange={e => setForm({ ...form, note: e.target.value })}
            />
          </label>
          <div className="modal-actions ts-wide">
            {exists && (
              <button type="button" className="button danger" disabled={busy} onClick={onDelete}>
                <Trash2 size={15} /> Törlés
              </button>
            )}
            <button className="button primary" disabled={busy}>
              Mentés
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** Összeállítások: mely formaszerszám-darabokból rakható össze egy öntőszerszám. Egy darab több öntőszerszámhoz is tartozhat. */
function AssemblyView({ storage, tools, busy, attempt, commit }: Shared) {
  const casts = tools.filter(t => t.category === 'cast'),
    forms = tools.filter(t => t.category === 'form');
  const [selected, setSelected] = useState(casts[0]?.id ?? ''),
    [q, setQ] = useState(''),
    [draft, setDraft] = useState<string[] | null>(null);
  const cast = casts.find(c => c.id === selected);
  const parts = draft ?? storage.assemblies?.[selected] ?? [];
  const dirty = draft !== null;
  const status = assemblyStatus({ ...storage, assemblies: { ...storage.assemblies, [selected]: parts } }, selected);
  if (!casts.length)
    return (
      <p className="notice">Még nincs öntőszerszám. Vedd fel a Termékek és szerszámok → Öntőszerszámok menüben.</p>
    );
  return (
    <div className="ts-asm">
      <aside className="panel ts-asm-list">
        <label className="ts-search">
          <Search size={16} />
          <input
            aria-label="Öntőszerszám keresése"
            placeholder="Öntőszerszám…"
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </label>
        <ul>
          {casts
            .filter(c => !q || searchKey(c.sku + ' ' + c.name).includes(searchKey(q)))
            .map(c => {
              const s = assemblyStatus(storage, c.id);
              return (
                <li key={c.id}>
                  <button
                    className={'ts-asm-item' + (c.id === selected ? ' active' : '')}
                    onClick={() => {
                      if (dirty && !confirm('A módosítás nincs mentve. Elveted?')) return;
                      setSelected(c.id);
                      setDraft(null);
                    }}
                  >
                    <strong>{c.sku}</strong>
                    <span>{c.name}</span>
                    <small className={s.parts.length ? (s.ready ? 'ok' : 'warn') : ''}>
                      {s.parts.length ? `${s.available}/${s.parts.length} darab elérhető` : 'nincs összeállítás'}
                    </small>
                  </button>
                </li>
              );
            })}
        </ul>
      </aside>
      <section className="panel ts-asm-detail">
        {cast && (
          <>
            <div className="panel-head">
              <div>
                <h2>
                  {cast.sku} · {cast.name}
                </h2>
              </div>
              {parts.length > 0 && (
                <span className={'ts-asm-ready ' + (status.ready ? 'ok' : 'warn')}>
                  {status.ready ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
                  {status.ready ? 'Összerakható' : `${parts.length - status.available} darab nem elérhető`}
                </span>
              )}
            </div>
            <h3 className="ts-asm-sub">Formaszerszám-darabok · kattints a hozzáadáshoz vagy elvételhez</h3>
            {forms.length ? (
              <div className="ts-asm-chips">
                {forms.map(f => {
                  const on = parts.includes(f.id),
                    others = partOf(storage, f.id).filter(id => id !== selected).length;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={'ts-chip' + (on ? ' on' : '')}
                      aria-pressed={on}
                      title={others ? `Még ${others} öntőszerszámhoz tartozik` : undefined}
                      onClick={() =>
                        setDraft(d => {
                          const cur = d ?? storage.assemblies?.[selected] ?? [];
                          return cur.includes(f.id) ? cur.filter(id => id !== f.id) : [...cur, f.id];
                        })
                      }
                    >
                      <b>{f.sku}</b> {f.name}
                      {others > 0 && <i>+{others}</i>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="notice">
                Még nincs formaszerszám. Vegyél fel a Szerszámok helye nézetben (+ Formaszerszám).
              </p>
            )}
            {parts.length > 0 && (
              <div className="table-wrap">
                <table className="ts-table">
                  <thead>
                    <tr>
                      <th>Darab</th>
                      <th>Sorozatszám</th>
                      <th>Hely</th>
                      <th>Más öntőszerszámban</th>
                    </tr>
                  </thead>
                  <tbody>
                    {status.parts.map(p => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.item?.sku}</strong> {p.item?.name}
                        </td>
                        <td>{p.item?.serialNumber || '—'}</td>
                        <td>
                          <span className={statusClass(p.placement?.status ?? 'none')}>
                            {placementLabel(storage, p.placement)}
                          </span>
                        </td>
                        <td className="ts-muted">
                          {partOf(storage, p.id)
                            .filter(id => id !== selected)
                            .map(id => tools.find(t => t.id === id)?.sku)
                            .join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="photo-actions">
              <button
                className="button primary"
                disabled={busy || !dirty}
                onClick={async () => {
                  const next = attempt(() => setAssembly(storage, selected, parts));
                  if (next && (await commit(next, `Összeállítás mentve: ${cast.sku} · ${parts.length} darab`)))
                    setDraft(null);
                }}
              >
                Összeállítás mentése
              </button>
              {dirty && (
                <button className="button" onClick={() => setDraft(null)}>
                  Elvetés
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
