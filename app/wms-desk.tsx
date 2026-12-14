'use client';
// Raktár a gépen: készlet raktár / tárhely / tétel szerint, raktári feladatok (kiszállítás, várt beérkezés,
// anyagigény, Excel-import), mozgásnapló ellenmozgással, leltár jóváhagyása, raktárak, tárhelyek és szerepkörök.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import MeoBook from './meo-book';
import {
  docsFromRows,
  fmtQty,
  moveLabels,
  parseQty,
  remaining,
  roleLabels,
  taskCode,
  taskLabels,
  taskStatusLabels,
  type Move,
  type StockSummary,
  type WhKind,
  type WmsConfig,
  type WmsCount,
  type WmsRole,
  type WmsTask,
} from '../lib/wms';
import type { State } from '../lib/model';

type Meta = {
  me: string;
  roles: WmsRole[];
  config: WmsConfig;
  products: { sku: string; name: string; unit: string }[];
};
/** Jóváhagyói műveletnél a szerver műszakvezetői PIN-t kérhet: bekérjük, feloldjuk, és a kérés egyszer megismétlődik. */
async function unlockLead(): Promise<boolean> {
  const pin = window.prompt('Jóváhagyói művelet: add meg a műszakvezetői PIN-kódot.');
  if (!pin) return false;
  const r = await fetch('/api/lead', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'unlock', pin }),
  });
  if (!r.ok) window.alert(((await r.json().catch(() => ({}))) as { error?: string }).error || 'Hibás PIN-kód.');
  return r.ok;
}
async function call<T>(url: string, init?: RequestInit, retry = true): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; locked?: boolean };
  if (r.status === 403 && j.locked && retry && (await unlockLead())) return call<T>(url, init, false);
  if (!r.ok) throw Error(j.error || 'A kérés nem sikerült (' + r.status + ').');
  return j;
}
const get = <T,>(view: string, extra = '') => call<T>(`/api/wms?view=${view}${extra}`);
const post = <T,>(body: Record<string, unknown>) =>
  call<T>('/api/wms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const whKinds: Record<WhKind, string> = {
  production: 'Csarnok (gyártás)',
  finished: 'Késztermék',
  raw: 'Alapanyag',
  scrap: 'Selejt',
  transit: 'Úton (virtuális)',
};
type Section = 'stock' | 'tasks' | 'moves' | 'counts' | 'setup';
const sections: [Section, string][] = [
  ['stock', 'Készlet'],
  ['tasks', 'Feladatok'],
  ['moves', 'Mozgásnapló'],
  ['counts', 'Leltár'],
  ['setup', 'Raktárak és jogok'],
];

export default function WmsDesk({ data }: { data: State }) {
  const [section, setSection] = useState<Section>('stock'),
    [meta, setMeta] = useState<Meta | null>(null),
    [error, setError] = useState(''),
    [msg, setMsg] = useState('');
  const loadMeta = useCallback(
    () =>
      get<Meta>('meta')
        .then(setMeta)
        .catch(e => setError(e.message)),
    [],
  );
  useEffect(() => void loadMeta(), [loadMeta]);
  const run = async (f: () => Promise<string | void>) => {
    setError('');
    setMsg('');
    try {
      const m = await f();
      if (m) setMsg(m);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="panel wms-desk">
      <div className="panel-head">
        <div>
          <h2>Raktár (PDA)</h2>
          <p>
            A készlet a PDA-s mozgások összege. Telefonon / PDA-n: <b>/m</b> → Raktár menük. Szerepköröd:{' '}
            {meta ? meta.roles.map(r => roleLabels[r]).join(', ') || 'nincs' : '…'}
          </p>
        </div>
        <div className="segmented" role="tablist">
          {sections.map(([k, label]) => (
            <button key={k} type="button" className={section === k ? 'selected' : ''} onClick={() => setSection(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          {msg}
        </div>
      )}
      {meta && section === 'stock' && <StockSection meta={meta} />}
      {meta && section === 'tasks' && <TaskSection meta={meta} run={run} />}
      {meta && section === 'moves' && <MoveSection meta={meta} run={run} />}
      {meta && section === 'counts' && <CountSection meta={meta} run={run} />}
      {meta && section === 'setup' && <SetupSection meta={meta} data={data} run={run} reload={loadMeta} />}
    </section>
  );
}

const whName = (c: WmsConfig, code: string) => c.warehouses.find(w => w.code === code)?.name ?? code;

type StockLine = { sku: string; name: string; unit: string; lot: string; wh: string; loc: string };
/** Készletsor új mennyisége (0 = törlés); a különbség leltárkorrekcióként könyvelődik. */
const adjust = (l: StockLine, qty: number, note = '') =>
  post<{ moves: Move[] }>({ action: 'adjust', adjust: { ...l, qty, note, opId: crypto.randomUUID() } });

function NewStockLine({ meta, onDone }: { meta: Meta; onDone: (msg: string) => void }) {
  const stores = meta.config.warehouses.filter(w => w.kind !== 'transit');
  const [sku, setSku] = useState(''),
    [wh, setWh] = useState(stores[0]?.code ?? ''),
    [loc, setLoc] = useState(''),
    [lot, setLot] = useState(''),
    [qty, setQty] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const w = stores.find(x => x.code === wh);
  const product = meta.products.find(p => p.sku === sku.trim() || p.name === sku.trim());
  return (
    <form
      className="wms-newline"
      onSubmit={async e => {
        e.preventDefault();
        const n = parseQty(qty);
        if (!n || n <= 0) return setError('Adj meg pozitív mennyiséget.');
        setBusy(true);
        setError('');
        try {
          const l = {
            sku: product?.sku ?? sku.trim(),
            name: product?.name ?? '',
            unit: product?.unit ?? 'db',
            lot: lot.trim(),
            wh,
            loc: loc.trim(),
          };
          // meglévő sorhoz hozzáadás: a jelenlegi mennyiség + az új
          const cur = await get<{ stock: StockSummary[] }>('stock').then(
            r =>
              r.stock
                .find(s => s.sku === l.sku)
                ?.rows.filter(x => x.wh === l.wh && x.loc === l.loc && x.lot === l.lot)
                .reduce((s, x) => s + x.qty, 0) ?? 0,
          );
          await adjust(l, cur + n, note.trim());
          onDone(`${l.sku}: +${fmtQty(n, l.unit)} → ${whName(meta.config, wh)}${l.loc ? ' / ' + l.loc : ''}`);
          setSku('');
          setLot('');
          setQty('');
          setNote('');
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        list="wms-products"
        placeholder="Cikkszám vagy név"
        value={sku}
        onChange={e => setSku(e.target.value)}
        required
      />
      <datalist id="wms-products">
        {meta.products.map(p => (
          <option key={p.sku} value={p.sku} label={p.name} />
        ))}
      </datalist>
      <select value={wh} onChange={e => setWh(e.target.value)} aria-label="Raktár">
        {stores.map(x => (
          <option key={x.code} value={x.code}>
            {x.name}
          </option>
        ))}
      </select>
      {w?.locations.length ? (
        <select value={loc} onChange={e => setLoc(e.target.value)} aria-label="Tárhely" required>
          <option value="">Tárhely…</option>
          {w.locations.map(x => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      ) : null}
      <input placeholder="Tétel / sarzs (nem kötelező)" value={lot} onChange={e => setLot(e.target.value)} />
      <input
        placeholder={'Mennyiség' + (product ? ' (' + product.unit + ')' : '')}
        inputMode="decimal"
        value={qty}
        onChange={e => setQty(e.target.value)}
        required
        style={{ width: '9em' }}
      />
      <input placeholder="Megjegyzés" value={note} onChange={e => setNote(e.target.value)} />
      <button className="button primary" disabled={busy}>
        + Hozzáadás
      </button>
      {product && <small className="filter-info">{product.name}</small>}
      {error && <span className="error">{error}</span>}
    </form>
  );
}
/** Egy készletsor mennyisége helyben javítható; Enter vagy kilépés ment. */
function QtyCell({ value, unit, onSave }: { value: number; unit: string; onSave: (n: number) => Promise<unknown> }) {
  const [v, setV] = useState(String(value)),
    [busy, setBusy] = useState(false);
  useEffect(() => setV(String(value)), [value]);
  return (
    <span className="wms-qtycell">
      <input
        aria-label="Mennyiség"
        inputMode="decimal"
        value={v}
        disabled={busy}
        onClick={e => e.stopPropagation()}
        onChange={e => setV(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setV(String(value));
        }}
        onBlur={async () => {
          const n = parseQty(v);
          if (n === null || n < 0 || n === value) return setV(String(value));
          setBusy(true);
          try {
            await onSave(n);
          } catch {
            setV(String(value));
          } finally {
            setBusy(false);
          }
        }}
      />{' '}
      {unit}
    </span>
  );
}

function StockSection({ meta }: { meta: Meta }) {
  const [stock, setStock] = useState<StockSummary[] | null>(null),
    [q, setQ] = useState(''),
    [open, setOpen] = useState<string | null>(null),
    [adding, setAdding] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const load = () => get<{ stock: StockSummary[] }>('stock').then(r => setStock(r.stock));
  useEffect(() => void load(), []);
  const canEdit = meta.roles.includes('approver');
  async function save(l: StockLine, from: number, to: number) {
    setError('');
    setMsg('');
    try {
      await adjust(l, to);
      setMsg(
        `${l.sku}${l.lot ? ' · ' + l.lot : ''}: ${fmtQty(from, l.unit)} → ${fmtQty(to, l.unit)} (leltárkorrekció)`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
      throw e;
    }
  }
  const list = useMemo(
    () =>
      (stock ?? []).filter(s =>
        (s.name + ' ' + s.sku + ' ' + s.rows.map(r => r.lot).join(' ')).toLowerCase().includes(q.toLowerCase()),
      ),
    [stock, q],
  );
  return (
    <>
      <div className="filters">
        <input placeholder="Keresés: cikkszám, név, raklap, sarzs" value={q} onChange={e => setQ(e.target.value)} />
        <button className="button" onClick={() => void load()}>
          <RefreshCw size={15} /> Frissítés
        </button>
        <span className="filter-info">{stock ? list.length + ' cikk' : 'Betöltés…'}</span>
        {canEdit && (
          <button className="button primary" onClick={() => setAdding(a => !a)}>
            + Új készletsor
          </button>
        )}
      </div>
      {canEdit && (
        <p className="filter-info">
          Egy cikkre kattintva a sorai szerkeszthetők és törölhetők. Minden javítás leltárkorrekcióként kerül a
          mozgásnaplóba (ott ellenmozgással visszavonható).
        </p>
      )}
      {adding && (
        <NewStockLine
          meta={meta}
          onDone={m => {
            setMsg(m);
            void load();
          }}
        />
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          {msg}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cikk</th>
              <th className="num">Összes</th>
              <th className="num">Kiadható</th>
              <th className="num">Foglalt</th>
              <th className="num">Zárolt</th>
              <th className="num">Úton</th>
            </tr>
          </thead>
          <tbody>
            {list.map(s => (
              <Fragment key={s.sku}>
                <tr onClick={() => setOpen(open === s.sku ? null : s.sku)} style={{ cursor: 'pointer' }}>
                  <td>
                    <strong>{s.name || s.sku}</strong> <small>{s.sku}</small>
                  </td>
                  <td className="num">{fmtQty(s.total, s.unit)}</td>
                  <td className="num">
                    <strong>{fmtQty(s.available, s.unit)}</strong>
                  </td>
                  <td className="num">{fmtQty(s.reserved, s.unit)}</td>
                  <td className="num">{fmtQty(s.blocked, s.unit)}</td>
                  <td className="num">{fmtQty(s.transit, s.unit)}</td>
                </tr>
                {open === s.sku &&
                  s.rows.map(r => (
                    <tr key={r.wh + r.loc + r.lot} className="wms-subrow">
                      <td>
                        {whName(meta.config, r.wh)}
                        {r.loc && ' / ' + r.loc} {r.lot && <small>· {r.lot}</small>}{' '}
                        {r.blocked && <span className="badge neutral">zárolt</span>}
                      </td>
                      <td className="num">
                        {canEdit ? (
                          <QtyCell
                            value={r.qty}
                            unit={r.unit}
                            onSave={n =>
                              save(
                                { sku: s.sku, name: s.name, unit: r.unit, lot: r.lot, wh: r.wh, loc: r.loc },
                                r.qty,
                                n,
                              )
                            }
                          />
                        ) : (
                          fmtQty(r.qty, r.unit)
                        )}
                      </td>
                      <td colSpan={3} />
                      <td className="num">
                        {canEdit && (
                          <button
                            type="button"
                            className="fb-mini fb-del"
                            title="Készletsor törlése"
                            aria-label="Készletsor törlése"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `${s.name || s.sku}${r.lot ? ' · ' + r.lot : ''} – ${whName(meta.config, r.wh)}${r.loc ? ' / ' + r.loc : ''}: ${fmtQty(r.qty, r.unit)} törlése (leltárkorrekció)?`,
                                )
                              )
                                void save(
                                  { sku: s.sku, name: s.name, unit: r.unit, lot: r.lot, wh: r.wh, loc: r.loc },
                                  r.qty,
                                  0,
                                ).catch(() => {});
                            }}
                          >
                            🗑
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type Draft = {
  type: 'ship' | 'receipt' | 'issue';
  doc: string;
  partner: string;
  fromWh: string;
  toWh: string;
  lines: { sku: string; qty: string }[];
};
const emptyDraft = (c: WmsConfig): Draft => ({
  type: 'ship',
  doc: '',
  partner: '',
  fromWh: c.warehouses.find(w => w.kind === 'finished')?.code ?? '',
  toWh: '',
  lines: [{ sku: '', qty: '' }],
});
function TaskSection({ meta, run }: { meta: Meta; run: (f: () => Promise<string | void>) => Promise<void> }) {
  const c = meta.config;
  const [tasks, setTasks] = useState<WmsTask[]>([]),
    [draft, setDraft] = useState<Draft | null>(null),
    [importType, setImportType] = useState<'ship' | 'receipt'>('ship'),
    [showDone, setShowDone] = useState(false);
  const load = () => get<{ tasks: WmsTask[] }>('tasks', '&days=30').then(r => setTasks(r.tasks));
  useEffect(() => void load(), []);
  const product = (sku: string) => meta.products.find(p => p.sku === sku);
  const setType = (type: Draft['type']) =>
    setDraft(
      d =>
        d && {
          ...d,
          type,
          fromWh:
            type === 'ship'
              ? (c.warehouses.find(w => w.kind === 'finished')?.code ?? '')
              : type === 'issue'
                ? (c.warehouses.find(w => w.kind === 'raw')?.code ?? '')
                : '',
          toWh:
            type === 'receipt'
              ? (c.warehouses.find(w => w.kind === 'raw')?.code ?? '')
              : type === 'issue'
                ? (c.warehouses.find(w => w.kind === 'production')?.code ?? '')
                : '',
        },
    );
  const list = tasks.filter(t => showDone || t.status === 'open' || t.status === 'ready');
  return (
    <>
      <div className="section-tools">
        <div>
          <button className="button primary" onClick={() => setDraft(emptyDraft(c))}>
            + Új feladat (kiszállítás, beérkezés, anyagigény)
          </button>
          <select
            value={importType}
            onChange={e => setImportType(e.target.value as 'ship' | 'receipt')}
            aria-label="Import típusa"
          >
            <option value="ship">Kiszállítási bizonylatok</option>
            <option value="receipt">Beérkezési (beszerzési) bizonylatok</option>
          </select>
          <label className="button file-button">
            <Upload size={15} /> Excel-import
            <input
              type="file"
              accept=".xls,.xlsx"
              onChange={e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                void run(async () => {
                  const XLSX = await import('xlsx');
                  const book = XLSX.read(await f.arrayBuffer());
                  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[book.SheetNames[0]]);
                  const docs = docsFromRows(rows, importType);
                  if (!docs.length)
                    throw Error(
                      'Nem találtam bizonylatsort. Oszlopok: Bizonylatszám, Vevő/Szállító, Cikkszám, Megnevezés, Mennyiség, Mértékegység.',
                    );
                  const r = await post<{ tasks: WmsTask[] }>({ action: 'tasks', tasks: docs });
                  await load();
                  return `${r.tasks.length} bizonylat betöltve (a már meglévők nem jöttek létre újra).`;
                });
              }}
            />
          </label>
        </div>
        <label className="check-field">
          <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> Lezártak is (30
          nap)
        </label>
      </div>
      {draft && (
        <div className="panel wms-draft">
          <div className="form-grid">
            <label className="field">
              <span>Típus</span>
              <select value={draft.type} onChange={e => setType(e.target.value as Draft['type'])}>
                <option value="ship">Kiszállítás (vevői rendelés)</option>
                <option value="receipt">Várt beérkezés (beszállító)</option>
                <option value="issue">Anyagigény (alapanyag a gyártásba)</option>
              </select>
            </label>
            <label className="field">
              <span>Bizonylatszám</span>
              <input value={draft.doc} onChange={e => setDraft({ ...draft, doc: e.target.value })} />
            </label>
            <label className="field">
              <span>{draft.type === 'ship' ? 'Vevő' : draft.type === 'receipt' ? 'Szállító' : 'Megjegyzés'}</span>
              <input value={draft.partner} onChange={e => setDraft({ ...draft, partner: e.target.value })} />
            </label>
            <label className="field">
              <span>{draft.type === 'receipt' ? 'Célraktár' : 'Kiadó raktár'}</span>
              <select
                value={draft.type === 'receipt' ? draft.toWh : draft.fromWh}
                onChange={e =>
                  setDraft(
                    draft.type === 'receipt'
                      ? { ...draft, toWh: e.target.value }
                      : { ...draft, fromWh: e.target.value },
                  )
                }
              >
                {c.warehouses
                  .filter(w => w.kind !== 'transit')
                  .map(w => (
                    <option key={w.code} value={w.code}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <datalist id="wms-products">
            {meta.products.map(p => (
              <option key={p.sku} value={p.sku}>
                {p.name}
              </option>
            ))}
          </datalist>
          {draft.lines.map((l, i) => (
            <div key={i} className="form-grid wms-draft-line">
              <label className="field">
                <span>Cikkszám</span>
                <input
                  list="wms-products"
                  value={l.sku}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      lines: draft.lines.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)),
                    })
                  }
                />
                <small>{product(l.sku)?.name ?? ''}</small>
              </label>
              <label className="field">
                <span>Mennyiség ({product(l.sku)?.unit ?? 'db / kg'})</span>
                <input
                  inputMode="decimal"
                  value={l.qty}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      lines: draft.lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)),
                    })
                  }
                />
              </label>
            </div>
          ))}
          <div className="photo-actions">
            <button
              className="button"
              onClick={() => setDraft({ ...draft, lines: [...draft.lines, { sku: '', qty: '' }] })}
            >
              + Sor
            </button>
            <button className="button" onClick={() => setDraft(null)}>
              Mégse
            </button>
            <button
              className="button primary"
              onClick={() =>
                void run(async () => {
                  const lines = draft.lines
                    .filter(l => l.sku.trim())
                    .map(l => {
                      const qty = parseQty(l.qty);
                      if (!qty || qty <= 0) throw Error(l.sku + ': add meg a mennyiséget.');
                      const p = product(l.sku.trim());
                      return { sku: l.sku.trim(), name: p?.name ?? '', unit: p?.unit ?? 'db', qty, lot: '' };
                    });
                  if (!lines.length) throw Error('Adj meg legalább egy sort.');
                  await post({
                    action: 'task',
                    task: {
                      type: draft.type,
                      doc: draft.doc,
                      partner: draft.partner,
                      fromWh: draft.type === 'receipt' ? '' : draft.fromWh,
                      toWh: draft.type === 'ship' ? '' : draft.toWh,
                      note: '',
                      lines,
                    },
                  });
                  setDraft(null);
                  await load();
                  return 'A feladat elkészült, a PDA-n megjelent.';
                })
              }
            >
              Feladat létrehozása
            </button>
          </div>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Feladat</th>
              <th>Bizonylat / partner</th>
              <th>Útvonal</th>
              <th>Tételek (hátralévő)</th>
              <th>Állapot</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map(t => (
              <tr key={t.id}>
                <td>
                  <strong>{taskCode(t)}</strong> <small>{taskLabels[t.type]}</small>
                </td>
                <td>
                  {t.doc} {t.partner && <small>· {t.partner}</small>}
                </td>
                <td>
                  {t.fromWh && whName(c, t.fromWh)} {t.toWh && '→ ' + whName(c, t.toWh)}
                </td>
                <td>
                  {t.lines.map(l => (
                    <div key={l.key}>
                      {l.name || l.sku} {l.lot && <small>({l.lot})</small>}: {fmtQty(l.done, l.unit)} /{' '}
                      {fmtQty(l.qty, l.unit)}{' '}
                      {remaining(l) > 0 && <small>· hátra {fmtQty(remaining(l), l.unit)}</small>}
                    </div>
                  ))}
                </td>
                <td>
                  <span
                    className={'badge ' + (t.status === 'done' ? 'green' : t.status === 'ready' ? 'blue' : 'neutral')}
                  >
                    {taskStatusLabels[t.status]}
                  </span>
                </td>
                <td>
                  {/* MEO-tétel könyvelése a gépről: célraktár + darab (ugyanaz, mint a Minőségügy → MEO táblában) */}
                  {t.source.startsWith('meo:') &&
                    t.type === 'transfer' &&
                    (t.status === 'open' || t.status === 'ready') && (
                      <MeoBook
                        id={t.source.slice(4).split(':')[0]}
                        warehouses={c.warehouses}
                        remaining={t.lines.reduce((n, l) => n + remaining(l), 0)}
                        unit={t.lines[0]?.unit}
                        defaultWh={t.toWh}
                        onBooked={(_, text) =>
                          run(async () => {
                            await load();
                            return taskCode(t) + ' könyvelve: ' + text;
                          })
                        }
                        onError={m => void run(async () => Promise.reject(Error(m)))}
                      />
                    )}
                  {(t.status === 'open' || t.status === 'ready') && (
                    <button
                      className="text-button danger"
                      onClick={() =>
                        confirm(`${taskCode(t)} visszavonása? A már könyvelt mozgások megmaradnak.`) &&
                        void run(async () => {
                          await post({ action: 'task-cancel', id: t.id });
                          await load();
                          return 'Visszavonva.';
                        })
                      }
                    >
                      Visszavonás
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MoveSection({ meta, run }: { meta: Meta; run: (f: () => Promise<string | void>) => Promise<void> }) {
  const c = meta.config;
  const [moves, setMoves] = useState<Move[]>([]),
    [q, setQ] = useState('');
  const load = (query = q) =>
    get<{ moves: Move[] }>('moves', '&limit=500&q=' + encodeURIComponent(query)).then(r => setMoves(r.moves));
  useEffect(() => void load(''), []);
  const reversed = new Set(moves.filter(m => m.type === 'reversal').map(m => m.batch.replace(/^rev:/, '')));
  const canApprove = meta.roles.includes('approver');
  return (
    <>
      <div className="filters">
        <input
          placeholder="Keresés: cikk, tétel, bizonylat, felhasználó"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void load()}
        />
        <button className="button" onClick={() => void load()}>
          Keresés
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Időpont</th>
              <th>Mozgás</th>
              <th>Cikk / tétel</th>
              <th className="num">Mennyiség</th>
              <th>Honnan → hová</th>
              <th>Ki</th>
              <th>Bizonylat</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m, i) => (
              <tr key={m.id}>
                <td>{new Date(m.at).toLocaleString('hu-HU')}</td>
                <td>
                  {moveLabels[m.type]} {m.manual && <span className="badge neutral">kézi kiválasztás</span>}
                </td>
                <td>
                  {m.name || m.sku}{' '}
                  <small>
                    {m.sku}
                    {m.lot && ' · ' + m.lot}
                  </small>
                </td>
                <td className="num">{fmtQty(m.qty, m.unit)}</td>
                <td>
                  {m.fromWh ? whName(c, m.fromWh) + (m.fromLoc ? '/' + m.fromLoc : '') : '—'} →{' '}
                  {m.toWh ? whName(c, m.toWh) + (m.toLoc ? '/' + m.toLoc : '') : '—'}
                </td>
                <td>{m.by}</td>
                <td>
                  {m.doc} {m.note && <small>{m.note}</small>}
                </td>
                <td>
                  {canApprove && m.type !== 'reversal' && !reversed.has(m.batch) && moves[i - 1]?.batch !== m.batch && (
                    <button
                      className="text-button"
                      title="A teljes köteg ellenmozgással visszafordul; az eredeti sorok megmaradnak."
                      onClick={() =>
                        confirm('Ellenmozgás a teljes kötegre? A készlet visszaáll, az eredeti sorok megmaradnak.') &&
                        void run(async () => {
                          await post({ action: 'reverse', batch: m.batch });
                          await load();
                          return 'Ellenmozgás könyvelve.';
                        })
                      }
                    >
                      Ellenmozgás
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type Diff = {
  key: string;
  sku: string;
  name: string;
  unit: string;
  lot: string;
  loc: string;
  book: number;
  counted: number;
  diff: number;
  found: boolean;
};
function CountSection({ meta, run }: { meta: Meta; run: (f: () => Promise<string | void>) => Promise<void> }) {
  const c = meta.config;
  const stores = c.warehouses.filter(w => w.kind !== 'transit');
  const [counts, setCounts] = useState<WmsCount[]>([]),
    [diffs, setDiffs] = useState<Record<string, Diff[]>>({}),
    [newWh, setNewWh] = useState(stores[0]?.code ?? ''),
    [newLoc, setNewLoc] = useState('');
  const newLocs = stores.find(w => w.code === newWh)?.locations ?? [];
  const load = async () => {
    const r = await get<{ counts: WmsCount[] }>('counts');
    setCounts(r.counts);
    const d: Record<string, Diff[]> = {};
    for (const x of r.counts.filter(x => x.status === 'submitted'))
      d[x.id] = (await post<{ diffs: Diff[] }>({ action: 'count-diffs', id: x.id })).diffs;
    setDiffs(d);
  };
  useEffect(() => void load(), []);
  const canApprove = meta.roles.includes('approver');
  return (
    <>
      <p className="footnote">
        A leltárt a PDA-n számolják (Leltár menü); innen vagy a PDA-ról indítható. A beküldött leltár eltéréseit itt
        lehet jóváhagyni: a jóváhagyott eltérés külön, visszakereshető leltárkorrekcióként könyvelődik.
      </p>
      {canApprove && (
        <div className="panel">
          <div className="photo-actions">
            <select value={newWh} onChange={e => (setNewWh(e.target.value), setNewLoc(''))} aria-label="Raktár">
              {stores.map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
            </select>
            {newLocs.length > 0 && (
              <select value={newLoc} onChange={e => setNewLoc(e.target.value)} aria-label="Tárhely">
                <option value="">Egész raktár</option>
                {newLocs.map(l => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            )}
            <button
              className="button primary"
              disabled={!newWh}
              onClick={() =>
                void run(async () => {
                  await post({ action: 'count-start', wh: newWh, loc: newLoc, id: crypto.randomUUID() });
                  await load();
                  return 'Új leltár nyitva, a PDA-kon a Leltár menüben megjelenik.';
                })
              }
            >
              Új leltár nyitása
            </button>
          </div>
        </div>
      )}
      {counts.map(x => (
        <div key={x.id} className="panel">
          <div className="panel-head">
            <div>
              <h3>
                L-{x.no} · {whName(c, x.wh)} {x.loc && '/ ' + x.loc} {x.round > 1 && `· ${x.round}. számlálás`}
              </h3>
              <p>
                {x.by} · {new Date(x.createdAt).toLocaleString('hu-HU')} ·{' '}
                {x.lines.filter(l => l.counted !== null).length} / {x.lines.length} sor
              </p>
            </div>
            <span
              className={'badge ' + (x.status === 'approved' ? 'green' : x.status === 'submitted' ? 'blue' : 'neutral')}
            >
              {
                {
                  open: 'Számolás folyamatban',
                  submitted: 'Jóváhagyásra vár',
                  approved: 'Jóváhagyva, könyvelve',
                  cancelled: 'Elvetve',
                }[x.status]
              }
            </span>
            {canApprove && x.status !== 'approved' && (
              <button
                className="button danger"
                onClick={() =>
                  confirm(`L-${x.no} leltár törlése? A számolt adatok elvesznek, készlet nem változik.`) &&
                  void run(async () => {
                    await post({ action: 'count-delete', id: x.id });
                    await load();
                    return 'Leltár törölve.';
                  })
                }
              >
                Törlés
              </button>
            )}
          </div>
          {x.status === 'submitted' && (
            <>
              {!diffs[x.id]?.length ? (
                <p>Nincs eltérés a könyvi készlethez képest.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Cikk / tétel</th>
                        <th className="num">Könyv szerint</th>
                        <th className="num">Számolt</th>
                        <th className="num">Eltérés</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diffs[x.id].map(d => (
                        <tr key={d.key}>
                          <td>
                            {d.name || d.sku}{' '}
                            <small>
                              {d.sku}
                              {d.lot && ' · ' + d.lot}
                              {d.loc && ' · ' + d.loc}
                              {d.found && ' · talált tétel'}
                            </small>
                          </td>
                          <td className="num">{fmtQty(d.book, d.unit)}</td>
                          <td className="num">{fmtQty(d.counted, d.unit)}</td>
                          <td className={'num ' + (d.diff < 0 ? 'danger' : '')}>
                            <strong>
                              {d.diff > 0 ? '+' : ''}
                              {fmtQty(d.diff, d.unit)}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {canApprove ? (
                <div className="photo-actions">
                  <button
                    className="button"
                    onClick={() =>
                      void run(async () => {
                        await post({ action: 'count-recount', id: x.id, keys: (diffs[x.id] ?? []).map(d => d.key) });
                        await load();
                        return 'Visszaszámlálás kérve: az eltérő sorok újra számolandók a PDA-n.';
                      })
                    }
                  >
                    Visszaszámlálás az eltérő sorokra
                  </button>
                  <button
                    className="button danger"
                    onClick={() =>
                      confirm('A leltár elvetése? Nem könyvelődik semmi.') &&
                      void run(async () => {
                        await post({ action: 'count-cancel', id: x.id });
                        await load();
                      })
                    }
                  >
                    Elvetés
                  </button>
                  <button
                    className="button primary"
                    onClick={() =>
                      confirm(`${diffs[x.id]?.length ?? 0} eltérés könyvelése leltárkorrekcióként?`) &&
                      void run(async () => {
                        await post({ action: 'count-approve', id: x.id });
                        await load();
                        return 'Jóváhagyva, a korrekció könyvelve.';
                      })
                    }
                  >
                    Jóváhagyás és könyvelés
                  </button>
                </div>
              ) : (
                <p className="footnote">Jóváhagyni a jóváhagyó szerepkörű munkatárs tud.</p>
              )}
            </>
          )}
        </div>
      ))}
      {!counts.length && <p>Még nem volt leltár.</p>}
    </>
  );
}

function SetupSection({
  meta,
  data,
  run,
  reload,
}: {
  meta: Meta;
  data: State;
  run: (f: () => Promise<string | void>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [config, setConfig] = useState<WmsConfig>(meta.config),
    [name, setName] = useState(''),
    [nw, setNw] = useState<{ code: string; name: string; kind: WhKind }>({ code: '', name: '', kind: 'finished' });
  const nwCode = nw.code.trim().toUpperCase();
  const nwProblem = !nwCode
    ? ''
    : !/^[A-Z0-9_-]+$/.test(nwCode)
      ? 'A kód nagybetű, szám, kötőjel lehet.'
      : config.warehouses.some(w => w.code === nwCode)
        ? 'Ilyen kódú raktár már van.'
        : '';
  const canEdit = meta.roles.includes('approver');
  const people = [...new Set([...data.employees, ...Object.keys(config.roles)])].sort((a, b) =>
    a.localeCompare(b, 'hu'),
  );
  const key = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const has = (n: string, r: WmsRole) => (config.roles[key(n)] ?? []).includes(r);
  const toggle = (n: string, r: WmsRole) =>
    setConfig(c => {
      const cur = c.roles[key(n)] ?? [];
      return { ...c, roles: { ...c.roles, [key(n)]: cur.includes(r) ? cur.filter(x => x !== r) : [...cur, r] } };
    });
  const withRoles = people.filter(p => (config.roles[key(p)] ?? []).length);
  return (
    <>
      <h3>Raktárak és tárhelyek</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Kód</th>
              <th>Név</th>
              <th>Fajta</th>
              <th>Tárhelyek (vesszővel; üresen: nincs tárhely-nyilvántartás)</th>
              <th aria-label="Törlés" />
            </tr>
          </thead>
          <tbody>
            {config.warehouses.map((w, i) => (
              <tr key={w.code}>
                <td>
                  <strong>{w.code}</strong>
                </td>
                <td>
                  <input
                    value={w.name}
                    disabled={!canEdit}
                    onChange={e =>
                      setConfig(c => ({
                        ...c,
                        warehouses: c.warehouses.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      }))
                    }
                  />
                </td>
                <td>{whKinds[w.kind]}</td>
                <td>
                  {w.kind !== 'transit' && (
                    <input
                      style={{ width: '100%' }}
                      disabled={!canEdit}
                      placeholder="pl. A-01, A-02, B-01"
                      defaultValue={w.locations.join(', ')}
                      onBlur={e =>
                        setConfig(c => ({
                          ...c,
                          warehouses: c.warehouses.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  locations: [
                                    ...new Set(
                                      e.target.value
                                        .split(/[,;\n]/)
                                        .map(s => s.trim().toUpperCase())
                                        .filter(Boolean),
                                    ),
                                  ],
                                }
                              : x,
                          ),
                        }))
                      }
                    />
                  )}
                </td>
                <td>
                  {canEdit && w.kind !== 'transit' && (
                    <button
                      type="button"
                      className="text-button danger"
                      title="Törlés (csak üres, feladat nélküli raktár; a Mentéskor ellenőrizzük)"
                      onClick={() =>
                        confirm(
                          `${w.name} (${w.code}) törlése? Csak üres raktár törölhető; a Mentés után lesz végleges.`,
                        ) && setConfig(c => ({ ...c, warehouses: c.warehouses.filter(x => x.code !== w.code) }))
                      }
                    >
                      Törlés
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {canEdit && (
              <tr className="wh-new">
                <td>
                  <input
                    aria-label="Új raktár kódja"
                    placeholder="Kód, pl. ERTEKCSOKK"
                    maxLength={40}
                    value={nw.code}
                    onChange={e => setNw({ ...nw, code: e.target.value.toUpperCase() })}
                  />
                </td>
                <td>
                  <input
                    aria-label="Új raktár neve"
                    placeholder="Név, pl. Értékcsökkent raktár"
                    maxLength={80}
                    value={nw.name}
                    onChange={e => setNw({ ...nw, name: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    aria-label="Új raktár fajtája"
                    value={nw.kind}
                    onChange={e => setNw({ ...nw, kind: e.target.value as WhKind })}
                  >
                    {(Object.keys(whKinds) as WhKind[])
                      .filter(k => k !== 'transit')
                      .map(k => (
                        <option key={k} value={k}>
                          {whKinds[k]}
                        </option>
                      ))}
                  </select>
                </td>
                <td>{nwProblem && <small className="error-text">{nwProblem}</small>}</td>
                <td>
                  <button
                    type="button"
                    className="button"
                    disabled={!nwCode || !nw.name.trim() || !!nwProblem}
                    onClick={() => {
                      const w = { code: nwCode, name: nw.name.trim(), kind: nw.kind, locations: [] };
                      // az Úton raktár marad a lista végén
                      setConfig(c => ({
                        ...c,
                        warehouses: [
                          ...c.warehouses.filter(x => x.kind !== 'transit'),
                          w,
                          ...c.warehouses.filter(x => x.kind === 'transit'),
                        ],
                      }));
                      setNw({ code: '', name: '', kind: 'finished' });
                    }}
                  >
                    + Raktár
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="footnote">
        Új raktár a sor kitöltésével vehető fel, törölni csak üres, nyitott feladat nélküli raktárt lehet. Mindkettő a
        lap alján lévő Mentéssel lesz végleges. A MEO raktári gyűjtőjéből a Késztermék és a Selejt fajtájú raktárakba
        lehet könyvelni.
      </p>
      <h3>Szerepkörök (a belépési név alapján)</h3>
      <p className="footnote">
        A MEO a minőségi állapotot rögzíti, a raktáros igazolja a fizikai mozgást, a jóváhagyó hagyja jóvá a
        leltárkorrekciót és az ellenmozgást, és ő módosíthatja ezt az oldalt. Amíg senkinek nincs szerepköre, mindenki
        mindent végezhet.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Munkatárs</th>
              {(Object.keys(roleLabels) as WmsRole[]).map(r => (
                <th key={r}>{roleLabels[r]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(withRoles.length ? [...withRoles, ...people.filter(p => !withRoles.includes(p))] : people).map(p => (
              <tr key={p}>
                <td>{p}</td>
                {(Object.keys(roleLabels) as WmsRole[]).map(r => (
                  <td key={r}>
                    <input type="checkbox" disabled={!canEdit} checked={has(p, r)} onChange={() => toggle(p, r)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="photo-actions">
          <input
            placeholder="Belépési név (ha nincs a listában)"
            value={name}
            onChange={e => setName(e.target.value)}
          />
          <button
            className="button"
            disabled={!name.trim()}
            onClick={() => (setConfig(c => ({ ...c, roles: { ...c.roles, [key(name)]: ['store'] } })), setName(''))}
          >
            + Raktáros
          </button>
          <button
            className="button primary"
            onClick={() =>
              void run(async () => {
                await post({ action: 'config', config });
                await reload();
                return 'Beállítások mentve.';
              })
            }
          >
            Mentés
          </button>
        </div>
      )}
      <h3>Nyitókészlet</h3>
      <p className="footnote">
        Egyszeri: a legutóbb betöltött készletlistából ({data.manufacturing?.stock?.name ?? 'nincs betöltve'}) a
        késztermékek a késztermékraktárba, az alapanyagok az alapanyagraktárba kerülnek, és a nyitott MEO-tételek a
        csarnokraktárba. Ezután a készletet csak a PDA-mozgások és a jóváhagyott leltár változtatja.
      </p>
      <button
        className="button"
        disabled={!canEdit}
        onClick={() =>
          confirm('Nyitókészlet betöltése a legutóbbi készletlistából? (Ugyanabból a listából csak egyszer lehet.)') &&
          void run(async () => {
            const r = await post<{ moves: number; duplicate: boolean; quality: number }>({ action: 'opening' });
            return r.duplicate
              ? 'Ebből a készletlistából már volt nyitókészlet.'
              : `Nyitókészlet: ${r.moves} tétel, ${r.quality} nyitott MEO-tétel átvéve.`;
          })
        }
      >
        Nyitókészlet betöltése
      </button>
    </>
  );
}
