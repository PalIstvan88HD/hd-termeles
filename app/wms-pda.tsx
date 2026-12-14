'use client';
// PDA Raktár menü: raktári feladatok, betárolás, áttárolás, kitárolás és kiadás, készletlekérdezés, leltár.
// Minden műveletnél egy kereső: vonalkód (olvasó vagy kamera) vagy beírt cikkszám, név, raklap. A beolvasott tételek egy
// gyűjtőbe kerülnek (egy raklap / fuvar / szállítmány egy művelet), jóváhagyás előtt összesítés.
// Kapcsolat nélkül a mozgás a PDA-n vár (függőben), és a kapcsolat helyreálltakor egyszer könyvelődik.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fmtQty,
  parseQty,
  picked as pickedQty,
  remaining,
  roleLabels,
  round,
  taskCode,
  taskLabels,
  TRANSIT,
  validateMove,
  transferGroups,
  allocateTransfer,
  type StockRow,
  type StockSummary,
  type WmsConfig,
  type WmsCount,
  type WmsRole,
  type WmsTask,
} from '../lib/wms';
import { findProduct, normText as norm, searchMatch } from '../lib/field';
import { decodeBarcodeFile } from '../lib/barcode';
import LiveScanner, { liveScanAvailable } from './live-scanner';
import { OfflineError, cacheGet, cacheSet, enqueue, online, sync } from './field-offline';
import { uploadBlob } from './field-ui';
import { prepareCatalogImage } from '../lib/catalog-image';
import SuggestInput from './suggest-input';

export type WmsView = 'w-tasks' | 'w-in' | 'w-move' | 'w-out' | 'w-stock' | 'w-count' | 'w-correct';
export const wmsViews: { key: WmsView; label: string; hint: string; icon: string; tone: string }[] = [
  {
    key: 'w-tasks',
    label: 'Feladatlista',
    hint: 'Áttárolásra vár, anyagkiadás, kiszállítás',
    icon: '☰',
    tone: 'blue',
  },
  { key: 'w-in', label: 'Betárolás', hint: 'Érkező áru, úton lévő átvétele', icon: '⤓', tone: 'green' },
  { key: 'w-move', label: 'Áttárolás', hint: 'Raktárak, tárhelyek között', icon: '⇄', tone: 'slate' },
  { key: 'w-out', label: 'Kitárolás és kiadás', hint: 'Kiszállítás, anyag, selejt', icon: '⤒', tone: 'orange' },
  { key: 'w-stock', label: 'Készletlekérdezés', hint: 'Miből mennyi és hol', icon: '⌕', tone: 'slate' },
  { key: 'w-count', label: 'Leltár', hint: 'Számolás, mérés, eltérés', icon: '#', tone: 'yellow' },
  {
    key: 'w-correct',
    label: 'Készletkorrekció',
    hint: 'Vonalkód → + / − javítás helyenként',
    icon: '±',
    tone: 'yellow',
  },
];

type Meta = {
  me: string;
  roles: WmsRole[];
  config: WmsConfig;
  products: {
    sku: string;
    name: string;
    unit: string;
    image?: string;
    photoPending?: boolean;
    stock?: number | null;
  }[];
};
type LookupRow = StockRow & { blocked: boolean };
type Line = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  lot: string;
  qty: string;
  fromWh: string;
  fromLoc: string;
  taskId: string;
  manual: boolean;
  /** legfeljebb ennyi vihető (forráskészlet vagy a feladatban hátralévő) */
  max?: number;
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
  const r = await online(url, init);
  if (r.status === 401) {
    location.href = '/_hd/belepes?vissza=' + encodeURIComponent(location.pathname + location.hash);
    throw Error('Bejelentkezés szükséges.');
  }
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; locked?: boolean };
  if (r.status === 403 && j.locked && retry && (await unlockLead())) return call<T>(url, init, false);
  if (!r.ok) throw Error(j.error || 'A kérés nem sikerült (' + r.status + ').');
  return j;
}
const api = {
  get: <T,>(view: string, extra = '') => call<T>(`/api/wms?view=${view}${extra}`),
  post: <T,>(body: Record<string, unknown>) =>
    call<T>('/api/wms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
};
/** Könyvelő művelet: kapcsolat nélkül a PDA-n vár, és a művelet-azonosító miatt csak egyszer könyvelődik. */
async function send(body: Record<string, unknown>, opId: string): Promise<'posted' | 'pending'> {
  try {
    await api.post(body);
    return 'posted';
  } catch (e) {
    if (!(e instanceof OfflineError)) throw e;
    await enqueue({ id: opId, type: 'wms', body, at: new Date().toISOString() });
    void sync(uploadBlob);
    return 'pending';
  }
}

function useWms() {
  const [meta, setMeta] = useState<Meta | null>(() => cacheGet<Meta>('wms-meta')),
    [stock, setStock] = useState<StockSummary[]>(() => cacheGet<StockSummary[]>('wms-stock') ?? []),
    [tasks, setTasks] = useState<WmsTask[]>(() => cacheGet<WmsTask[]>('wms-tasks') ?? []),
    [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const [m, s, t] = await Promise.all([
        api.get<Meta>('meta'),
        api.get<{ stock: StockSummary[] }>('stock'),
        api.get<{ tasks: WmsTask[] }>('tasks'),
      ]);
      setMeta(m);
      setStock(s.stock);
      setTasks(t.tasks);
      cacheSet('wms-meta', m);
      cacheSet('wms-stock', s.stock);
      cacheSet('wms-tasks', t.tasks);
      setError('');
    } catch (e) {
      setError(
        e instanceof OfflineError ? 'Nincs kapcsolat – a legutóbb letöltött adatok látszanak.' : (e as Error).message,
      );
    }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, [refresh]);
  return { meta, stock, tasks, error, refresh };
}
const whName = (c: WmsConfig, code: string) => c.warehouses.find(w => w.code === code)?.name ?? code;
const place = (c: WmsConfig, wh: string, loc: string) => whName(c, wh) + (loc ? ' / ' + loc : '');
const newId = () => crypto.randomUUID();

export default function WmsPda({ view }: { view: WmsView }) {
  const data = useWms();
  if (!data.meta) return <p className="fx-pad">{data.error || 'Raktári adatok betöltése…'}</p>;
  const meta = data.meta;
  const canMove = meta.roles.includes('store') || meta.roles.includes('approver');
  return (
    <div className="fx-form">
      {data.error && <p className="fx-warn">{data.error}</p>}
      {!canMove && view !== 'w-stock' && (
        <p className="fx-warn">
          Nincs raktáros szerepköröd ({meta.me}). A mozgásokat raktáros igazolhatja; a szerepkört a gépen, a Készlet →
          Raktár → Beállítások oldalon lehet megadni.
        </p>
      )}
      {view === 'w-tasks' && <TaskHub meta={meta} tasks={data.tasks} stock={data.stock} refresh={data.refresh} />}
      {view === 'w-in' && <ReceiveHub meta={meta} stock={data.stock} refresh={data.refresh} />}
      {view === 'w-move' && <MoveForm meta={meta} type="transfer" refresh={data.refresh} />}
      {view === 'w-out' && <OutHub meta={meta} tasks={data.tasks} stock={data.stock} refresh={data.refresh} />}
      {view === 'w-stock' && <StockQuery meta={meta} stock={data.stock} refresh={data.refresh} />}
      {view === 'w-count' && <CountHub meta={meta} refresh={data.refresh} />}
      {view === 'w-correct' && <CorrectHub meta={meta} stock={data.stock} refresh={data.refresh} />}
    </div>
  );
}

// ---------- Egy kereső: vonalkód (kézi olvasó / kamera) vagy beírt cikkszám, név, raklap, sarzs ----------
// Nincs külön „kézi keresés” mód és külön szűrőmező. A kézi olvasó billentyűzetként, nagyon gyorsan gépel és Entert
// küld: ebből tudjuk, hogy beolvasás volt; a lassan beírt tétel a mozgáson „kézi” jelölést kap.
function CodeInput({
  value,
  onChange,
  onEnter,
  onScan,
  busy,
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter: (scanned: boolean) => void;
  onScan: (code: string) => void;
  busy?: boolean;
}) {
  const [live, setLive] = useState(false),
    [error, setError] = useState('');
  const photo = useRef<HTMLInputElement>(null),
    typedAt = useRef(0);
  return (
    <>
      <div className="fx-row">
        <input
          className="fx-input fx-code"
          value={value}
          autoFocus
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Olvasd be, vagy írj be cikkszámot, nevet…"
          onChange={e => {
            if (!value) typedAt.current = performance.now();
            setError('');
            onChange(e.target.value);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const c = value.trim();
              // olvasó: legalább 4 karakter, karakterenként átlag 40 ms alatt
              onEnter(c.length >= 4 && performance.now() - typedAt.current < c.length * 40);
            }
          }}
        />
        <button
          type="button"
          className="fx-btn fx-primary"
          disabled={busy}
          aria-label="Vonalkód beolvasása kamerával"
          onClick={() => (liveScanAvailable() ? setLive(true) : photo.current?.click())}
        >
          📷
        </button>
        <input
          ref={photo}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={async e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const r = await decodeBarcodeFile(f).catch(() => null);
            if (r) onScan(r);
            else setError('A vonalkód nem olvasható. Próbáld közelebbről, vagy írd be a cikkszámot / nevet.');
          }}
        />
      </div>
      {live && (
        <LiveScanner
          onClose={() => setLive(false)}
          onCode={c => {
            setLive(false);
            onScan(c);
          }}
        />
      )}
      {error && <p className="fx-error">{error}</p>}
    </>
  );
}

/** Törzsadat- és Excel-készlet-találatok (a nulla készletűek is). */
function productMatches(products: Meta['products'] | undefined, q: string, skip: Set<string>, max = 12) {
  return q.trim().length < 2 || !products
    ? []
    : products.filter(p => !skip.has(p.sku) && searchMatch(p.sku + ' ' + p.name, q)).slice(0, max);
}
const stockNote = (p: Meta['products'][number]) =>
  p.stock === undefined || p.stock === null ? 'nincs készletadat' : `készlet (Excel): ${fmtQty(p.stock, p.unit)}`;

function ScanBox({
  label,
  filter,
  onPick,
  onUnknown,
  products,
}: {
  label: string;
  filter?: (r: LookupRow) => boolean;
  onPick: (r: LookupRow, manual: boolean) => void;
  onUnknown?: (code: string, manual: boolean) => void;
  products?: Meta['products'];
}) {
  const [code, setCode] = useState(''),
    [rows, setRows] = useState<LookupRow[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const seq = useRef(0);
  const reset = () => {
    setCode('');
    setRows([]);
  };
  async function find(c: string) {
    const id = ++seq.current;
    const r = await api.get<{ rows: LookupRow[] }>('lookup', '&code=' + encodeURIComponent(c));
    return id === seq.current ? r.rows.filter(filter ?? (() => true)) : null;
  }
  // beírás közben, rövid szünet után a készlettalálatok
  useEffect(() => {
    const c = code.trim();
    if (c.length < 2) return setRows([]);
    const t = setTimeout(
      () =>
        void find(c).then(
          r => r && setRows(r),
          () => undefined,
        ),
      350,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  const productHits = useMemo(
    () => productMatches(products, code, new Set(rows.map(r => r.sku))),
    [code, rows, products],
  );
  async function resolve(value: string, scanned: boolean) {
    const c = value.trim();
    if (c.length < 2) return;
    setBusy(true);
    setError('');
    try {
      const all = await find(c);
      if (!all) return;
      const key = norm(c);
      const exact = all.filter(r => [r.lot, r.sku, r.name].some(v => norm(v) === key));
      const manual = !scanned;
      // beolvasott kódnál csak pontos egyezés választódik magától; beírtnál az egyetlen találat is
      const single = exact.length === 1 ? exact[0] : !scanned && all.length === 1 ? all[0] : null;
      const hits = productMatches(products, c, new Set(all.map(r => r.sku)));
      const product = findProduct(products ?? [], c) ?? (!scanned && hits.length === 1 && !all.length ? hits[0] : null);
      if (single && !single.blocked) {
        onPick(single, manual);
        reset();
      } else if (all.length) setRows(exact.length > 1 ? exact : all);
      else if (onUnknown && (product || (scanned && !hits.length))) {
        onUnknown(product?.sku ?? c, manual);
        reset();
      } else if (!hits.length) setError(`Nincs ilyen tétel: ${c}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="fx-card">
      <label className="fx-label">{label}</label>
      <CodeInput
        value={code}
        busy={busy}
        onChange={v => {
          setCode(v);
          setError('');
        }}
        onEnter={scanned => void resolve(code, scanned)}
        onScan={c => void resolve(c, true)}
      />
      {error && <p className="fx-error">{error}</p>}
      {rows.length > 0 && (
        <div className="fx-results">
          {rows.length > 1 && <small className="fx-muted">Válaszd ki a fizikailag azonosított egységet.</small>}
          {rows.map(r => (
            <button
              key={r.sku + r.lot + r.wh + r.loc}
              type="button"
              className="fx-pick"
              disabled={r.blocked}
              onClick={() => {
                onPick(r, true);
                reset();
              }}
            >
              <strong>{r.name || r.sku}</strong>
              <small>
                {r.sku}
                {r.lot ? ' · ' + r.lot : ''} · {r.wh}
                {r.loc ? '/' + r.loc : ''} · {fmtQty(r.qty, r.unit)}
                {r.blocked ? ' · ZÁROLT' : ''}
              </small>
            </button>
          ))}
        </div>
      )}
      {productHits.length > 0 && (
        <div className="fx-results">
          {productHits.map(p => (
            <button
              key={p.sku}
              type="button"
              className="fx-pick"
              onClick={() => {
                if (onUnknown) {
                  onUnknown(p.sku, true);
                  reset();
                } else setError(`${p.name || p.sku}: nincs a választható raktári készletben.`);
              }}
            >
              <strong>{p.name || p.sku}</strong>
              <small>
                {p.sku} · nincs raktárhelyen · {stockNote(p)}
              </small>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------- Gyűjtő: egy mozgás több tétellel ----------
type MoveType = 'receipt' | 'transfer' | 'dispatch' | 'arrive' | 'issue' | 'return' | 'consume' | 'scrap';
const typeTitles: Record<MoveType, string> = {
  receipt: 'Betárolás',
  transfer: 'Áttárolás',
  dispatch: 'Áttárolás indítása (úton)',
  arrive: 'Beérkezés igazolása',
  issue: 'Anyagkiadás',
  return: 'Visszatárolás',
  consume: 'Gyártási felhasználás',
  scrap: 'Selejtraktárba',
};
function MoveForm({
  meta,
  type: initialType,
  refresh,
  preset = [],
  from = '',
  to = '',
  task,
  doc = '',
  onDone,
}: {
  meta: Meta;
  type: MoveType;
  refresh: () => Promise<void>;
  preset?: Line[];
  from?: string;
  to?: string;
  task?: WmsTask;
  doc?: string;
  onDone?: () => void;
}) {
  const c = meta.config;
  const real = c.warehouses.filter(w => w.kind !== 'transit');
  const [type] = useState<MoveType>(initialType),
    [fromWh, setFromWh] = useState(
      from ||
        (initialType === 'consume'
          ? (real.find(w => w.kind === 'production')?.code ?? '')
          : initialType === 'scrap'
            ? 'CSARNOK'
            : ''),
    ),
    [toWh, setToWh] = useState(
      to ||
        (initialType === 'scrap'
          ? (c.warehouses.find(w => w.kind === 'scrap')?.code ?? '')
          : initialType === 'receipt' || initialType === 'transfer'
            ? // alapértelmezett cél a Késztermékraktár (az Értékcsökkent is „finished”, ezért a kód dönt)
              ((real.find(w => w.code === 'KESZ') ?? real.find(w => w.kind === 'finished'))?.code ?? '')
            : ''),
    ),
    [toLoc, setToLoc] = useState(''),
    [lines, setLines] = useState<Line[]>(preset),
    [busy, setBusy] = useState(false),
    [warn, setWarn] = useState(''),
    [error, setError] = useState(''),
    [done, setDone] = useState('');
  const opId = useRef(newId());
  const needsFrom = type !== 'receipt',
    needsTo = !['consume', 'issue'].includes(type) || !!task?.toWh;
  const target = c.warehouses.find(w => w.code === (type === 'dispatch' ? toLoc : toWh));
  const effectiveTo = type === 'dispatch' ? TRANSIT : type === 'arrive' ? toWh : toWh;
  function add(r: LookupRow, manual: boolean) {
    setWarn('');
    if (r.blocked) return setWarn(`${r.lot || r.sku}: zárolt tétel (MEO-ban nincs jóváhagyva), nem mozgatható.`);
    if (r.lot && lines.some(l => l.lot === r.lot && l.sku === r.sku && l.fromWh === r.wh && l.fromLoc === r.loc))
      return setWarn(`Már a gyűjtőben van: ${r.lot}. A duplikált beolvasás nem kerül be.`);
    const taskLine = task?.lines.find(l => l.sku === r.sku && (!l.lot || l.lot === r.lot) && remaining(l) > 0);
    if (task && !taskLine) return setWarn(`${r.sku}: nem szerepel a feladatban (eltérő cikk).`);
    const max = taskLine ? Math.min(r.qty, remaining(taskLine)) : r.qty;
    if (!fromWh) setFromWh(r.wh);
    setLines(ls => [
      ...ls,
      {
        id: newId(),
        sku: r.sku,
        name: r.name,
        unit: r.unit,
        lot: r.lot,
        qty: r.lot ? String(max).replace('.', ',') : '',
        fromWh: r.wh,
        fromLoc: r.loc,
        taskId: task?.id ?? '',
        manual,
        max,
      },
    ]);
  }
  function addNew(code: string, manual: boolean) {
    const p =
      meta.products.find(x => norm(x.sku) === norm(code)) ?? meta.products.find(x => norm(x.name) === norm(code));
    if (type !== 'receipt') return setWarn(`Nincs ilyen tétel a forráskészletben: ${code}`);
    const taskLine = task?.lines.find(l => l.sku === (p?.sku ?? code) && remaining(l) > 0);
    if (task && !taskLine) return setWarn(`${code}: nem szerepel a várt beérkezésben (eltérő cikk).`);
    setLines(ls => [
      ...ls,
      {
        id: newId(),
        sku: p?.sku ?? code,
        name: p?.name ?? taskLine?.name ?? '',
        unit: p?.unit ?? taskLine?.unit ?? 'db',
        lot: '',
        qty: '',
        fromWh: '',
        fromLoc: '',
        taskId: task?.id ?? '',
        manual,
        max: taskLine ? remaining(taskLine) : undefined,
      },
    ]);
  }
  const parsed = lines.map(l => ({ ...l, q: parseQty(l.qty) }));
  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of parsed) if (l.q) m.set(l.unit, round((m.get(l.unit) ?? 0) + l.q));
    return [...m].map(([u, q]) => fmtQty(q, u)).join(' · ');
  }, [lines]);
  function check() {
    if (!lines.length) return 'Olvass be legalább egy tételt.';
    for (const l of parsed) {
      if (!l.q || l.q <= 0) return `${l.sku}: add meg a mennyiséget.`;
      if (l.max !== undefined && l.q > l.max + 0.0005) return `${l.sku}: legfeljebb ${fmtQty(l.max, l.unit)} lehet.`;
    }
    return validateMove(type, body().lines, c);
  }
  function body() {
    return {
      opId: opId.current,
      type,
      doc,
      note: '',
      lines: parsed.map(l => ({
        sku: l.sku,
        name: l.name,
        unit: l.unit,
        lot: l.lot,
        qty: l.q ?? 0,
        fromWh: type === 'receipt' ? '' : l.fromWh || fromWh,
        fromLoc: type === 'receipt' ? '' : l.fromLoc,
        toWh: ['consume'].includes(type) ? '' : type === 'issue' ? (task?.toWh ?? toWh) : effectiveTo,
        toLoc: type === 'dispatch' ? toLoc : toLoc,
        taskId: l.taskId,
        manual: l.manual,
      })),
    };
  }
  async function submit() {
    const problem = check();
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      const state = await send({ action: 'move', move: body() }, opId.current);
      setDone(
        state === 'posted'
          ? `Könyvelve: ${lines.length} tétel (${totals}).`
          : 'Függőben: nincs kapcsolat, a PDA-n vár. A kapcsolat helyreálltakor egyszer könyvelődik.',
      );
      setLines([]);
      opId.current = newId();
      void refresh();
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const locs = (code: string) => c.warehouses.find(w => w.code === code)?.locations ?? [];
  return (
    <>
      <h2 className="fx-pad">{typeTitles[type]}</h2>
      {done && <p className="fx-ok">{done}</p>}
      {task && (
        <section className="fx-card">
          <strong>
            {taskCode(task)} · {taskLabels[task.type]} {task.doc && '· ' + task.doc}
          </strong>
          {task.lines.map(l => (
            <small key={l.key} className="fx-muted">
              {l.name || l.sku} {l.lot && '· ' + l.lot}: igényelt {fmtQty(l.qty, l.unit)} · átvitt{' '}
              {fmtQty(l.done, l.unit)} · hátralévő <b>{fmtQty(remaining(l), l.unit)}</b>
            </small>
          ))}
        </section>
      )}
      <ScanBox
        label="Tétel hozzáadása (raklap, sarzs, cikkszám)"
        filter={r => r.wh !== TRANSIT && (!fromWh || r.wh === fromWh) && (type === 'receipt' ? false : true)}
        onPick={add}
        onUnknown={addNew}
        products={meta.products}
      />
      {warn && <p className="fx-warn">{warn}</p>}
      <section className="fx-card">
        {needsFrom && (
          <label className="fx-label">
            Honnan
            <select
              className="fx-input"
              value={fromWh}
              disabled={!!from || lines.length > 0}
              onChange={e => setFromWh(e.target.value)}
            >
              <option value="">Az első beolvasott tétel helye</option>
              {c.warehouses.map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {needsTo && type !== 'arrive' && (
          <label className="fx-label">
            {type === 'dispatch' ? 'Célraktár (átvételkor)' : 'Hová'}
            <select
              className="fx-input"
              value={type === 'dispatch' ? toLoc : toWh}
              disabled={!!to && type !== 'dispatch'}
              onChange={e => (type === 'dispatch' ? setToLoc(e.target.value) : (setToWh(e.target.value), setToLoc('')))}
            >
              <option value="">Válassz…</option>
              {real.map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {type !== 'dispatch' && (type === 'arrive' ? locs(toWh) : locs(toWh)).length > 0 && (
          <label className="fx-label">
            Tárhely (olvasd be vagy válaszd)
            <SuggestInput
              className="fx-input"
              options={locs(toWh).map(l => ({ value: l }))}
              onPick={setToLoc}
              value={toLoc}
              onChange={e => setToLoc(e.target.value.trim().toUpperCase())}
            />
          </label>
        )}
        {target && type === 'dispatch' && (
          <small className="fx-muted">Az áru „Úton” lesz, amíg a {target.name} át nem veszi.</small>
        )}
      </section>
      <section className="fx-card">
        <label className="fx-label">
          Gyűjtő · {lines.length} tétel {totals && '· ' + totals}
        </label>
        {!lines.length && <p className="fx-muted">Még üres. Olvass be egy tételt.</p>}
        {lines.map(l => {
          const img = meta.products.find(p => p.sku === l.sku)?.image;
          return (
            <div key={l.id} className="fx-row wms-line">
              {img ? (
                <img className="wms-thumb" src={'/api/catalog/file?key=' + encodeURIComponent(img)} alt="" />
              ) : (
                <span className="wms-thumb wms-correct-noimg">Nincs kép</span>
              )}
              <div>
                <strong>{l.name || l.sku}</strong>
                <small>
                  {l.sku}
                  {l.lot && type !== 'receipt' ? ' · ' + l.lot : ''}
                  {l.fromWh ? ' · ' + place(c, l.fromWh, l.fromLoc) : ''}
                  {l.max !== undefined ? ' · max ' + fmtQty(l.max, l.unit) : ''}
                  {l.manual ? ' · kézi' : ''}
                </small>
              </div>
              <input
                className="fx-input wms-qty"
                inputMode="decimal"
                placeholder={l.unit}
                value={l.qty}
                onChange={e => setLines(ls => ls.map(x => (x.id === l.id ? { ...x, qty: e.target.value } : x)))}
              />
              <span className="fx-muted">{l.unit}</span>
              <button
                type="button"
                className="fx-btn"
                aria-label="Törlés"
                onClick={() => setLines(ls => ls.filter(x => x.id !== l.id))}
              >
                ✕
              </button>
              {type === 'receipt' && (
                <input
                  className="fx-input wms-lot"
                  placeholder="Raklap / sarzs (nem kötelező)"
                  value={l.lot}
                  onChange={e =>
                    setLines(ls => ls.map(x => (x.id === l.id ? { ...x, lot: e.target.value.trim() } : x)))
                  }
                />
              )}
            </div>
          );
        })}
      </section>
      {error && <p className="fx-error">{error}</p>}
      <button
        type="button"
        className="fx-btn fx-primary fx-submit"
        disabled={!lines.length || busy}
        onClick={() => void submit()}
      >
        {busy ? 'Könyvelés…' : 'Jóváhagyás'}
      </button>
    </>
  );
}

// ---------- Raktári feladatok ----------
function TaskCard({
  t,
  c,
  selected,
  onSelect,
  onOpen,
}: {
  t: WmsTask;
  c: WmsConfig;
  selected?: boolean;
  onSelect?: () => void;
  onOpen?: () => void;
}) {
  return (
    <div className={'fx-item wms-task' + (selected ? ' on' : '')}>
      {onSelect && <input type="checkbox" checked={!!selected} onChange={onSelect} aria-label="Kijelölés" />}
      <button type="button" className="fx-pick" onClick={onOpen ?? onSelect}>
        <strong>
          {taskCode(t)} · {t.doc || taskLabels[t.type]} {t.status === 'ready' && '· Kiadásra kész'}
        </strong>
        <small>
          {t.lines
            .map(l => `${l.name || l.sku}${l.lot ? ' (' + l.lot + ')' : ''}: ${fmtQty(remaining(l), l.unit)}`)
            .join(' · ')}
        </small>
        <small className="fx-muted">
          {t.fromWh && whName(c, t.fromWh)} {t.toWh && '→ ' + whName(c, t.toWh)} {t.partner && '· ' + t.partner} ·{' '}
          {new Date(t.createdAt).toLocaleString('hu-HU')}
        </small>
      </button>
    </div>
  );
}
function TaskHub({
  meta,
  tasks,
  stock,
  refresh,
}: {
  meta: Meta;
  tasks: WmsTask[];
  stock: StockSummary[];
  refresh: () => Promise<void>;
}) {
  const c = meta.config;
  const open = tasks.filter(t => t.status === 'open' || t.status === 'ready');
  const groups = transferGroups(open);
  const [sel, setSel] = useState<string[]>([]),
    [qtys, setQtys] = useState<Record<string, string>>({}),
    [dest, setDest] = useState<Record<string, string>>({}),
    [active, setActive] = useState<WmsTask | null>(null),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const opId = useRef(newId());
  if (active)
    return <TaskWork meta={meta} task={active} stock={stock} refresh={refresh} back={() => setActive(null)} />;
  async function receive() {
    setError('');
    setMsg('');
    try {
      const chosen = groups.filter(g => sel.includes(g.key));
      const lines = chosen.flatMap(g => {
        const q = parseQty(qtys[g.key] ?? '');
        if (q === null) throw Error(`${g.name || g.sku}: írd be, mennyit vittél át.`);
        // célraktár csoportonként (alapból a feladaté; pl. Értékcsökkent raktár is választható)
        const to = dest[g.key] || g.toWh;
        const w = c.warehouses.find(x => x.code === to);
        if (w?.locations.length) throw Error(`${w.name}: tárhelyes raktárba a Mozgás → Áttárolás menüben könyvelj.`);
        return allocateTransfer(g, q).map(l => ({ ...l, toWh: to }));
      });
      setBusy(true);
      const state = await send(
        {
          action: 'move',
          move: { opId: opId.current, type: 'transfer', doc: '', note: 'Átvétel a feladatlistából', lines },
        },
        opId.current,
      );
      const total = chosen
        .map(g => `${g.name || g.sku}: ${qtys[g.key]} ${g.unit} → ${whName(c, dest[g.key] || g.toWh)}`)
        .join(' · ');
      setMsg(
        state === 'posted'
          ? `Átvéve: ${total}`
          : 'Függőben: nincs kapcsolat, a PDA-n vár. A kapcsolat helyreálltakor egyszer könyvelődik.',
      );
      setSel([]);
      setQtys({});
      setDest({});
      opId.current = newId();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2 className="fx-pad">Áttárolásra vár</h2>
      {msg && <p className="fx-ok">{msg}</p>}
      {!groups.length && <p className="fx-muted fx-pad">Nincs áttárolásra váró termék.</p>}
      {groups.map(g => (
        <div key={g.key} className={'fx-card wms-agg' + (sel.includes(g.key) ? ' on' : '')}>
          <label className="wms-agg-pick">
            <input
              type="checkbox"
              checked={sel.includes(g.key)}
              onChange={() => setSel(s => (s.includes(g.key) ? s.filter(x => x !== g.key) : [...s, g.key]))}
            />
            <span>
              <strong>{g.name || g.sku}</strong>
              <small>
                {g.sku} · {whName(c, g.fromWh)} → {whName(c, g.toWh)}
              </small>
              <small>
                Ellenőrizve: <b>{fmtQty(g.qty, g.unit)}</b>
              </small>
            </span>
          </label>
          <select
            className="fx-input wms-dest"
            aria-label={(g.name || g.sku) + ' célraktár'}
            value={dest[g.key] || g.toWh}
            onChange={e => setDest(d => ({ ...d, [g.key]: e.target.value }))}
          >
            {c.warehouses
              .filter(w => w.kind === 'finished' || w.kind === 'scrap' || w.code === g.toWh)
              .map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
          </select>
          <input
            className="fx-input wms-qty"
            inputMode="decimal"
            placeholder="Átvitt"
            aria-label={(g.name || g.sku) + ' átvitt mennyiség'}
            value={qtys[g.key] ?? ''}
            onChange={e => {
              setQtys(q => ({ ...q, [g.key]: e.target.value }));
              if (e.target.value && !sel.includes(g.key)) setSel(s => [...s, g.key]);
            }}
          />
        </div>
      ))}
      {error && <p className="fx-error">{error}</p>}
      {groups.length > 0 && (
        <button
          type="button"
          className="fx-btn fx-primary fx-submit"
          disabled={!sel.length || busy}
          onClick={() => void receive()}
        >
          {busy ? 'Átvétel…' : `Átvétel (${sel.length})`}
        </button>
      )}
      {(['issue', 'ship', 'receipt'] as const).map(type => {
        const list = open.filter(t => t.type === type);
        return (
          list.length > 0 && (
            <div key={type}>
              <h2 className="fx-pad">
                {taskLabels[type]} ({list.length})
              </h2>
              {list.map(t => (
                <TaskCard key={t.id} t={t} c={c} onOpen={() => setActive(t)} />
              ))}
            </div>
          )
        );
      })}
    </>
  );
}
/** Egy feladat végrehajtása: anyagkiadás / betárolás a gyűjtővel, kiszállítás összekészítéssel és kiadással. */
function TaskWork({
  meta,
  task,
  stock,
  refresh,
  back,
}: {
  meta: Meta;
  task: WmsTask;
  stock: StockSummary[];
  refresh: () => Promise<void>;
  back: () => void;
}) {
  const head = (
    <button type="button" className="fx-link" onClick={back}>
      ‹ Vissza a feladatokhoz
    </button>
  );
  if (task.type === 'issue')
    return (
      <>
        {head}
        <MoveForm
          meta={meta}
          type="issue"
          refresh={refresh}
          task={task}
          from={task.fromWh}
          to={task.toWh}
          doc={task.doc}
        />
      </>
    );
  if (task.type === 'receipt')
    return (
      <>
        {head}
        <MoveForm
          meta={meta}
          type="receipt"
          refresh={refresh}
          task={task}
          to={task.toWh}
          doc={task.doc}
          preset={task.lines
            .filter(l => remaining(l) > 0)
            .map(l => ({
              id: newId(),
              sku: l.sku,
              name: l.name,
              unit: l.unit,
              lot: '',
              qty: String(remaining(l)).replace('.', ','),
              fromWh: '',
              fromLoc: '',
              taskId: task.id,
              manual: false,
              max: remaining(l),
            }))}
        />
      </>
    );
  if (task.type === 'ship') return <ShipWork meta={meta} task={task} stock={stock} refresh={refresh} head={head} />;
  return (
    <>
      {head}
      <MoveForm meta={meta} type="transfer" refresh={refresh} task={task} from={task.fromWh} to={task.toWh} />
    </>
  );
}
function ShipWork({
  meta,
  task: initial,
  refresh,
  head,
}: {
  meta: Meta;
  task: WmsTask;
  stock: StockSummary[];
  refresh: () => Promise<void>;
  head: React.ReactNode;
}) {
  const c = meta.config;
  const [task, setTask] = useState(initial),
    [pending, setPending] = useState<{ row: LookupRow; manual: boolean; key: string; qty: string } | null>(null),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const opId = useRef(newId());
  function onPick(r: LookupRow, manual: boolean) {
    setError('');
    if (r.blocked) return setError(`${r.lot || r.sku}: zárolt tétel, nem adható ki.`);
    const line = task.lines.find(l => l.sku === r.sku && remaining(l) - pickedQty(l) > 0.0005);
    if (!line)
      return setError(
        task.lines.some(l => l.sku === r.sku)
          ? `${r.sku}: már a teljes rendelt mennyiség össze van készítve.`
          : `${r.sku}: eltérő cikk, nem szerepel a bizonylaton.`,
      );
    const left = round(remaining(line) - pickedQty(line));
    setPending({ row: r, manual, key: line.key, qty: String(Math.min(left, r.qty)).replace('.', ',') });
  }
  async function confirmPick() {
    if (!pending) return;
    const q = parseQty(pending.qty);
    const line = task.lines.find(l => l.key === pending.key)!;
    if (!q || q <= 0) return setError('Add meg a mennyiséget.');
    if (q > pending.row.qty + 0.0005)
      return setError(`A helyen csak ${fmtQty(pending.row.qty, pending.row.unit)} van.`);
    if (q > remaining(line) - pickedQty(line) + 0.0005)
      return setError('Ez több, mint a rendelt (hátralévő) mennyiség.');
    setBusy(true);
    try {
      const r = await api.post<{ task: WmsTask }>({
        action: 'pick',
        id: task.id,
        picks: [
          {
            key: pending.key,
            lot: pending.row.lot,
            wh: pending.row.wh,
            loc: pending.row.loc,
            qty: q,
            manual: pending.manual,
          },
        ],
      });
      setTask(r.task);
      setPending(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function ship() {
    setBusy(true);
    setError('');
    try {
      const state = await send({ action: 'ship', id: task.id, opId: opId.current }, opId.current);
      setMsg(
        state === 'posted'
          ? 'Kiadva. A készlet és a bizonylat frissült.'
          : 'Függőben: a PDA-n vár, a kapcsolat helyreálltakor egyszer könyvelődik.',
      );
      opId.current = newId();
      await refresh();
      const fresh = (await api.get<{ tasks: WmsTask[] }>('tasks').catch(() => null))?.tasks.find(t => t.id === task.id);
      if (fresh) setTask(fresh);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const anyPicked = task.lines.some(l => l.picks.length);
  return (
    <>
      {head}
      <h2 className="fx-pad">
        {taskCode(task)} · {task.doc} {task.partner && '· ' + task.partner}
      </h2>
      {msg && <p className="fx-ok">{msg}</p>}
      <section className="fx-card">
        {task.lines.map(l => (
          <small key={l.key}>
            <b>{l.name || l.sku}</b> ({l.sku}): rendelt {fmtQty(l.qty, l.unit)} · kiadva {fmtQty(l.done, l.unit)} ·
            összekészítve {fmtQty(pickedQty(l), l.unit)}
            {l.picks.map((p, i) => (
              <span key={i} className="fx-muted">
                {' '}
                [{p.lot || '—'} · {place(c, p.wh, p.loc)} · {fmtQty(p.qty, l.unit)}
                {p.manual ? ' · kézi' : ''}]
              </span>
            ))}
          </small>
        ))}
        <strong>
          {task.status === 'ready' ? 'Kiadásra kész' : task.status === 'done' ? 'Lezárva' : 'Összekészítés folyamatban'}
        </strong>
      </section>
      {task.status !== 'done' && (
        <ScanBox
          label="Kiszedett tétel beolvasása"
          filter={r => r.wh === task.fromWh || !task.fromWh}
          onPick={onPick}
          products={meta.products}
        />
      )}
      {pending && (
        <section className="fx-card">
          <strong>
            {pending.row.name || pending.row.sku} · {pending.row.lot || 'tétel nélkül'} ·{' '}
            {place(c, pending.row.wh, pending.row.loc)}
          </strong>
          <div className="fx-row">
            <input
              className="fx-input wms-qty"
              inputMode="decimal"
              value={pending.qty}
              onChange={e => setPending({ ...pending, qty: e.target.value })}
            />
            <button type="button" className="fx-btn fx-primary" disabled={busy} onClick={() => void confirmPick()}>
              Összekészítve
            </button>
          </div>
        </section>
      )}
      {error && <p className="fx-error">{error}</p>}
      {anyPicked && task.status !== 'done' && (
        <button type="button" className="fx-btn fx-primary fx-submit" disabled={busy} onClick={() => void ship()}>
          {task.status === 'ready' ? 'Kiadás jóváhagyása' : 'Részszállítás kiadása (a maradék nyitva marad)'}
        </button>
      )}
    </>
  );
}

// ---------- Betárolás ----------
function ReceiveHub({ meta, stock, refresh }: { meta: Meta; stock: StockSummary[]; refresh: () => Promise<void> }) {
  const c = meta.config;
  const [arrive, setArrive] = useState<string | null>(null);
  const transit = stock.flatMap(s => s.rows.filter(r => r.wh === TRANSIT));
  if (arrive !== null) {
    const rows = transit.filter(r => r.loc === arrive);
    return (
      <>
        <button type="button" className="fx-link" onClick={() => setArrive(null)}>
          ‹ Vissza
        </button>
        <MoveForm
          meta={meta}
          type="arrive"
          refresh={refresh}
          from={TRANSIT}
          to={arrive}
          preset={rows.map(r => ({
            id: newId(),
            sku: r.sku,
            name: r.name,
            unit: r.unit,
            lot: r.lot,
            qty: String(r.qty).replace('.', ','),
            fromWh: TRANSIT,
            fromLoc: r.loc,
            taskId: '',
            manual: false,
            max: r.qty,
          }))}
          onDone={() => setArrive(null)}
        />
      </>
    );
  }
  // csak szabad betárolás; a korábban „Úton” maradt áru átvétele addig látszik, amíg van ilyen
  return (
    <>
      {[...new Set(transit.map(r => r.loc))].map(to => (
        <button key={to} type="button" className="fx-link" onClick={() => setArrive(to)}>
          Úton lévő áru átvétele: {whName(c, to)}
        </button>
      ))}
      <MoveForm meta={meta} type="receipt" refresh={refresh} />
    </>
  );
}

// ---------- Kitárolás és kiadás ----------
function OutHub({
  meta,
  tasks,
  stock,
  refresh,
}: {
  meta: Meta;
  tasks: WmsTask[];
  stock: StockSummary[];
  refresh: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'tasks' | 'consume' | 'return' | 'scrap'>('tasks'),
    [task, setTask] = useState<WmsTask | null>(null);
  const list = tasks.filter(
    t => (t.type === 'ship' || t.type === 'issue') && (t.status === 'open' || t.status === 'ready'),
  );
  if (task) return <TaskWork meta={meta} task={task} stock={stock} refresh={refresh} back={() => setTask(null)} />;
  return (
    <>
      <div className="fx-segment">
        <button type="button" className={mode === 'tasks' ? 'on' : ''} onClick={() => setMode('tasks')}>
          Kiszállítás, anyagkiadás ({list.length})
        </button>
        <button type="button" className={mode === 'consume' ? 'on' : ''} onClick={() => setMode('consume')}>
          Felhasználás
        </button>
        <button type="button" className={mode === 'return' ? 'on' : ''} onClick={() => setMode('return')}>
          Visszatárolás
        </button>
        <button type="button" className={mode === 'scrap' ? 'on' : ''} onClick={() => setMode('scrap')}>
          Selejt
        </button>
      </div>
      {mode === 'tasks' &&
        (list.length ? (
          list.map(t => <TaskCard key={t.id} t={t} c={meta.config} onOpen={() => setTask(t)} />)
        ) : (
          <p className="fx-muted fx-pad">Nincs kiadásra váró feladat.</p>
        ))}
      {mode === 'consume' && <MoveForm meta={meta} type="consume" refresh={refresh} />}
      {mode === 'return' && <ReturnForm meta={meta} tasks={tasks} refresh={refresh} />}
      {mode === 'scrap' && <MoveForm meta={meta} type="scrap" refresh={refresh} />}
    </>
  );
}
/** A fel nem használt alapanyag visszatárolása ugyanahhoz az anyagigényhez kapcsolva. */
function ReturnForm({ meta, tasks, refresh }: { meta: Meta; tasks: WmsTask[]; refresh: () => Promise<void> }) {
  const issues = tasks.filter(t => t.type === 'issue');
  const [id, setId] = useState(issues[0]?.id ?? '');
  const task = issues.find(t => t.id === id);
  return (
    <>
      <section className="fx-card">
        <label className="fx-label">
          Melyik anyagigényhez
          <select className="fx-input" value={id} onChange={e => setId(e.target.value)}>
            <option value="">Igény nélkül</option>
            {issues.map(t => (
              <option key={t.id} value={t.id}>
                {taskCode(t)} · {t.doc || t.lines.map(l => l.name || l.sku).join(', ')}
              </option>
            ))}
          </select>
        </label>
      </section>
      <MoveForm
        key={id}
        meta={meta}
        type="return"
        refresh={refresh}
        from={task?.toWh}
        to={task?.fromWh}
        task={task ? { ...task, lines: task.lines.map(l => ({ ...l, done: 0, qty: l.done })) } : undefined}
      />
    </>
  );
}

// ---------- Készletlekérdezés ----------
/** Termékfotó a kamerával: kép nélküli cikknél azonnal a cikk képe lesz, meglévő képnél a csere a gépen jóváhagyandó. */
function ProductPhoto({
  meta,
  sku,
  name,
  refresh,
}: {
  meta: Meta;
  sku: string;
  name: string;
  refresh: () => Promise<void>;
}) {
  const p = findProduct(meta.products, sku);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  async function upload(file: File) {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const form = new FormData();
      form.append('sku', p?.sku ?? sku);
      form.append('file', await prepareCatalogImage(file), 'pda.jpg');
      const r = await call<{ status: 'saved' | 'pending' }>('/api/catalog/pda-photo', { method: 'POST', body: form });
      setMsg(r.status === 'saved' ? 'A fotó a cikk képe lett.' : 'A csere a gépen jóváhagyásra vár (Termékek).');
      await refresh();
    } catch (e) {
      setError(e instanceof OfflineError ? 'Nincs kapcsolat – a fotó most nem tölthető fel.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wms-correct-head">
      {p?.image ? (
        <img src={'/api/catalog/file?key=' + encodeURIComponent(p.image)} alt={name} />
      ) : (
        <span className="wms-correct-noimg">Nincs kép</span>
      )}
      <div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
        <button type="button" className="fx-btn" disabled={busy || !p} onClick={() => input.current?.click()}>
          {busy ? 'Feltöltés…' : p?.image ? '📷 Új fotó (csere engedéllyel)' : '📷 Fotó a termékről'}
        </button>
        {!p && <small>A cikkszám nincs a Termékek között.</small>}
        {p?.photoPending && !msg && <small>Új fotó jóváhagyásra vár a gépen.</small>}
        {msg && <small className="fx-ok">{msg}</small>}
        {error && <small className="fx-error">{error}</small>}
      </div>
    </div>
  );
}

function StockQuery({ meta, stock, refresh }: { meta: Meta; stock: StockSummary[]; refresh: () => Promise<void> }) {
  const c = meta.config;
  const [q, setQ] = useState('');
  // egy mező: raktárhelyes készlet + minden termék a törzsadatból és a készlet-Excelből (a nulla készletűek is)
  const hits = useMemo(
    () =>
      q.trim().length < 2
        ? []
        : stock
            .filter(x => searchMatch(x.name + ' ' + x.sku + ' ' + x.rows.map(r => r.lot).join(' '), q))
            .sort((a, b) => Number(norm(b.sku) === norm(q)) - Number(norm(a.sku) === norm(q)))
            .slice(0, 30),
    [q, stock],
  );
  const others = useMemo(() => {
    const exact = findProduct(meta.products, q);
    const list = productMatches(meta.products, q, new Set(hits.map(h => h.sku)), 30);
    return exact && !hits.some(h => h.sku === exact.sku) && !list.includes(exact) ? [exact, ...list] : list;
  }, [q, hits, meta.products]);
  return (
    <>
      <section className="fx-card">
        <label className="fx-label">Vonalkód, cikkszám, név, raklap</label>
        <CodeInput value={q} onChange={setQ} onEnter={() => undefined} onScan={setQ} />
      </section>
      {q.trim().length >= 2 && !hits.length && !others.length && <p className="fx-muted fx-pad">Nincs találat.</p>}
      {hits.map(s => (
        <section key={s.sku} className="fx-card">
          <strong>
            {s.name || s.sku} · {s.sku}
          </strong>
          <ProductPhoto meta={meta} sku={s.sku} name={s.name} refresh={refresh} />
          <div className="wms-kpis">
            <span>
              <b>{fmtQty(s.available, s.unit)}</b> kiadható
            </span>
            <span>összes {fmtQty(s.total, s.unit)}</span>
            <span>foglalt {fmtQty(s.reserved, s.unit)}</span>
            <span>zárolt {fmtQty(s.blocked, s.unit)}</span>
            <span>úton {fmtQty(s.transit, s.unit)}</span>
          </div>
          {s.rows.map(r => (
            <small key={r.wh + r.loc + r.lot}>
              {place(c, r.wh, r.loc)} {r.lot && '· ' + r.lot}: <b>{fmtQty(r.qty, r.unit)}</b> {r.blocked && '· ZÁROLT'}
            </small>
          ))}
        </section>
      ))}
      {others.map(p => (
        <section key={p.sku} className="fx-card">
          <strong>
            {p.name || p.sku} · {p.sku}
          </strong>
          <ProductPhoto meta={meta} sku={p.sku} name={p.name} refresh={refresh} />
          <small className="fx-muted">Nincs raktárhelyen nyilvántartva · {stockNote(p)}</small>
        </section>
      ))}
    </>
  );
}

// ---------- Leltár ----------
function CountHub({ meta, refresh }: { meta: Meta; refresh: () => Promise<void> }) {
  const c = meta.config;
  const [counts, setCounts] = useState<WmsCount[]>([]),
    [active, setActive] = useState<WmsCount | null>(null),
    [wh, setWh] = useState(c.warehouses.find(w => w.kind !== 'transit')?.code ?? ''),
    [loc, setLoc] = useState(''),
    [error, setError] = useState('');
  const load = useCallback(
    () =>
      api
        .get<{ counts: WmsCount[] }>('counts')
        .then(r => setCounts(r.counts))
        .catch(e => setError((e as Error).message)),
    [],
  );
  useEffect(() => {
    void load();
    // a gépen nyitott / törölt leltár néhány másodpercen belül itt is látszik
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);
  if (active)
    return <CountSheet meta={meta} count={active} back={() => (setActive(null), void load(), void refresh())} />;
  const open = counts.filter(x => x.status === 'open');
  return (
    <>
      {error && <p className="fx-error">{error}</p>}
      <h2 className="fx-pad">Folyamatban ({open.length})</h2>
      {open.map(x => (
        <button key={x.id} type="button" className="fx-pick fx-card" onClick={() => setActive(x)}>
          <strong>
            L-{x.no} · {place(c, x.wh, x.loc)} {x.round > 1 && '· ' + x.round + '. számlálás'}
          </strong>
          <small>
            {x.lines.filter(l => l.counted !== null).length} / {x.lines.length} sor megszámolva · {x.by}
          </small>
        </button>
      ))}
      <section className="fx-card">
        <label className="fx-label">
          Új leltár: raktár
          <select className="fx-input" value={wh} onChange={e => (setWh(e.target.value), setLoc(''))}>
            {c.warehouses
              .filter(w => w.kind !== 'transit')
              .map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
          </select>
        </label>
        {(c.warehouses.find(w => w.code === wh)?.locations.length ?? 0) > 0 && (
          <label className="fx-label">
            Tárhely (üresen: az egész raktár)
            <select className="fx-input" value={loc} onChange={e => setLoc(e.target.value)}>
              <option value="">Egész raktár</option>
              {c.warehouses
                .find(w => w.code === wh)!
                .locations.map(l => (
                  <option key={l}>{l}</option>
                ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className="fx-btn fx-primary"
          onClick={async () => {
            try {
              const r = await api.post<{ count: WmsCount }>({ action: 'count-start', wh, loc, id: newId() });
              setActive(r.count);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Leltár indítása
        </button>
      </section>
    </>
  );
}
function CountSheet({ meta, count: initial, back }: { meta: Meta; count: WmsCount; back: () => void }) {
  const c = meta.config;
  const [count, setCount] = useState(initial),
    [values, setValues] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        initial.lines.filter(l => l.counted !== null).map(l => [l.key, String(l.counted).replace('.', ',')]),
      ),
    ),
    [focus, setFocus] = useState(''),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  function locate(r: LookupRow | null, code: string, manual: boolean) {
    setError('');
    const key = r ? [r.sku, r.lot, r.loc].join('|') : '';
    const line = count.lines.find(l =>
      r
        ? l.key === key || (l.sku === r.sku && l.lot === r.lot)
        : norm(l.sku) === norm(code) || norm(l.lot) === norm(code),
    );
    if (line) return setFocus(line.key);
    // a tárhelyen talált, oda nem nyilvántartott tétel
    const p = meta.products.find(x => norm(x.sku) === norm(r?.sku ?? code));
    const sku = r?.sku ?? p?.sku ?? code;
    const lot = r?.lot ?? '';
    const newLine = {
      key: [sku, lot, count.loc].join('|'),
      sku,
      name: r?.name ?? p?.name ?? '',
      unit: r?.unit ?? p?.unit ?? 'db',
      lot,
      loc: count.loc,
      counted: null,
      found: true,
      manual,
    };
    setCount(x => ({ ...x, lines: [...x.lines, newLine] }));
    setFocus(newLine.key);
  }
  async function save(submit: boolean) {
    const lines = count.lines.map(l => {
      const v = values[l.key];
      return { ...l, counted: v === undefined || v === '' ? null : parseQty(v) };
    });
    if (lines.some(l => values[l.key] && l.counted === null))
      return setError('Hibás mennyiség (használj számot, tizedesvesszővel).');
    if (
      submit &&
      lines.some(l => l.counted === null) &&
      !window.confirm('Van számolatlan sor. A számolatlan sor nulla készletnek számít? (Mégse: vissza)')
    )
      return;
    const final = submit ? lines.map(l => ({ ...l, counted: l.counted ?? 0 })) : lines;
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ count: WmsCount }>({
        action: submit ? 'count-submit' : 'count-save',
        id: count.id,
        lines: final,
      });
      setCount(r.count);
      setMsg(submit ? 'Beküldve jóváhagyásra. Az eltérést a jóváhagyó könyveli.' : 'Mentve.');
      if (submit) back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="fx-link" onClick={back}>
        ‹ Vissza
      </button>
      <h2 className="fx-pad">
        L-{count.no} · {place(c, count.wh, count.loc)}
      </h2>
      {msg && <p className="fx-ok">{msg}</p>}
      <ScanBox
        label="Tétel beolvasása (megkeresi a sort, vagy talált tételként felveszi)"
        onPick={(r, m) => locate(r, r.sku, m)}
        onUnknown={(code, m) => locate(null, code, m)}
        products={meta.products}
      />
      <section className="fx-card">
        {count.lines.map(l => (
          <div key={l.key} className={'fx-row wms-line' + (focus === l.key ? ' on' : '')}>
            <div>
              <strong>{l.name || l.sku}</strong>
              <small>
                {l.sku} {l.lot && '· ' + l.lot} {l.loc && '· ' + l.loc} {l.found && '· talált tétel'}
              </small>
            </div>
            <input
              className="fx-input wms-qty"
              inputMode="decimal"
              placeholder="db / kg"
              autoFocus={focus === l.key}
              value={values[l.key] ?? ''}
              onChange={e => setValues(v => ({ ...v, [l.key]: e.target.value }))}
            />
            <span className="fx-muted">{l.unit}</span>
          </div>
        ))}
        {!count.lines.length && <p className="fx-muted">A könyv szerint üres. A talált tételeket olvasd be.</p>}
      </section>
      {error && <p className="fx-error">{error}</p>}
      <div className="fx-row">
        <button type="button" className="fx-btn" disabled={busy} onClick={() => void save(false)}>
          Mentés
        </button>
        <button type="button" className="fx-btn fx-primary" disabled={busy} onClick={() => void save(true)}>
          Beküldés jóváhagyásra
        </button>
      </div>
    </>
  );
}
export { roleLabels };

// ---------- Készletkorrekció ----------
/**
 * Leltár mellett: vonalkód beolvasása → a termék képpel, helyenként a nyilvántartott készlet; a kolléga „+” jellel
 * hozzáad, „−” jellel csökkent. Leltárkorrekcióként könyvelődik (mozgásnaplóban látszik, ellenmozgással visszavonható).
 * „Teljes raktár” fül: egy raktár minden nyilvántartott tétele egy listában, így a raktár végigkorrigálható.
 */
function CorrectHub({ meta, stock, refresh }: { meta: Meta; stock: StockSummary[]; refresh: () => Promise<void> }) {
  const c = meta.config;
  const [mode, setMode] = useState<'one' | 'wh'>('one'),
    [whCode, setWhCode] = useState(''),
    [item, setItem] = useState<{ sku: string; name: string; unit: string } | null>(null),
    [rows, setRows] = useState<LookupRow[]>([]),
    [qty, setQty] = useState<Record<string, string>>({}),
    [note, setNote] = useState(''),
    [newPlace, setNewPlace] = useState({ wh: '', loc: '', lot: '' }),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const canEdit = meta.roles.includes('store') || meta.roles.includes('approver');
  const product = item ? findProduct(meta.products, item.sku) : null;
  const stores = c.warehouses.filter(w => w.kind !== 'transit');
  const newWh = stores.find(w => w.code === newPlace.wh);
  async function open(sku: string, name: string, unit: string) {
    setError('');
    setMsg('');
    setItem({ sku, name, unit });
    try {
      const r = await api.get<{ rows: LookupRow[] }>('lookup', '&code=' + encodeURIComponent(sku));
      setRows(r.rows.filter(x => x.sku === sku));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function correct(
    r: { wh: string; loc: string; lot: string },
    sign: 1 | -1,
    key: string,
    it: { sku: string; name: string; unit: string } | null = item,
  ) {
    if (!it) return;
    const n = parseQty(qty[key] || '1');
    if (n === null || n <= 0) return setError('Adj meg pozitív mennyiséget.');
    setBusy(true);
    setError('');
    try {
      const res = await api.post<{ qty: number }>({
        action: 'correct',
        correct: {
          opId: newId(),
          sku: it.sku,
          name: it.name,
          unit: it.unit,
          wh: r.wh,
          loc: r.loc,
          lot: r.lot,
          delta: sign * n,
          note,
        },
      });
      setQty(q => ({ ...q, [key]: '' }));
      if (item) await open(item.sku, item.name, item.unit);
      setMsg(
        `${it.name || it.sku}: ${sign > 0 ? '+' : '−'}${fmtQty(n, it.unit)} · ${place(c, r.wh, r.loc)} → most ${fmtQty(res.qty, it.unit)}`,
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const control = (
    r: { wh: string; loc: string; lot: string },
    key: string,
    it: { sku: string; name: string; unit: string } | null = item,
  ) => (
    <div className="fx-row wms-correct">
      <button
        type="button"
        className="fx-btn wms-minus"
        disabled={busy || !canEdit}
        onClick={() => void correct(r, -1, key, it)}
        aria-label="Csökkentés"
      >
        −
      </button>
      <input
        className="fx-input wms-qty"
        inputMode="decimal"
        placeholder="1"
        aria-label="Mennyiség"
        value={qty[key] ?? ''}
        onChange={e => setQty(q => ({ ...q, [key]: e.target.value }))}
      />
      <button
        type="button"
        className="fx-btn wms-plus"
        disabled={busy || !canEdit}
        onClick={() => void correct(r, 1, key, it)}
        aria-label="Hozzáadás"
      >
        +
      </button>
    </div>
  );
  const whRows = stock
    .flatMap(s => s.rows)
    .filter(r => r.wh === whCode && r.qty !== 0)
    .sort(
      (a, b) =>
        a.loc.localeCompare(b.loc, 'hu', { numeric: true }) || (a.name || a.sku).localeCompare(b.name || b.sku, 'hu'),
    );
  const tabs = (
    <div className="fx-segment">
      <button type="button" className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>
        Egyesével
      </button>
      <button type="button" className={mode === 'wh' ? 'on' : ''} onClick={() => setMode('wh')}>
        Teljes raktár
      </button>
    </div>
  );
  const notices = (
    <>
      {!canEdit && <p className="fx-warn fx-pad">Készletet raktáros vagy jóváhagyó szerepkörrel lehet korrigálni.</p>}
      {error && <p className="fx-error fx-pad">{error}</p>}
      {msg && <p className="fx-ok fx-pad">{msg}</p>}
    </>
  );
  if (mode === 'wh')
    return (
      <>
        {tabs}
        <section className="fx-card">
          <label className="fx-label">
            Raktár
            <select className="fx-input" value={whCode} onChange={e => setWhCode(e.target.value)}>
              <option value="">Válassz…</option>
              {stores.map(w => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <input
            className="fx-input"
            placeholder="Megjegyzés (pl. leltár, sérült, számolási hiba)"
            maxLength={300}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
        </section>
        {notices}
        {whCode && (
          <section className="fx-card">
            <label className="fx-label">{whRows.length} tétel</label>
            {!whRows.length && <p className="fx-muted">Ebben a raktárban nincs nyilvántartott készlet.</p>}
            {whRows.map(r => {
              const key = r.wh + '|' + r.loc + '|' + r.lot + '|' + r.sku;
              const img = findProduct(meta.products, r.sku)?.image;
              return (
                <div key={key} className="wms-correct-row">
                  <div className="wms-correct-item">
                    {img ? (
                      <img className="wms-thumb" src={'/api/catalog/file?key=' + encodeURIComponent(img)} alt="" />
                    ) : (
                      <span className="wms-thumb wms-correct-noimg">Nincs kép</span>
                    )}
                    <div>
                      <b>{r.name || r.sku}</b>
                      <small>
                        {r.sku}
                        {r.loc ? ' · ' + r.loc : ''}
                        {r.lot ? ' · ' + r.lot : ''}
                        {r.blocked ? ' · zárolt (MEO)' : ''}
                      </small>
                    </div>
                    <span className="wms-book-qty" title="Nyilvántartás szerint">
                      {fmtQty(r.qty, r.unit)}
                    </span>
                  </div>
                  {control(r, key, r)}
                </div>
              );
            })}
          </section>
        )}
      </>
    );
  return (
    <>
      {tabs}
      <ScanBox
        label="Olvasd be a termék vagy a raklap vonalkódját"
        products={meta.products}
        onPick={r => void open(r.sku, r.name, r.unit)}
        onUnknown={code => {
          const p = findProduct(meta.products, code) ?? meta.products.find(x => norm(x.name) === norm(code));
          if (p) void open(p.sku, p.name, p.unit);
          else setError('Ismeretlen vonalkód / cikkszám: ' + code);
        }}
      />
      {notices}
      {item && (
        <section className="fx-card wms-correct-card">
          <div className="wms-correct-head">
            {product?.image ? (
              <img src={'/api/catalog/file?key=' + encodeURIComponent(product.image)} alt={item.name} />
            ) : (
              <span className="wms-correct-noimg">Nincs kép</span>
            )}
            <div>
              <strong>{item.name || item.sku}</strong>
              <small>{item.sku}</small>
              <small>
                Összesen:{' '}
                <b>
                  {fmtQty(
                    rows.reduce((n, r) => n + r.qty, 0),
                    item.unit,
                  )}
                </b>
              </small>
            </div>
          </div>
          <input
            className="fx-input"
            placeholder="Megjegyzés (pl. sérült, talált, számolási hiba)"
            maxLength={300}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
          {!rows.length && <p className="fx-muted">Ennek a terméknek most nincs nyilvántartott készlete.</p>}
          {rows.map(r => {
            const key = r.wh + '|' + r.loc + '|' + r.lot;
            return (
              <div key={key} className="wms-correct-row">
                <div>
                  <b>{place(c, r.wh, r.loc)}</b>
                  <small>
                    {r.lot ? r.lot + ' · ' : ''}nyilvántartás szerint{r.blocked ? ' · zárolt (MEO)' : ''}
                  </small>
                  <span className="wms-book-qty">{fmtQty(r.qty, r.unit)}</span>
                </div>
                {control(r, key)}
              </div>
            );
          })}
          <details className="wms-correct-new">
            <summary>Új helyre (itt még nincs készlet)</summary>
            <div className="fx-row">
              <select
                className="fx-input"
                aria-label="Raktár"
                value={newPlace.wh}
                onChange={e => setNewPlace({ ...newPlace, wh: e.target.value, loc: '' })}
              >
                <option value="">Raktár…</option>
                {stores.map(w => (
                  <option key={w.code} value={w.code}>
                    {w.name}
                  </option>
                ))}
              </select>
              {!!newWh?.locations.length && (
                <select
                  className="fx-input"
                  aria-label="Tárhely"
                  value={newPlace.loc}
                  onChange={e => setNewPlace({ ...newPlace, loc: e.target.value })}
                >
                  <option value="">Tárhely…</option>
                  {newWh.locations.map(l => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {newPlace.wh && control(newPlace, 'new')}
          </details>
        </section>
      )}
    </>
  );
}
