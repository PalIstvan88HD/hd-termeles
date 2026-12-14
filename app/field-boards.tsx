'use client';
// Vezetői fülek: MEO (gyűjtők, statisztika) és Hibabejelentések (prioritás, sorrend, kiosztás, visszajelzés).
// Az adatok a telefonos felülettel közösek; a lista 20 másodpercenként frissül.
import { dateAdd } from '../lib/model';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  itemCode,
  maintenanceCategories,
  maintenanceOrder,
  maintenanceStats,
  priorityLabels,
  priorityOrder,
  qualityResults,
  qualityStats,
  qualityOrder,
  queueLabels,
  commonDefects,
  faultTypes,
  findProduct,
  searchMatch,
  type MaintenanceCategory,
  statusLabels,
  type FieldItem,
  type MaintenancePriority,
  type MaintenanceTicket,
  type QualityCheck,
  type QualityQueue,
  type QualityEdit,
  type QualityResult,
} from '../lib/field';
import MeoBook from './meo-book';
import type { Warehouse } from '../lib/wms';
import { ago, fieldApi, ItemDetail, itemActions, itemTitle, photoUrl, StateBadge, useFieldList, type Meta } from './field-ui';
import { num as fmt } from '../lib/format';

const day = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(Date.now() - offset * 864e5));
const periods = [
  { days: 1, label: 'Ma' },
  { days: 7, label: '7 nap' },
  { days: 30, label: '30 nap' },
  { days: 90, label: '90 nap' },
];

function PhoneHint() {
  const [host, setHost] = useState('');
  useEffect(() => setHost(window.location.origin), []);
  return (
    <span className="fb-phone">
      Telefonon: <code>{host}/m</code>
    </span>
  );
}
function Bars({ rows, unit }: { rows: { name: string; v: number }[]; unit: string }) {
  const max = Math.max(1, ...rows.map(r => r.v));
  if (!rows.length) return <p className="fx-muted">Nincs adat.</p>;
  return (
    <div className="fb-bars">
      {rows.slice(0, 8).map(r => (
        <div key={r.name} className="fb-barrow" title={r.name}>
          <span>{r.name}</span>
          <i style={{ width: (r.v / max) * 100 + '%' }} />
          <b>
            {fmt(r.v)} {unit}
          </b>
        </div>
      ))}
    </div>
  );
}
function Periods({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label="Időszak">
      {periods.map(p => (
        <button
          key={p.days}
          type="button"
          className={value === p.days ? 'selected' : ''}
          onClick={() => onChange(p.days)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

// ---------------- MEO ----------------
/** Mit csinál a könyvelés az adott gyűjtőben. */
const bookLabel = (q: QualityQueue) =>
  q === 'warehouse' ? 'készletre vétel (késztermékraktár)' : q === 'afterwork' ? 'kijavítva → raktári gyűjtő' : 'mégis jó → raktári gyűjtő';
export function QualityBoard() {
  const [days, setDays] = useState(30),
    [sel, setSel] = useState<string | null>(null),
    [filter, setFilter] = useState<'all' | QualityQueue | 'done'>('all'),
    [search, setSearch] = useState(''),
    [onDay, setOnDay] = useState(day());
  // a kiválasztott nap is beleférjen a letöltött időszakba
  const back = onDay ? Math.ceil((Date.now() - Date.parse(onDay)) / 864e5) + 2 : 0;
  const { items, error, replace, reload } = useFieldList('quality', Math.min(400, Math.max(days, 30, back)));
  const list = ((items ?? []) as FieldItem<QualityCheck>[]).slice().sort(qualityOrder);
  const stats = useMemo(() => qualityStats(list, day(days - 1), day()), [list, days]);
  const [adding, setAdding] = useState(false),
    [meta, setMeta] = useState<Meta | null>(null),
    [actError, setActError] = useState('');
  useEffect(() => {
    fieldApi
      .meta()
      .then(setMeta)
      .catch(() => {});
  }, []);
  async function act(id: string, action: Parameters<typeof fieldApi.act>[1]) {
    setActError('');
    try {
      replace(await fieldApi.act(id, action));
    } catch (e) {
      setActError((e as Error).message);
    }
  }
  /** Javítás egy mezőn; hiba esetén a cella visszaáll (ezért dobja tovább). */
  async function edit(i: FieldItem<QualityCheck>, patch: QualityEdit) {
    setActError('');
    try {
      replace(await fieldApi.act(i.id, { action: 'edit', patch }));
    } catch (e) {
      setActError((e as Error).message);
      throw e;
    }
  }
  async function remove(i: FieldItem<QualityCheck>) {
    if (!window.confirm(`${itemCode(i)} (${itemTitle(i)}) végleges törlése?\nA raktári könyvelése ellenmozgással visszavonódik.`))
      return;
    setActError('');
    try {
      await fieldApi.remove(i.id);
      if (sel === i.id) setSel(null);
      await reload();
    } catch (e) {
      setActError((e as Error).message);
    }
  }
  /**
   * Kézi áthelyezés gyűjtők között (húzással): utómunkából a raktárba „Kijavítva”, egyébként a minősítés változik
   * (Jó / Javításra vár / Rossz). Hibás minősítéshez hibaleírás kell; ha nincs, rákérdez.
   */
  const [dragId, setDragId] = useState<string | null>(null),
    [dropQ, setDropQ] = useState<QualityQueue | null>(null),
    [ask, setAsk] = useState<{ item: FieldItem<QualityCheck>; to: QualityQueue; defect: string } | null>(null);
  async function move(i: FieldItem<QualityCheck>, to: QualityQueue, defect = '') {
    if (i.data.queue === to || i.data.status === 'done') return;
    setActError('');
    try {
      if (i.data.queue === 'afterwork' && to === 'warehouse') {
        replace(await fieldApi.act(i.id, { action: 'done', note: 'kézzel átadva a raktárnak' }));
        return;
      }
      const result = qualityResults.find(r => r.queue === to)!.key;
      const patch: QualityEdit = { result };
      if (result !== 'ok' && !i.data.defect && !i.data.note) {
        // hibaleírás nélkül nem kerülhet utómunkába / selejtbe: rákérdezünk (kis ablak)
        if (!defect.trim()) return setAsk({ item: i, to, defect: '' });
        patch.defect = defect.trim();
      }
      replace(await fieldApi.act(i.id, { action: 'edit', patch }));
    } catch (e) {
      setActError((e as Error).message);
    }
  }
  /**
   * Könyvelés a gépen, soronként vagy a szűrt gyűjtő összes nyitott tétele egyben: az utómunka- és a selejtgyűjtő
   * tétele a raktári gyűjtőbe kerül, a raktári gyűjtőé készletre (késztermékraktár). A PDA gyűjtői is követik.
   */
  const [booking, setBooking] = useState(''),
    [bookInfo, setBookInfo] = useState(''),
    [warehouses, setWarehouses] = useState<Warehouse[]>([]),
    [left, setLeft] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch('/api/wms?view=meta', { cache: 'no-store' })
      .then(r => (r.ok ? (r.json() as Promise<{ config: { warehouses: Warehouse[] } }>) : null))
      .then(j => j && setWarehouses(j.config.warehouses))
      .catch(() => {});
  }, []);
  // részleges könyvelés után a még könyvelhető darab (a raktári feladat hátraléka)
  const whOpenIds = list
    .filter(i => i.data.queue === 'warehouse' && i.data.status !== 'done')
    .map(i => i.id)
    .join(',');
  const loadLeft = useCallback(async () => {
    if (!whOpenIds) return setLeft({});
    const r = await fetch('/api/field/book?ids=' + whOpenIds, { cache: 'no-store' }).catch(() => null);
    const j = r?.ok ? ((await r.json()) as { remaining: Record<string, number> }) : null;
    if (j) setLeft(j.remaining);
  }, [whOpenIds]);
  useEffect(() => {
    void loadLeft();
  }, [loadLeft]);
  async function book(items: FieldItem<QualityCheck>[]) {
    const open = items.filter(i => i.data.status !== 'done');
    if (!open.length) return;
    if (open.length > 1) {
      const q = open[0].data.queue;
      if (!window.confirm(`${queueLabels[q]}: ${open.length} tétel (${fmt(open.reduce((n, i) => n + i.data.qty, 0))} db) könyvelése – ${bookLabel(q)}.
Folytatod?`))
        return;
    }
    setActError('');
    setBookInfo('');
    let ok = 0;
    const bad: string[] = [];
    for (const i of open) {
      setBooking(`Könyvelés: ${ok + bad.length + 1}/${open.length}…`);
      try {
        replace((await fieldApi.book(i.id)).item);
        ok++;
      } catch (e) {
        bad.push(itemCode(i) + ': ' + (e as Error).message);
      }
    }
    setBooking('');
    void loadLeft();
    if (open.length > 1 || bad.length) setBookInfo(`${ok} tétel könyvelve.` + (bad.length ? ' Nem sikerült: ' + bad.join('; ') : ''));
    if (bad.length) setActError(bad.join('; '));
  }
  /** Csapat vagy kolléga(k) a beírt szövegből. */
  const whoPatch = (v: string): QualityEdit => {
    const t = meta?.teams.find(x => x.name === v);
    return t
      ? { team: t.name, people: t.members }
      : {
          team: '',
          people: v
            .split(/[,+]/)
            .map(s => s.trim())
            .filter(Boolean),
        };
  };
  /** Termék a beírt névből vagy cikkszámból (ismeretlen név esetén csak a név változik). */
  const productPatch = (v: string): QualityEdit => {
    const p = meta && (findProduct(meta.products, v) ?? meta.products.find(x => x.name === v));
    return p ? { product: p.name, sku: p.sku } : { product: v };
  };
  const selected = list.find(i => i.id === sel) ?? null;
  const shown = list
    // keresésnél minden letöltött nap; egyébként a kiválasztott nap (vagy az időszak + a nyitottak)
    .filter(i =>
      search
        ? true
        : onDay
          ? dayOf(i.createdAt) === onDay
          : i.createdAt.slice(0, 10) >= day(days - 1) || i.data.status !== 'done',
    )
    .filter(i =>
      filter === 'all'
        ? true
        : filter === 'done'
          ? i.data.status === 'done'
          : i.data.queue === filter && i.data.status !== 'done',
    )
    .filter(
      i =>
        !search ||
        searchMatch(
          itemTitle(i) +
          ' ' +
          i.data.sku +
          ' ' +
          (i.data.serial ?? '') +
          ' ' +
          i.data.defect +
          ' ' +
          i.data.team +
          ' ' +
          i.by,
          search,
        ),
    );
  return (
    <div className="fb-board">
      <div className="fb-bar">
        <Periods value={days} onChange={setDays} />
        <span className="fb-spacer" />
        <PhoneHint />
        <button type="button" className="button primary" onClick={() => setAdding(a => !a)}>
          + Új feladat
        </button>
      </div>
      <SerialSearch onOpen={setSel} />
      {(error || actError) && <div className="error">{error || actError}</div>}
      {bookInfo && !actError && (
        <div className="notice" role="status">
          {bookInfo}
        </div>
      )}
      {adding && meta && (
        <NewQualityTask
          meta={meta}
          onCancel={() => setAdding(false)}
          onDone={item => {
            replace(item);
            setSel(item.id);
            setAdding(false);
          }}
        />
      )}
      <div className="fb-kpis">
        <div className="fb-kpi">
          <span>Ellenőrzött</span>
          <strong>{fmt(stats.total)}</strong>
          <small>db · {stats.checks} rögzítés</small>
        </div>
        <div className="fb-kpi ok">
          <span>Jó</span>
          <strong>{stats.okRate === null ? '—' : fmt(stats.okRate, 1) + '%'}</strong>
          <small>{fmt(stats.ok)} db</small>
        </div>
        <div className="fb-kpi repair">
          <span>Javításra vár</span>
          <strong>{fmt(stats.repair)}</strong>
          <small>db</small>
        </div>
        <div className="fb-kpi scrap">
          <span>Selejt</span>
          <strong>{fmt(stats.scrap)}</strong>
          <small>db</small>
        </div>
      </div>
      {ask && (
        <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && setAsk(null)}>
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fb-ask-title"
            onSubmit={e => {
              e.preventDefault();
              const a = ask;
              setAsk(null);
              void move(a.item, a.to, a.defect);
            }}
          >
            <h2 id="fb-ask-title">
              {itemCode(ask.item)} → {queueLabels[ask.to]}
            </h2>
            <p>{itemTitle(ask.item)} hibátlanként van rögzítve. Áthelyezéshez írd be a hibát.</p>
            <input
              autoFocus
              required
              maxLength={200}
              list="fb-defects"
              placeholder="Mi a hiba?"
              value={ask.defect}
              onChange={e => setAsk({ ...ask, defect: e.target.value })}
            />
            <datalist id="fb-defects">
              {commonDefects.map(d => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setAsk(null)}>
                Mégse
              </button>
              <button type="submit" className="button primary" disabled={!ask.defect.trim()}>
                Áthelyezés
              </button>
            </div>
          </form>
        </div>
      )}
      <div className="fb-cols">
        {(['warehouse', 'afterwork', 'scrap'] as QualityQueue[]).map(q => {
          const open = list.filter(i => i.data.queue === q && i.data.status !== 'done');
          return (
            <div
              key={q}
              className={'fb-col' + (dropQ === q ? ' fb-drop' : '')}
              onDragOver={e => {
                if (!dragId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropQ !== q) setDropQ(q);
              }}
              onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node) && setDropQ(null)}
              onDrop={e => {
                e.preventDefault();
                const it = list.find(x => x.id === dragId);
                setDragId(null);
                setDropQ(null);
                if (it) void move(it, q);
              }}
            >
              <h3>
                {queueLabels[q]}
                <span>
                  {open.length} tétel · {fmt(open.reduce((n, i) => n + i.data.qty, 0))} db
                </span>
              </h3>
              {open.slice(0, 12).map(i => (
                <div
                  key={i.id}
                  className={'fb-card-wrap' + (dragId === i.id ? ' dragging' : '')}
                  draggable
                  title="Húzd át egy másik gyűjtőbe"
                  onDragStart={e => {
                    e.dataTransfer.setData('text/plain', i.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDragId(i.id);
                  }}
                  onDragEnd={() => (setDragId(null), setDropQ(null))}
                >
                  <button
                    type="button"
                    className={'fb-card' + (sel === i.id ? ' sel' : '')}
                    onClick={() => setSel(i.id)}
                  >
                    <strong>{itemTitle(i)}</strong>
                    <small>
                      {itemCode(i)} · {i.data.defect || 'hibátlan'} · {ago(i.createdAt)}
                      {i.data.status === 'progress' ? ' · folyamatban' : ''}
                    </small>
                  </button>
                  {/* törlés megerősítéssel; a raktári könyvelés ellenmozgással visszavonódik */}
                  <button
                    type="button"
                    className="fb-card-del"
                    title={'Törlés: ' + itemCode(i)}
                    aria-label={itemCode(i) + ' (' + itemTitle(i) + ') törlése'}
                    onClick={() => void remove(i)}
                  >
                    ×
                  </button>
                </div>
              ))}
              {open.length > 12 && <small className="fx-muted">+{open.length - 12} további a listában</small>}
              {!open.length && <small className="fx-muted">Üres.</small>}
            </div>
          );
        })}
      </div>
      <div className="fb-stats">
        <div className="fb-stat">
          <h3>Leggyakoribb hibák</h3>
          <Bars rows={stats.defects.map(r => ({ name: r.name, v: r.qty }))} unit="db" />
        </div>
        <div className="fb-stat">
          <h3>Hibás darab csapatonként</h3>
          <Bars rows={stats.teams.map(r => ({ name: r.name, v: r.qty }))} unit="db" />
        </div>
        <div className="fb-stat">
          <h3>Hibás darab termékenként</h3>
          <Bars rows={stats.products.map(r => ({ name: r.name, v: r.qty }))} unit="db" />
        </div>
      </div>
      <div className="fb-bar">
        <div className="segmented">
          {(
            [
              ['all', 'Mind'],
              ['warehouse', 'Raktári'],
              ['afterwork', 'Utómunka'],
              ['scrap', 'Selejt'],
              ['done', 'Lezárt'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" className={filter === k ? 'selected' : ''} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
        <DayFilter value={onDay} onChange={setOnDay} />
        {(filter === 'warehouse' || filter === 'afterwork' || filter === 'scrap') && (
          <button
            type="button"
            className="button primary"
            disabled={!!booking || !shown.some(i => i.data.status !== 'done')}
            title={`A listában látható összes nyitott tétel: ${bookLabel(filter)}`}
            onClick={() => void book(shown)}
          >
            {booking || `Mind könyvelése (${shown.filter(i => i.data.status !== 'done').length})`}
          </button>
        )}
        <input
          className="fb-search"
          type="search"
          placeholder="Keresés (minden nap): termék, cikkszám, azonosító, hiba…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      <datalist id="fb-products">
        {meta?.products.map(p => <option key={p.sku + p.name} value={p.name} label={p.sku} />)}
      </datalist>
      <datalist id="fb-defects">
        {commonDefects.map(d => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <datalist id="fb-who">
        {meta?.teams.map(t => <option key={'t' + t.name} value={t.name} label={t.members.join(' + ')} />)}
        {meta?.employees.map(e => <option key={'e' + e.name} value={e.name} />)}
      </datalist>
      <div className="fb-split">
        <div className="panel">
          <table className="fb-table fb-edit">
            <thead>
              <tr>
                <th>Szám</th>
                <th>Időpont</th>
                <th>Termék</th>
                <th>Egyedi azonosító</th>
                <th>Db</th>
                <th>Minősítés</th>
                <th>Hiba</th>
                <th>Leírás</th>
                <th>Csapat / kolléga</th>
                <th>Prioritás</th>
                <th>Határidő</th>
                <th>Állapot</th>
                <th>Könyvelés</th>
                <th aria-label="Törlés" />
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 300).map(i => (
                <tr key={i.id} className={sel === i.id ? 'sel' : ''} onClick={() => setSel(i.id)}>
                  <td>{itemCode(i)}</td>
                  <td>
                    {new Date(i.createdAt).toLocaleString('hu-HU', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td title={i.data.sku}>
                    <EditCell
                      label="Termék"
                      width="15em"
                      list="fb-products"
                      value={i.data.product || i.data.sku}
                      onSave={v => edit(i, productPatch(v))}
                    />
                  </td>
                  <td>
                    <span className="fb-serial">
                      <EditCell
                        label="Egyedi azonosító"
                        width="9em"
                        value={i.data.serial ?? ''}
                        onSave={v => edit(i, { serial: v })}
                      />
                      {i.data.photos.some(p => p.tag === 'label') && (
                        <a
                          href={photoUrl(i.data.photos.find(p => p.tag === 'label')!.key)}
                          target="_blank"
                          rel="noreferrer"
                          title="Címkefotó"
                          onClick={e => e.stopPropagation()}
                        >
                          📷
                        </a>
                      )}
                    </span>
                  </td>
                  <td>
                    <EditCell
                      label="Darabszám"
                      width="4em"
                      numeric
                      value={String(i.data.qty)}
                      onSave={v => edit(i, { qty: Math.max(1, Number(v) || 1) })}
                    />
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <select
                      value={i.data.result}
                      aria-label="Minősítés"
                      onChange={e => void edit(i, { result: e.target.value as QualityResult }).catch(() => {})}
                    >
                      {qualityResults.map(r => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <EditCell
                      label="Hiba"
                      width="11em"
                      list="fb-defects"
                      value={i.data.defect}
                      onSave={v => edit(i, { defect: v })}
                    />
                  </td>
                  <td>
                    <EditCell label="Leírás" width="12em" value={i.data.note} onSave={v => edit(i, { note: v })} />
                  </td>
                  <td>
                    <EditCell
                      label="Csapat / kolléga"
                      width="11em"
                      list="fb-who"
                      value={i.data.team || i.data.people.join(', ')}
                      onSave={v => edit(i, whoPatch(v))}
                    />
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <PrioritySelect
                      value={i.data.priority ?? 'normal'}
                      disabled={i.data.status === 'done'}
                      onChange={v => void act(i.id, { action: 'priority', priority: v })}
                    />
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <DueInput
                      value={i.data.due ?? ''}
                      late={i.data.status !== 'done'}
                      onChange={v => void act(i.id, { action: 'due', due: v })}
                    />
                  </td>
                  <td>
                    <StateBadge item={i} />
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    {i.data.status !== 'done' && i.data.queue === 'warehouse' && warehouses.length > 0 && (
                      <MeoBook
                        id={i.id}
                        warehouses={warehouses}
                        remaining={left[i.id] ?? i.data.qty}
                        disabled={!!booking}
                        onBooked={async (r, text) => {
                          if (r.item) replace(r.item as FieldItem<QualityCheck>);
                          setBookInfo(`${itemCode(i)}: ${text}` + (r.remaining ? ` · még ${r.remaining} db a raktári gyűjtőben` : ' · lezárva'));
                          await loadLeft();
                        }}
                        onError={setActError}
                      />
                    )}
                    {i.data.status !== 'done' && (i.data.queue !== 'warehouse' || !warehouses.length) && (
                      <button
                        type="button"
                        className="fb-mini fb-book"
                        disabled={!!booking}
                        title={'Könyvelés: ' + bookLabel(i.data.queue)}
                        onClick={() => void book([i])}
                      >
                        {i.data.queue === 'warehouse' ? 'Készletre' : '→ Raktári'}
                      </button>
                    )}
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      className="fb-mini fb-del"
                      title="Törlés"
                      aria-label={itemCode(i) + ' törlése'}
                      onClick={() => void remove(i)}
                    >
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <p className="fx-empty">
              {!items ? 'Betöltés…' : onDay && !search ? `${onDay}: nincs rögzített tétel.` : 'Nincs a szűrésnek megfelelő tétel.'}
            </p>
          )}
        </div>
        <aside className="fb-side">
          {selected ? (
            <ItemDetail item={selected} actions={itemActions(selected, 'leader')} onChange={replace} />
          ) : (
            <p className="fx-empty">Válassz egy tételt a részletekhez és az üzenetváltáshoz.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

// ---------------- Hibabejelentések ----------------
export function MaintenanceBoard() {
  const [days, setDays] = useState(30),
    [sel, setSel] = useState<string | null>(null),
    [showClosed, setShowClosed] = useState(false),
    [meta, setMeta] = useState<Meta | null>(null),
    [error, setError] = useState('');
  const { items, error: listError, replace, reload } = useFieldList('maintenance', Math.max(days, 30));
  useEffect(() => {
    fieldApi
      .meta()
      .then(setMeta)
      .catch(() => {});
  }, []);
  const list = ((items ?? []) as FieldItem<MaintenanceTicket>[]).slice().sort(maintenanceOrder);
  const open = list.filter(i => !['done', 'rejected'].includes(i.data.status));
  const closed = list.filter(
    i => ['done', 'rejected'].includes(i.data.status) && i.createdAt.slice(0, 10) >= day(days - 1),
  );
  const stats = useMemo(() => maintenanceStats(list, day(days - 1), day()), [list, days]);
  const selected = list.find(i => i.id === sel) ?? null;
  const staff = (meta?.employees ?? []).filter(e => /karbantart/i.test(e.role.normalize('NFD').replace(/[̀-ͯ]/g, '')));
  async function act(id: string, action: Parameters<typeof fieldApi.act>[1]) {
    setError('');
    try {
      replace(await fieldApi.act(id, action));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  /** Karbantartási feladat végleges törlése (öntéstervi cserénél a Forma-előkészítésből is kikerül). */
  async function removeTicket(i: FieldItem<MaintenanceTicket>) {
    const plan = i.data.source?.startsWith('plan:');
    if (
      !window.confirm(
        `${itemCode(i)} (${itemTitle(i)}) végleges törlése?` +
          (plan ? '\nÖntéstervi szerszámcsere: a Forma-előkészítés listájából is kikerül (az „Öntésterv frissítése” visszahozza).' : ''),
      )
    )
      return;
    setError('');
    try {
      await fieldApi.remove(i.id);
      if (sel === i.id) setSel(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  /** Fel/le a sorrendben: a szomszéddal cserél sorrendszámot (azonos prioritáson belül). */
  async function move(i: FieldItem<MaintenanceTicket>, dir: -1 | 1) {
    const same = open.filter(x => x.data.priority === i.data.priority);
    const k = same.findIndex(x => x.id === i.id),
      other = same[k + dir];
    if (!other) return;
    const a = i.data.rank,
      b = other.data.rank === a ? a + dir : other.data.rank;
    await act(i.id, { action: 'rank', rank: Math.max(0, b) });
    await act(other.id, { action: 'rank', rank: Math.max(0, a) });
    void reload();
  }
  const rows = showClosed ? [...open, ...closed] : open;
  const [adding, setAdding] = useState(false);
  return (
    <div className="fb-board">
      <div className="fb-bar">
        <Periods value={days} onChange={setDays} />
        <span className="fb-spacer" />
        <PhoneHint />
        <button type="button" className="button primary" onClick={() => setAdding(a => !a)}>
          + Új feladat
        </button>
      </div>
      {adding && meta && (
        <NewMaintenanceTask
          meta={meta}
          staff={staff.map(s => s.name)}
          onCancel={() => setAdding(false)}
          onDone={item => {
            replace(item);
            setSel(item.id);
            setAdding(false);
          }}
        />
      )}
      {(error || listError) && <div className="error">{error || listError}</div>}
      <div className="fb-kpis">
        <div className="fb-kpi scrap">
          <span>Nyitott</span>
          <strong>{open.length}</strong>
          <small>bejelentés</small>
        </div>
        <div className="fb-kpi repair">
          <span>Sürgős / magas</span>
          <strong>{open.filter(i => i.data.priority === 'urgent' || i.data.priority === 'high').length}</strong>
        </div>
        <div className="fb-kpi ok">
          <span>Kész az időszakban</span>
          <strong>{stats.done}</strong>
          <small>/ {stats.total}</small>
        </div>
        <div className="fb-kpi">
          <span>Javítási idő (medián)</span>
          <strong>{stats.medianHours === null ? '—' : fmt(stats.medianHours, 1)}</strong>
          <small>óra</small>
        </div>
      </div>
      <div className="fb-split">
        <div className="panel">
          <div className="fb-bar">
            <h3 style={{ margin: 0 }}>Feladatsor a karbantartóknak</h3>
            <span className="fb-spacer" />
            <label className="check-field">
              <input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Lezártak is
            </label>
          </div>
          <table className="fb-table">
            <thead>
              <tr>
                <th>Sorrend</th>
                <th>Szám</th>
                <th>Mi</th>
                <th>Hiba</th>
                <th>Prioritás</th>
                <th>Határidő</th>
                <th>Felelős</th>
                <th>Állapot</th>
                <th aria-label="Törlés" />
              </tr>
            </thead>
            <tbody>
              {rows.map(i => {
                const isOpen = !['done', 'rejected'].includes(i.data.status);
                return (
                  <tr key={i.id} className={sel === i.id ? 'sel' : ''} onClick={() => setSel(i.id)}>
                    <td onClick={e => e.stopPropagation()}>
                      {isOpen && (
                        <span className="fb-rank">
                          <button type="button" title="Előrébb" onClick={() => void move(i, -1)}>
                            ↑
                          </button>
                          <button type="button" title="Hátrébb" onClick={() => void move(i, 1)}>
                            ↓
                          </button>
                        </span>
                      )}
                    </td>
                    <td>
                      {itemCode(i)}
                      <br />
                      <small className="fx-muted">
                        {i.data.source?.startsWith('plan:') ? 'öntésterv' : ago(i.createdAt)}
                      </small>
                    </td>
                    <td>
                      {maintenanceCategories.find(c => c.key === i.data.category)?.label}
                      {i.data.asset ? ' · ' + i.data.asset : ''}
                    </td>
                    <td>
                      <strong>{i.data.faultType}</strong>
                      <br />
                      <small className="fx-muted">{i.data.description.slice(0, 80)}</small>
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      {isOpen ? (
                        <select
                          value={i.data.priority}
                          onChange={e =>
                            void act(i.id, { action: 'priority', priority: e.target.value as MaintenancePriority })
                          }
                        >
                          {priorityOrder.map(p => (
                            <option key={p} value={p}>
                              {priorityLabels[p]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        priorityLabels[i.data.priority]
                      )}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <DueInput
                        value={i.data.due ?? ''}
                        late={isOpen}
                        disabled={!isOpen}
                        onChange={v => void act(i.id, { action: 'due', due: v })}
                      />
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      {isOpen ? (
                        <select
                          value={i.data.assignee}
                          onChange={e => void act(i.id, { action: 'assign', assignee: e.target.value })}
                        >
                          <option value="">—</option>
                          {[...new Set([...staff.map(s => s.name), i.data.assignee].filter(Boolean))].map(n => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      ) : (
                        i.data.assignee || '—'
                      )}
                    </td>
                    <td>
                      <StateBadge item={i} />
                      {i.data.messages.length > 0 && <small className="fx-muted"> ✉ {i.data.messages.length}</small>}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        className="fb-mini fb-del"
                        title="Törlés"
                        aria-label={itemCode(i) + ' törlése'}
                        onClick={() => void removeTicket(i)}
                      >
                        🗑
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p className="fx-empty">{items ? 'Nincs nyitott bejelentés.' : 'Betöltés…'}</p>}
        </div>
        <aside className="fb-side">
          {selected ? (
            <ItemDetail item={selected} actions={itemActions(selected, 'leader')} onChange={replace} />
          ) : (
            <p className="fx-empty">Válassz egy bejelentést a részletekhez, fotókhoz és az üzenetváltáshoz.</p>
          )}
        </aside>
      </div>
      <div className="fb-stats">
        <div className="fb-stat">
          <h3>Bejelentések típus szerint</h3>
          <Bars rows={stats.byCategory.map(r => ({ name: r.name, v: r.n }))} unit="db" />
        </div>
        <div className="fb-stat">
          <h3>Leggyakrabban hibás</h3>
          <Bars rows={stats.byAsset.map(r => ({ name: r.name, v: r.n }))} unit="db" />
        </div>
        <div className="fb-stat">
          <h3>Hibatípusok</h3>
          <Bars rows={stats.byFault.map(r => ({ name: r.name, v: r.n }))} unit="db" />
        </div>
      </div>
      <p className="fx-muted">
        Állapotok: {Object.values(statusLabels).join(' → ')}. A bejelentő a telefonján („Saját bejelentéseim”) látja az
        állapotot és a válaszokat.
      </p>
    </div>
  );
}

// ---------------- Közös mezők és az „Új feladat” űrlapok ----------------
/** Helyben szerkeszthető cella: kilépéskor vagy Enterre ment, Esc visszaállítja. */
function EditCell({
  value,
  onSave,
  list,
  numeric,
  width,
  label,
}: {
  value: string;
  onSave: (v: string) => Promise<unknown>;
  list?: string;
  numeric?: boolean;
  width?: string;
  label: string;
}) {
  const [v, setV] = useState(value),
    [focus, setFocus] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!focus) setV(value);
  }, [value, focus]);
  async function commit() {
    setFocus(false);
    if (v.trim() === value.trim()) return setV(value);
    setBusy(true);
    try {
      await onSave(v.trim());
    } catch {
      setV(value);
    } finally {
      setBusy(false);
    }
  }
  return (
    <input
      className="fb-cell"
      style={width ? { width } : undefined}
      aria-label={label}
      value={v}
      list={list}
      inputMode={numeric ? 'numeric' : undefined}
      disabled={busy}
      onFocus={() => setFocus(true)}
      onChange={e => setV(numeric ? e.target.value.replace(/\D/g, '') : e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setV(value);
          setFocus(false);
          setTimeout(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}
/** Budapesti naptári nap egy időbélyegből. */
const dayOf = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(iso));
const shiftDay = dateAdd;
/** Napválasztó a MEO-listához: alapból a mai nap; üresen minden nap. */
function DayFilter({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  return (
    <div className="fb-day" role="group" aria-label="Nap szűrése">
      <button type="button" className="fb-mini" disabled={!value} onClick={() => onChange(shiftDay(value, -1))} aria-label="Előző nap">
        ‹
      </button>
      <input type="date" value={value} max={day()} onChange={e => onChange(e.target.value)} aria-label="Nap" />
      <button
        type="button"
        className="fb-mini"
        disabled={!value || value >= day()}
        onClick={() => onChange(shiftDay(value, 1))}
        aria-label="Következő nap"
      >
        ›
      </button>
      <button type="button" className={'fb-mini' + (value === day() ? ' on' : '')} onClick={() => onChange(day())}>
        Ma
      </button>
      <button type="button" className={'fb-mini' + (!value ? ' on' : '')} onClick={() => onChange('')}>
        Minden nap
      </button>
    </div>
  );
}
function PrioritySelect({
  value,
  onChange,
  disabled,
}: {
  value: MaintenancePriority;
  onChange: (v: MaintenancePriority) => void;
  disabled?: boolean;
}) {
  return (
    <select value={value} disabled={disabled} onChange={e => onChange(e.target.value as MaintenancePriority)}>
      {priorityOrder.map(p => (
        <option key={p} value={p}>
          {priorityLabels[p]}
        </option>
      ))}
    </select>
  );
}
/** Határidő: lejárt (és még nyitott) feladatnál pirosan jelölve. */
function DueInput({
  value,
  onChange,
  late,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  late?: boolean;
  disabled?: boolean;
}) {
  return (
    <input
      type="date"
      className={'fb-due' + (late && value && value < day() ? ' late' : value === day() ? ' today' : '')}
      value={value}
      disabled={disabled}
      onChange={e => onChange(e.target.value)}
    />
  );
}

function NewQualityTask({
  meta,
  onDone,
  onCancel,
}: {
  meta: Meta;
  onDone: (i: FieldItem) => void;
  onCancel: () => void;
}) {
  const [product, setProduct] = useState(''),
    [qty, setQty] = useState(1),
    [result, setResult] = useState<'ok' | 'repair' | 'scrap'>('repair'),
    [defect, setDefect] = useState(''),
    [note, setNote] = useState(''),
    [team, setTeam] = useState(''),
    [priority, setPriority] = useState<MaintenancePriority>('normal'),
    [due, setDue] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const found = findProduct(meta.products, product.split(' · ')[0]) ?? meta.products.find(p => p.name === product);
  return (
    <form
      className="panel fb-new"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          onDone(
            await fieldApi.create('quality', {
              sku: found?.sku ?? product.trim(),
              product: found?.name ?? '',
              qty,
              result,
              defect: result === 'ok' ? '' : defect,
              note,
              team,
              people: meta.teams.find(t => t.name === team)?.members ?? [],
              photos: [],
              priority,
              ...(due ? { due } : {}),
            }),
          );
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Új MEO-feladat</h3>
      <div className="fb-new-grid">
        <label className="field">
          <span>Termék (cikkszám vagy név)</span>
          <input list="fb-products" value={product} onChange={e => setProduct(e.target.value)} required />
          <datalist id="fb-products">
            {meta.products.map(p => (
              <option key={p.sku + p.name} value={p.sku ? `${p.sku} · ${p.name}` : p.name} />
            ))}
          </datalist>
          {product && <small>{found ? found.name : 'Nincs ilyen termék a törzsadatokban – így rögzítjük.'}</small>}
        </label>
        <label className="field">
          <span>Darab</span>
          <input
            type="number"
            min={1}
            max={100000}
            value={qty}
            onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <label className="field">
          <span>Gyűjtő (minősítés)</span>
          <select value={result} onChange={e => setResult(e.target.value as typeof result)}>
            {qualityResults.map(r => (
              <option key={r.key} value={r.key}>
                {r.label} → {queueLabels[r.queue]}
              </option>
            ))}
          </select>
        </label>
        {result !== 'ok' && (
          <label className="field">
            <span>Hiba</span>
            <select value={defect} onChange={e => setDefect(e.target.value)}>
              <option value="">Válassz…</option>
              {commonDefects.map(d => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Csapat</span>
          <select value={team} onChange={e => setTeam(e.target.value)}>
            <option value="">—</option>
            {meta.teams.map(t => (
              <option key={t.name} value={t.name}>
                {t.members.join(' + ')}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Prioritás</span>
          <PrioritySelect value={priority} onChange={setPriority} />
        </label>
        <label className="field">
          <span>Határidő</span>
          <input type="date" value={due} onChange={e => setDue(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Leírás / teendő</span>
        <textarea rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      {error && <div className="error">{error}</div>}
      <div className="fx-actions">
        <button className="button primary" disabled={busy}>
          {busy ? 'Mentés…' : 'Feladat felvétele'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </form>
  );
}

function NewMaintenanceTask({
  meta,
  staff,
  onDone,
  onCancel,
}: {
  meta: Meta;
  staff: string[];
  onDone: (i: FieldItem) => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState<MaintenanceCategory>('machine'),
    [asset, setAsset] = useState(''),
    [faultType, setFaultType] = useState(faultTypes[0]),
    [description, setDescription] = useState(''),
    [priority, setPriority] = useState<MaintenancePriority>('normal'),
    [due, setDue] = useState(''),
    [assignee, setAssignee] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const assets =
    category === 'machine'
      ? [...new Set(meta.arms.map(a => a.machine)), ...meta.arms.map(a => a.id)]
      : category === 'mold'
        ? meta.tools.map(t => (t.sku ? t.sku + ' · ' : '') + t.name)
        : [];
  return (
    <form
      className="panel fb-new"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          onDone(
            await fieldApi.create('maintenance', {
              category,
              asset,
              faultType,
              description,
              photos: [],
              priority,
              ...(due ? { due } : {}),
              ...(assignee ? { assignee } : {}),
            }),
          );
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Új karbantartási feladat</h3>
      <div className="fb-new-grid">
        <label className="field">
          <span>Mire vonatkozik</span>
          <select value={category} onChange={e => setCategory(e.target.value as MaintenanceCategory)}>
            {maintenanceCategories.map(c => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Gép / forma / eszköz</span>
          <input list="fb-assets" value={asset} maxLength={200} onChange={e => setAsset(e.target.value)} />
          <datalist id="fb-assets">
            {assets.map(a => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Típus</span>
          <select value={faultType} onChange={e => setFaultType(e.target.value)}>
            {[...faultTypes, 'Megelőző karbantartás', 'Ellenőrzés'].map(f => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Prioritás</span>
          <PrioritySelect value={priority} onChange={setPriority} />
        </label>
        <label className="field">
          <span>Határidő</span>
          <input type="date" value={due} onChange={e => setDue(e.target.value)} />
        </label>
        <label className="field">
          <span>Felelős</span>
          <select value={assignee} onChange={e => setAssignee(e.target.value)}>
            <option value="">—</option>
            {staff.map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Feladat leírása</span>
        <textarea
          required
          minLength={3}
          rows={2}
          maxLength={3000}
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
      </label>
      {error && <div className="error">{error}</div>}
      <div className="fx-actions">
        <button className="button primary" disabled={busy}>
          {busy ? 'Mentés…' : 'Feladat felvétele'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </form>
  );
}

/** Keresés az összes MEO-tétel között, időkorlát nélkül: egyedi azonosító (pl. D12723/1//1), cikkszám, termék. */
function SerialSearch({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState(''),
    [hits, setHits] = useState<FieldItem<QualityCheck>[] | null>(null),
    [error, setError] = useState('');
  async function run() {
    setError('');
    if (q.trim().length < 2) return setHits(null);
    try {
      const r = await fetch('/api/field?kind=quality&q=' + encodeURIComponent(q.trim()), { cache: 'no-store' });
      const j = (await r.json()) as { items?: FieldItem<QualityCheck>[]; error?: string };
      if (!r.ok) throw Error(j.error || 'A keresés nem sikerült.');
      setHits(j.items ?? []);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="fb-serial">
      <div className="filters">
        <input
          placeholder="Termék keresése egyedi azonosítóra (pl. D12723/1//1), cikkszámra – minden időszakban"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void run()}
        />
        <button type="button" className="button" onClick={() => void run()}>
          Keresés
        </button>
        {hits && (
          <button type="button" className="text-button" onClick={() => (setHits(null), setQ(''))}>
            Bezárás
          </button>
        )}
      </div>
      {error && <div className="error">{error}</div>}
      {hits && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tétel</th>
                <th>Egyedi azonosító</th>
                <th>Termék</th>
                <th>Ellenőrizve</th>
                <th>Minősítés</th>
                <th>Állapot</th>
              </tr>
            </thead>
            <tbody>
              {hits.map(i => (
                <tr key={i.id} onClick={() => onOpen(i.id)} style={{ cursor: 'pointer' }}>
                  <td>
                    <strong>{itemCode(i)}</strong>
                  </td>
                  <td>{i.data.serial || '—'}</td>
                  <td>
                    {i.data.product || i.data.sku} <small>{i.data.sku}</small>
                  </td>
                  <td>
                    {new Date(i.createdAt).toLocaleString('hu-HU')} <small>{i.by}</small>
                  </td>
                  <td>{qualityResults.find(r => r.key === i.data.result)?.label}</td>
                  <td>
                    <StateBadge item={i} />
                  </td>
                </tr>
              ))}
              {!hits.length && (
                <tr>
                  <td colSpan={6}>Nincs találat.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
