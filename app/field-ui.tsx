'use client';
// Közös elemek a telefonos felülethez (/m) és a vezetői fülekhez: adatlekérés, fotó, tétel részletei üzenetváltással.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  itemCode,
  maintenanceCategories,
  priorityLabels,
  qualityResults,
  queueActions,
  queueLabels,
  statusLabels,
  type FieldAction,
  type FieldItem,
  type FieldKind,
  type FieldPhoto,
  type MaintenanceTicket,
  type QualityCheck,
  applyAction,
  newMaintenanceTicket,
  newQualityCheck,
  type MaintenanceInput,
  type QualityInput,
} from '../lib/field';
import {
  OfflineError,
  cacheGet,
  cacheSet,
  enqueue,
  markOffline,
  online,
  pendingOps,
  storeBlob,
  subscribe,
  sync,
} from './field-offline';

export type Meta = {
  me: string;
  teams: { name: string; machine: string; members: string[] }[];
  employees: { name: string; role: string }[];
  products: { sku: string; name: string }[];
  tools: { sku: string; name: string }[];
  arms: { id: string; machine: string }[];
};

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await online(url, init);
  if (r.status === 401) {
    if (typeof window !== 'undefined')
      window.location.href =
        '/_hd/belepes?vissza=' + encodeURIComponent(window.location.pathname + window.location.hash);
    throw Error('Bejelentkezés szükséges.');
  }
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw Error(j.error || 'A kérés nem sikerült (' + r.status + ').');
  markOffline(false);
  return j;
} /** Telefonfotó kicsinyítése feltöltés előtt (a mai telefonok 10–20 MB-os képeket készítenek). */
async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size > 60_000_000) throw Error('Képfájlt válassz (legfeljebb 60 MB).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error('Ez a képformátum nem olvasható. Állítsd a kamerát JPEG formátumra.');
  }
  for (const [size, q] of [
    [1600, 0.8],
    [1200, 0.72],
    [900, 0.65],
  ] as const) {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= 1_900_000) {
      bitmap.close();
      return blob;
    }
  }
  bitmap.close();
  throw Error('A kép tömörítése nem sikerült.');
}

export const uploadBlob = (blob: Blob) =>
  call<{ photo: FieldPhoto }>('/api/field/photo', { method: 'POST', body: blob }).then(r => r.photo.key);
/** Kapcsolat nélkül rögzített tétel ideiglenes képe (a szinkronizálásig a telefonon). */
function provisional(kind: FieldKind, data: Record<string, unknown>, id: string): FieldItem {
  const at = new Date().toISOString(),
    by = cacheGet<Meta>('meta')?.me ?? '';
  const d =
    kind === 'quality'
      ? newQualityCheck(data as QualityInput, by, at)
      : newMaintenanceTicket(data as MaintenanceInput, by, at, 1_000_000);
  return { id, kind, no: 0, createdAt: at, updatedAt: at, by, data: d, pending: true };
}
export const fieldApi = {
  meta: async () => {
    try {
      const m = await call<Meta>('/api/field/meta');
      cacheSet('meta', m);
      return m;
    } catch (e) {
      const cached = e instanceof OfflineError ? cacheGet<Meta>('meta') : null;
      if (cached) return cached;
      throw e;
    }
  },
  list: (kind: FieldKind, days = 90) =>
    call<{ items: FieldItem[] }>(`/api/field?kind=${kind}&days=${days}`).then(r => r.items),
  /** Új tétel. Kapcsolat nélkül (vagy helyben tárolt fotóval) a telefonon vár, és később elküldjük. */
  create: async (kind: FieldKind, data: Record<string, unknown>) => {
    const clientId = crypto.randomUUID();
    const local = ((data.photos as FieldPhoto[] | undefined) ?? []).some(p => p.key.startsWith('pending:'));
    if (!local)
      try {
        return (
          await call<{ item: FieldItem }>('/api/field', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kind, data, clientId }),
          })
        ).item;
      } catch (e) {
        if (!(e instanceof OfflineError)) throw e;
      }
    const item = provisional(kind, data, clientId); // a helyi ellenőrzés (pl. hiányzó hiba) itt is érvényes
    await enqueue({ id: clientId, type: 'create', kind, data, at: item.createdAt });
    void sync(uploadBlob);
    return item;
  },
  /** Művelet / üzenet. Kapcsolat nélkül a telefonon vár; a felület azonnal a várható állapotot mutatja. */
  act: async (id: string, action: FieldAction, current?: FieldItem) => {
    const opId = crypto.randomUUID();
    const local = action.action === 'photo' && action.photo.key.startsWith('pending:');
    if (!local && !current?.pending)
      try {
        const r = await call<{ item: FieldItem; warning?: string }>('/api/field', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, action, opId }),
        });
        // a művelet sikerült, de egy kapcsolódó lista (pl. Forma-előkészítés) nem frissült
        if (r.warning) setTimeout(() => window.alert(r.warning), 0);
        return r.item;
      } catch (e) {
        if (!(e instanceof OfflineError) || !current) throw e;
      }
    if (!current) throw Error('Nincs kapcsolat a szerverrel.');
    const at = new Date().toISOString(),
      by = cacheGet<Meta>('meta')?.me ?? '';
    const next = {
      ...current,
      updatedAt: at,
      pending: true,
      data: applyAction(current.kind, current.data, action, by, at),
    };
    await enqueue({ id: opId, type: 'act', itemId: id, action: action as Record<string, unknown>, at });
    void sync(uploadBlob);
    return next;
  },
  /** Fotó: a telefonon kicsinyítjük (max. 2 MB, JPEG); kapcsolat nélkül helyben tároljuk. */
  photo: async (file: File) => {
    const blob = await shrinkPhoto(file);
    try {
      return { key: await uploadBlob(blob), at: new Date().toISOString() };
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
      return { key: await storeBlob(blob), at: new Date().toISOString() };
    }
  },
  /** MEO-tétel törlése (csak a gépen, kapcsolattal). */
  remove: (id: string) =>
    call<{ ok: true }>('/api/field', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    }),
  /** Gyűjtő könyvelése a gépen: utómunka/selejt → raktári gyűjtő, raktári gyűjtő → készletre (csak kapcsolattal). */
  book: (id: string) =>
    call<{ item: FieldItem }>('/api/field/book', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    }),
  /** A várakozó tételek elküldése (kapcsolat helyreálltakor). */
  sync: () => sync(uploadBlob),
};
export const photoUrl = (key: string) => '/api/field/photo?key=' + encodeURIComponent(key);

/** Lista lekérése és frissítése (alapból 20 másodpercenként); kapcsolat nélkül a legutóbbi helyi másolat. */
export function useFieldList(kind: FieldKind, days = 90, every = 20_000) {
  const [items, setItems] = useState<FieldItem[] | null>(null),
    [error, setError] = useState('');
  const load = useCallback(async () => {
    let list: FieldItem[] | null = null;
    try {
      list = await fieldApi.list(kind, days);
      cacheSet(`list:${kind}:${days}`, list);
      setError('');
    } catch (e) {
      if (e instanceof OfflineError) list = cacheGet<FieldItem[]>(`list:${kind}:${days}`) ?? [];
      else setError((e as Error).message);
    }
    if (!list) return;
    // a telefonon váró új tételek is látszanak (amíg el nem küldtük őket)
    const waiting = (await pendingOps().catch(() => []))
      .filter(o => o.type === 'create' && o.kind === kind && !list!.some(i => i.id === o.id))
      .flatMap(o => {
        try {
          return [provisional(kind, (o as { data: Record<string, unknown> }).data, o.id)];
        } catch {
          return [];
        }
      });
    setItems([...waiting, ...list]);
  }, [kind, days]);
  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, every);
    return () => clearInterval(t);
  }, [load, every]);
  const replace = (item: FieldItem) =>
    setItems(list => (list ? [item, ...list.filter(i => i.id !== item.id)] : [item]));
  return { items, error, reload: load, replace };
}

/** Offline-állapot és automatikus szinkronizálás (a telefonos felület tetején). */
export function SyncBanner() {
  const [s, setS] = useState<{ pending: number; syncing: boolean; offline: boolean; error: string } | null>(null);
  useEffect(() => {
    const off = subscribe(setS);
    void fieldApi.sync();
    const again = () => void fieldApi.sync();
    window.addEventListener('online', again);
    const t = setInterval(again, 15_000);
    return () => {
      off();
      window.removeEventListener('online', again);
      clearInterval(t);
    };
  }, []);
  if (!s || (!s.pending && !s.offline && !s.error)) return null;
  return (
    <div className={'fx-sync' + (s.offline ? ' off' : '')} role="status">
      {s.offline ? 'Nincs kapcsolat a szerverrel. ' : ''}
      {s.pending
        ? `${s.pending} tétel a telefonon vár – ${s.syncing ? 'küldés…' : 'a kapcsolat helyreálltakor automatikusan elküldjük.'}`
        : s.offline
          ? 'Amit most rögzítesz, a telefonon tároljuk.'
          : ''}
      {s.error && <span className="fx-error"> {s.error}</span>}
    </div>
  );
}
const time = (at: string) =>
  new Date(at).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const ago = (at: string) => {
  const m = Math.round((Date.now() - Date.parse(at)) / 60000);
  if (m < 1) return 'most';
  if (m < 60) return m + ' perce';
  if (m < 48 * 60) return Math.round(m / 60) + ' órája';
  return Math.round(m / 1440) + ' napja';
};

/** Fotógomb: a telefon kameráját nyitja (capture), feltölti, és visszaadja a fotót. */
export function PhotoButton({
  onPhoto,
  label = 'Fotó',
  disabled,
}: {
  onPhoto: (p: FieldPhoto, preview: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <>
      <button type="button" className="fx-btn" disabled={busy || disabled} onClick={() => input.current?.click()}>
        <span aria-hidden="true">📷</span> {busy ? 'Feltöltés…' : label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          setError('');
          try {
            const p = await fieldApi.photo(f);
            onPhoto(p, URL.createObjectURL(f));
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && <span className="fx-error">{error}</span>}
    </>
  );
}

export function PhotoStrip({ photos }: { photos: FieldPhoto[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className="fx-photos">
        {photos.map(p =>
          p.key.startsWith('pending:') ? (
            <span key={p.key} className="fx-photo-wait">
              📷
              <small>küldésre vár</small>
            </span>
          ) : (
            <button key={p.key} type="button" onClick={() => setOpen(p.key)} aria-label="Fotó megnyitása">
              <img src={photoUrl(p.key)} alt="" loading="lazy" />
            </button>
          ),
        )}
      </div>
      {open && (
        <div className="fx-lightbox" onClick={() => setOpen(null)} role="dialog" aria-label="Fotó">
          <img src={photoUrl(open)} alt="" />
        </div>
      )}
    </>
  );
}

/** Rövid állapotcímke egy tételhez. */
export function StateBadge({ item }: { item: FieldItem }) {
  if (item.kind === 'quality') {
    const q = item.data as QualityCheck;
    const tone =
      q.status === 'done' ? 'done' : q.queue === 'warehouse' ? 'ok' : q.queue === 'afterwork' ? 'repair' : 'scrap';
    const text =
      q.status === 'done'
        ? queueActions[q.queue].doneState
        : queueLabels[q.queue] + (q.status === 'progress' ? ' · folyamatban' : '');
    return <span className={'fx-badge fx-' + tone}>{text}</span>;
  }
  const m = item.data as MaintenanceTicket;
  return (
    <span className={'fx-badge fx-st-' + m.status}>
      {statusLabels[m.status]}
      {m.status !== 'done' && m.status !== 'rejected' && m.priority !== 'normal'
        ? ' · ' + priorityLabels[m.priority]
        : ''}
    </span>
  );
}

export function itemTitle(item: FieldItem) {
  if (item.kind === 'quality') {
    const q = item.data as QualityCheck;
    return `${q.product || q.sku}${q.serial ? ' · ' + q.serial : ''} · ${q.qty} db`;
  }
  const m = item.data as MaintenanceTicket;
  return `${maintenanceCategories.find(c => c.key === m.category)?.label}${m.asset ? ' · ' + m.asset : ''} · ${m.faultType}`;
}

/** Tétel részletei: adatok, fotók, napló, üzenetváltás, és a megadott műveletgombok. */
export function ItemDetail({
  item,
  onChange,
  actions = [],
  canAddPhoto = true,
}: {
  item: FieldItem;
  onChange: (i: FieldItem) => void;
  actions?: { label: string; action: FieldAction; tone?: 'primary' | 'danger' | 'ok'; askNote?: string }[];
  canAddPhoto?: boolean;
}) {
  const [text, setText] = useState(''),
    [asking, setAsking] = useState<{ label: string; question: string; action: FieldAction } | null>(null),
    [askText, setAskText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function run(a: FieldAction) {
    setBusy(true);
    setError('');
    try {
      onChange(await fieldApi.act(item.id, a, item));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const q = item.kind === 'quality' ? (item.data as QualityCheck) : null,
    m = item.kind === 'maintenance' ? (item.data as MaintenanceTicket) : null;
  return (
    <div className="fx-detail">
      <div className="fx-detail-head">
        <strong>{itemCode(item)}</strong>
        <StateBadge item={item} />
        <small>
          {item.by} · {time(item.createdAt)}
        </small>
      </div>
      <h3>{itemTitle(item)}</h3>
      {q && (
        <dl className="fx-facts">
          <dt>Cikkszám</dt>
          <dd>{q.sku || '—'}</dd>
          <dt>Minősítés</dt>
          <dd>
            {qualityResults.find(r => r.key === q.result)?.label}
            {q.repaired ? ' (javítva)' : ''}
          </dd>
          {q.defect && (
            <>
              <dt>Hiba</dt>
              <dd>{q.defect}</dd>
            </>
          )}
          {(q.due || (q.priority && q.priority !== 'normal')) && (
            <>
              <dt>Teendő</dt>
              <dd>
                {[q.priority ? priorityLabels[q.priority] : '', q.due ? 'határidő: ' + q.due : '']
                  .filter(Boolean)
                  .join(' · ')}
              </dd>
            </>
          )}
          <dt>Gyártotta</dt>
          <dd>{q.team || q.people.join(', ') || '—'}</dd>
          {q.note && (
            <>
              <dt>Leírás</dt>
              <dd>{q.note}</dd>
            </>
          )}
        </dl>
      )}
      {m && (
        <dl className="fx-facts">
          <dt>Leírás</dt>
          <dd>{m.description}</dd>
          <dt>Prioritás</dt>
          <dd>{priorityLabels[m.priority]}</dd>
          {m.due && (
            <>
              <dt>Határidő</dt>
              <dd>{m.due}</dd>
            </>
          )}
          <dt>Felelős</dt>
          <dd>{m.assignee || '—'}</dd>
          {m.doneNote && (
            <>
              <dt>Visszajelzés</dt>
              <dd>{m.doneNote}</dd>
            </>
          )}
        </dl>
      )}
      <PhotoStrip photos={item.data.photos} />
      {(actions.length > 0 || canAddPhoto) && (
        <div className="fx-actions">
          {actions.map(a => (
            <button
              key={a.label}
              type="button"
              className={'fx-btn ' + (a.tone ? 'fx-' + a.tone : '')}
              disabled={busy}
              onClick={async () => {
                if (a.askNote) return setAsking({ label: a.label, question: a.askNote, action: a.action });
                await run(a.action);
              }}
            >
              {a.label}
            </button>
          ))}
          {canAddPhoto && (
            <PhotoButton
              label="Fotó hozzáadása"
              disabled={busy}
              onPhoto={p => void run({ action: 'photo', photo: p })}
            />
          )}
        </div>
      )}
      {asking && (
        <form
          className="fx-ask"
          onSubmit={async e => {
            e.preventDefault();
            const a = asking.action;
            const ok = await run(
              a.action === 'done' || a.action === 'reject' ? { ...a, note: askText.trim() || undefined } : a,
            );
            if (ok) {
              setAsking(null);
              setAskText('');
            }
          }}
        >
          <label className="fx-label">{asking.question}</label>
          <textarea
            className="fx-input"
            rows={2}
            value={askText}
            maxLength={2000}
            onChange={e => setAskText(e.target.value)}
            autoFocus
          />
          <div className="fx-actions">
            <button className="fx-btn fx-ok" disabled={busy}>
              {asking.label}
            </button>
            <button type="button" className="fx-btn" onClick={() => setAsking(null)}>
              Mégse
            </button>
          </div>
        </form>
      )}
      <div className="fx-thread">
        {[
          ...item.data.events.map(e => ({ ...e, kind: 'event' as const })),
          ...item.data.messages.map(e => ({ ...e, kind: 'msg' as const })),
        ]
          .sort((a, b) => a.at.localeCompare(b.at))
          .map((e, i) => (
            <div key={i} className={e.kind === 'msg' ? 'fx-msg' : 'fx-event'}>
              <small>
                {e.by} · {time(e.at)}
              </small>
              <p>{e.text}</p>
            </div>
          ))}
      </div>
      <form
        className="fx-reply"
        onSubmit={async e => {
          e.preventDefault();
          if (!text.trim()) return;
          if (await run({ action: 'message', text: text.trim() })) setText('');
        }}
      >
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Üzenet / kérdés…" maxLength={2000} />
        <button className="fx-btn fx-primary" disabled={busy || !text.trim()}>
          Küldés
        </button>
      </form>
      {error && <p className="fx-error">{error}</p>}
    </div>
  );
}

/** Az adott helyzetben elérhető műveletek egy tételhez (telefon és vezetői nézet közös szabálya). */
export function itemActions(item: FieldItem, role: 'queue' | 'leader' | 'worker' | 'reporter') {
  type A = { label: string; action: FieldAction; tone?: 'primary' | 'danger' | 'ok'; askNote?: string };
  const out: A[] = [];
  if (item.kind === 'quality') {
    const q = item.data as QualityCheck,
      act = queueActions[q.queue];
    if (q.status === 'done') {
      if (role === 'leader') out.push({ label: 'Újranyitás', action: { action: 'reopen' } });
      return out;
    }
    if (role === 'queue' || role === 'leader') {
      if (act.progress && q.status === 'open') out.push({ label: act.progress, action: { action: 'progress' } });
      out.push({
        label: act.done,
        action: { action: 'done' },
        tone: 'ok',
        askNote: q.queue === 'afterwork' ? 'Mit javítottál? (nem kötelező)' : undefined,
      });
    }
    return out;
  }
  const m = item.data as MaintenanceTicket;
  if (m.status === 'done' || m.status === 'rejected') {
    if (role === 'leader' || role === 'reporter') out.push({ label: 'Újranyitás', action: { action: 'reopen' } });
    return out;
  }
  if (role === 'leader' && m.status === 'new') out.push({ label: 'Ütemezés', action: { action: 'schedule' } });
  if ((role === 'worker' || role === 'leader') && m.status !== 'progress')
    out.push({ label: 'Elkezdem', action: { action: 'progress' }, tone: 'primary' });
  if (role === 'worker' || role === 'leader')
    out.push({
      label: 'Kész',
      action: { action: 'done' },
      tone: 'ok',
      askNote: 'Mit javítottál? (visszajelzés a bejelentőnek)',
    });
  if (role === 'leader')
    out.push({
      label: 'Elutasítás',
      action: { action: 'reject' },
      tone: 'danger',
      askNote: 'Miért? (a bejelentő látja)',
    });
  return out;
}
