'use client';
import { useState, useRef, useEffect } from 'react';
import { Plus, Search, Trash2, Wand2 } from 'lucide-react';
import type { State } from '../lib/model';
import {
  castingWeekQuantity,
  castingNameKey,
  castingListFor,
  castingListWeek,
  clearCastingList,
} from '../lib/casting-list';
import type { DemandRow, DemandResult } from '../lib/orders';
import CastingListImport from './casting-list-import';
import { CastingMarkQueue, type MarkChange } from '../lib/casting-mark-queue';
const f = (v: number | null) => (v === null ? '—' : v.toLocaleString('hu-HU'));
export default function ApprovedCastingList({
  data,
  save,
  busy,
  today,
  week,
  results,
  onPlan,
  onDrag,
  onChecksSaved,
  onAuto,
  onDailyQty,
}: {
  data: State;
  save: (s: State, m: string) => Promise<boolean>;
  busy: boolean;
  today: string;
  week: string;
  results: DemandResult[];
  onPlan: (r: DemandRow) => void;
  onDrag: (key: string | null) => void;
  onChecksSaved?: (marks: Record<string, boolean>) => void;
  /** Automatikus beosztás a hétre; az eredmény szövege, vagy null, ha megszakították. */
  onAuto?: (keys: string[]) => Promise<string | null>;
  /** Soronkénti napi darab mentése (null: alapérték). */
  onDailyQty?: (key: string, qty: number | null) => Promise<boolean>;
}) {
  const [search, setSearch] = useState(''),
    [markFilter, setMarkFilter] = useState('all'),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [overrides, setOverrides] = useState<Record<string, MarkChange>>({}),
    [cleared, setCleared] = useState(0),
    [autoInfo, setAutoInfo] = useState(''),
    [qtyDraft, setQtyDraft] = useState<Record<string, string>>({}),
    mounted = useRef(true),
    latest = useRef(onChecksSaved),
    queue = useRef<CastingMarkQueue | null>(null),
    locked = busy;
  latest.current = onChecksSaved;
  if (!queue.current)
    queue.current = new CastingMarkQueue(
      async marks => {
        const controller = new AbortController(),
          timeout = setTimeout(() => controller.abort(), 18000);
        try {
          const response = await fetch('/api/casting-checks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ marks }),
            keepalive: true,
            signal: controller.signal,
          });
          const body = (await response.json()) as { error?: string };
          if (!response.ok) throw Error(body.error || 'A jelölések mentése nem sikerült.');
        } catch (e) {
          throw Error(controller.signal.aborted ? 'A hálózat nem válaszolt időben.' : (e as Error).message);
        } finally {
          clearTimeout(timeout);
        }
      },
      change => {
        if (mounted.current) {
          setError('');
          setOverrides(old => ({ ...old, [change.key]: change }));
        }
      },
      marks => {
        latest.current?.(marks);
      },
      (batch, message) => {
        if (!mounted.current) return;
        setOverrides(old => {
          const next = { ...old };
          for (const c of batch) if (next[c.key]?.version === c.version) delete next[c.key];
          return next;
        });
        setError(message + ' A sikertelen jelölések visszaálltak; kattints rájuk újra.');
      },
      value => {
        if (mounted.current) setSaving(value);
      },
    );
  useEffect(() => {
    mounted.current = true;
    const flush = () => void queue.current?.flush();
    if (typeof window !== 'undefined') window.addEventListener('pagehide', flush);
    return () => {
      mounted.current = false;
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  const checked = {
      ...data.orderData?.checked,
      ...Object.fromEntries(Object.values(overrides).map(c => [c.key, c.value])),
    },
    snapshot = castingListFor(data, week),
    other = !snapshot && data.orderData?.active?.mode === 'munka1' ? data.orderData.active : null,
    visible = results.filter(
      r =>
        (markFilter === 'all' || (markFilter === 'checked') === !!checked[r.row.key]) &&
        (!search || castingNameKey([r.row.name, ...r.row.skus].join(' ')).includes(castingNameKey(search))),
    );
  // Tervezésre: a látható (keresés/szűrő), Jelöléssel nem kizárt, még tervezendő sorok
  const selectedKeys = visible.filter(r => !checked[r.row.key] && (r.remaining === null || r.remaining > 0)).map(r => r.row.key),
    daily = data.orderData?.dailyQty ?? {};
  async function commitQty(key: string, raw: string) {
    if (!onDailyQty) return;
    const n = raw.trim() === '' ? null : Math.round(Number(raw.replace(',', '.')));
    if (n !== null && (!Number.isFinite(n) || n < 1 || n > 500)) {
      setError('A napi darab 1 és 500 közötti egész szám lehet.');
      return;
    }
    if ((daily[key] ?? null) !== n && !(await onDailyQty(key, n))) setError('A napi darab mentése nem sikerült.');
    setQtyDraft(old => {
      const next = { ...old };
      delete next[key];
      return next;
    });
  }
  function mark(row: DemandRow, value: boolean) {
    queue.current!.set(row.key, value);
  }
  async function clearList() {
    const active = data.orderData?.active;
    if (!active || locked || saving) return;
    if (
      !window.confirm(
        `A teljes jóváhagyott gyártási lista törlődik (${active.name}, ${active.rows.length} tétel, jelölésekkel együtt). A már betervezett öntéstervek megmaradnak. Utána új listát importálhatsz. Folytatod?`,
      )
    )
      return;
    await queue.current?.flush();
    setOverrides({});
    setSearch('');
    if (!(await save(clearCastingList(data), 'Jóváhagyott gyártási lista törölve: ' + active.name)))
      setError('A törlés nem sikerült. A lista megmaradt.');
    else setCleared(n => n + 1);
  }

  return (
    <details open className="panel casting-list" data-casting-saving={saving ? 'true' : 'false'}>
      <summary title="A Munka1 Excel IGEN jelölésű termékei, a nullás Kell sorokkal. Rendelt és készletadatok, heti terv és fennmaradó öntési igény.">
        <strong>Jóváhagyott gyártási lista</strong>
        <span>{snapshot ? results.length + ' tétel' : 'Üres · új importra vár'} · Összecsukás / lenyitás</span>
      </summary>
      <div className="casting-list-body">
        <div className="casting-list-toolbar">
          <div>
            <h2>Heti gyártástervezés</h2>
            <p>
              {snapshot
                ? `${snapshot.name} · készletnap: ${snapshot.stockDate} · tervfedezet: ${snapshot.planningFrom}-tól`
                : other
                  ? `Erre a hétre még nincs gyártási lista (az utolsó: ${other.name}, ${castingListWeek(other)} hét). Importáld az új Munka1 listát.`
                  : 'Importáld a gyártandó tételeket tartalmazó Munka1 munkalapot.'}
            </p>
          </div>
          <div className="casting-list-actions">
            {snapshot && onAuto && (
              <button
                type="button"
                className="button"
                disabled={locked || saving || !selectedKeys.length}
                title="A látható, pipálatlan (Jelöléssel nem kizárt), még tervezendő sorok tervezése – kereséssel és a Jelölés-szűrővel szűkíthető. Az előző heti karon folytatja, különben a régi öntéstervek karelőzménye szerint, a hét szabad szerszámhelyein. Szerszámcsere csak délelőtt."
                onClick={async () => {
                  setError('');
                  setAutoInfo('');
                  try {
                    const r = await onAuto(selectedKeys);
                    if (r) setAutoInfo(r);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Wand2 size={16} />
                Pipálatlan tételek tervezése{selectedKeys.length ? ` (${selectedKeys.length})` : ''}
              </button>
            )}
            {data.orderData?.active && (
              <button
                type="button"
                className="button danger"
                disabled={locked || saving}
                title="A teljes jóváhagyott lista törlése, új lista kezdése"
                onClick={() => void clearList()}
              >
                <Trash2 size={16} />
                Lista törlése
              </button>
            )}
            <CastingListImport key={cleared} data={data} save={save} busy={locked} today={today} week={week} />
          </div>
        </div>
        {snapshot && (
          <>
            {snapshot.selection !== 'igen' && (
              <p className="notice">
                A korábbi import még a NEM sorokat is tartalmazhatja. Töltsd fel újra a Munka1 Excelt az IGEN szűrés
                alkalmazásához.
              </p>
            )}
            <div className="casting-list-search">
              <label>
                <Search size={17} />
                <input
                  type="search"
                  aria-label="Jóváhagyott gyártási lista keresése"
                  placeholder="Terméknév vagy cikkszám"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </label>
              <label className="casting-mark-filter">
                Jelölés
                <select
                  aria-label="Gyártási lista jelölésszűrő"
                  value={markFilter}
                  onChange={e => setMarkFilter(e.target.value)}
                >
                  <option value="all">Minden tétel</option>
                  <option value="unchecked">Pipálatlan tételek</option>
                  <option value="checked">Pipált tételek</option>
                </select>
              </label>
              <span role="status" aria-live="polite">
                {saving ? 'Jelölések mentése… · ' : ''}
                {visible.length} / {results.length} tétel · {f(visible.reduce((n, r) => n + (r.need ?? 0), 0))} db
                öntendő
              </span>
            </div>
            {autoInfo && (
              <p className="casting-success" role="status">
                {autoInfo}
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Termék</th>
                    <th className="casting-mark-column" scope="col" title="Kész / most nem tervezem">
                      Jelölés
                    </th>
                    <th className="num">Rendelt</th>
                    <th className="num">Félkész</th>
                    <th className="num">Kész</th>
                    <th className="num">Kell</th>
                    <th className="num">Ezen a héten</th>
                    <th className="num">Összesen betervezve</th>
                    <th className="num">Még tervezendő</th>
                    <th className="num" title="Napi öntendő darab · üresen: Ferry/Orex 7, RisingSun 3">
                      Napi db
                    </th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(r => (
                    <tr
                      key={r.row.key}
                      draggable={!locked}
                      className={
                        (r.planned > 0 ? 'casting-row-planned ' : '') +
                        (checked[r.row.key] ? 'casting-row-checked' : '')
                      }
                      onDragStart={e => {
                        if ((e.target as HTMLElement).closest('input,label,button')) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData('application/x-rotatech-demand', r.row.key);
                        e.dataTransfer.effectAllowed = 'copy';
                        onDrag(r.row.key);
                      }}
                      onDragEnd={() => onDrag(null)}
                    >
                      <td>
                        <div className="casting-product-title">
                          <strong>{r.row.name}</strong>
                        </div>
                        <small>
                          Excel {r.row.sourceRow}. sora
                          {r.row.kell !== null && r.row.kell < 0 ? ' · negatív Kell, nincs pozitív öntési igény' : ''}
                        </small>
                        {r.row.skus.length > 0 && <small>{r.row.skus.join(' · ')}</small>}
                        {r.overplanned > 0 && <small>Többletterv: {f(r.overplanned)} db</small>}
                        {r.unknownTargets > 0 && <small>Van célmennyiség nélküli tervtétel</small>}
                        {r.unassigned > 0 && <small>Több tételhez illeszkedő tervkapcsolat ellenőrzendő</small>}
                      </td>
                      <td className="casting-mark-cell">
                        <label className="casting-mark" title="Kész / most nem tervezem · kék sorjelölés">
                          <input
                            type="checkbox"
                            aria-label={r.row.name + ' · kész / nem tervezem'}
                            checked={!!checked[r.row.key]}
                            onChange={e => void mark(r.row, e.target.checked)}
                          />
                        </label>
                      </td>
                      <td className="num">{f(r.row.ordered)}</td>
                      <td className="num">{f(r.row.semi)}</td>
                      <td className="num">
                        <strong
                          className={
                            'casting-ready ' + (r.row.ready !== null && r.row.ready > 0 ? 'has-stock' : 'empty-stock')
                          }
                        >
                          {f(r.row.ready)}
                        </strong>
                      </td>
                      <td className="num casting-kell">{f(r.row.kell)}</td>
                      <td className="num">{f(castingWeekQuantity(r.plans, week))}</td>
                      <td className="num">{f(r.planned)}</td>
                      <td className="num">{f(r.remaining)}</td>
                      <td className="num casting-daily">
                        <input
                          type="number"
                          min={1}
                          max={500}
                          inputMode="numeric"
                          readOnly={locked || !onDailyQty}
                          aria-label={r.row.name + ' · napi öntendő darab'}
                          placeholder="7 / RS 3"
                          title="Napi öntendő darab. Üresen: Ferry/Orex 7, RisingSun 3."
                          value={qtyDraft[r.row.key] ?? (daily[r.row.key] ? String(daily[r.row.key]) : '')}
                          onChange={e => setQtyDraft(old => ({ ...old, [r.row.key]: e.target.value }))}
                          onBlur={e => void commitQty(r.row.key, e.currentTarget.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="casting-plan-add"
                          disabled={locked}
                          title="Öntéstervbe tervezés"
                          aria-label={r.row.name + ' · öntéstervbe tervezés'}
                          onClick={() => onPlan(r.row)}
                        >
                          <Plus size={20} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visible.length && <p className="empty">Nincs a keresésnek megfelelő tétel.</p>}
            </div>
            <p className="footnote">
              A „Kell” az Excel értéke, a készletet nem vonjuk le újra. A negatív forrásérték megmarad, tervezendő
              igénye 0. A fennmaradó igényből az összes már betervezett nap mennyiségét levonjuk. Húzd a sort a kívánt
              napra és öntőkarra, vagy használd a + gombot. A nullás tételek is tervezhetők. A jelölőoszlop pipája
              mentett jelölés; a Pipálatlan szűrővel elrejtheted a kész tételeket.
            </p>
          </>
        )}
        {!snapshot && (
          <p className="notice">
            A Munka1 IGEN jelölésű terméksorai automatikusan jóváhagyottként kerülnek ide. A NEM sorok kimaradnak; külön
            jóváhagyás nincs.
          </p>
        )}
      </div>
    </details>
  );
}
