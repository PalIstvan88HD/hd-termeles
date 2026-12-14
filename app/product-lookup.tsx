'use client';
// Raktár · Terméklekérdezés: több termék is kiválasztható, mindegyik saját kártyán (egy lapon egy termék, nagy képpel).
// Keresés név vagy cikkszám szerint (katalógus). Statisztika a NormaX termelési előzményből (leöntött darab =
// „Termék” sorok): havi és éves bontás, alapanyag kg (darab × katalógus-súly, becslés), öntőkarok.
// Szerkesztés: név, cikkszám, súlyok, megjegyzés, fénykép feltöltése.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Pencil, Search, X } from 'lucide-react';
import type { Actual, State } from '../lib/model';
import { catalogItems, filterCatalog, searchKey, type CatalogItem } from '../lib/catalog';
import { prepareCatalogImage } from '../lib/catalog-image';
import { kgPerPiece, productStats } from '../lib/product-lookup';
import MaterialLookup from './material-lookup';
import { TechFields } from './color-fields';
import { paletteColor, swatchHex } from '../lib/material-lookup';

const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
type Props = { data: State; save: (s: State, m: string) => Promise<boolean>; busy: boolean };

export default function ProductLookup({ data, save, busy }: Props) {
  const all = useMemo(() => catalogItems(data.catalog, data.products).filter(p => p.kind === 'product'), [data.catalog, data.products]);
  const [mode, setMode] = useState<'product' | 'material'>('product'),
    [q, setQ] = useState(''),
    [ids, setIds] = useState<string[]>([]);
  const found = q.trim() ? [...filterCatalog(all, q, ''), ...filterCatalog(all, '', q)].filter((p, i, a) => a.indexOf(p) === i).slice(0, 30) : [];
  const chosen = ids.map(id => all.find(x => x.id === id)).filter((p): p is CatalogItem => !!p);
  const toggle = (id: string) => setIds(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));

  return (
    <section className="panel product-lookup">
      <div className="panel-head">
        <div>
          <h2>Terméklekérdezés</h2>
          <p>Termék: kép, leöntött darab havonta és évente, alapanyag kg, öntőkarok. Alapanyag: felhasználás időszakra, rendelési igény. Több tétel is kiválasztható.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Lekérdezés">
          {(['product', 'material'] as const).map(k => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? 'active' : ''} onClick={() => setMode(k)}>
              {k === 'product' ? 'Termék' : 'Alapanyag'}
            </button>
          ))}
        </div>
      </div>
      {mode === 'material' ? (
        <MaterialLookup data={data} />
      ) : (
        <>
          <label className="field pl-search">
            <span>Termék hozzáadása</span>
            <span className="pl-input">
              <Search size={15} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="pl. 1M3 vagy 300123" autoFocus />
            </span>
          </label>
          {q.trim() && (
            <div className="pl-results">
              {found.map(x => (
                <button key={x.id} type="button" className={'pl-hit' + (ids.includes(x.id) ? ' active' : '')} onClick={() => toggle(x.id)}>
                  {ids.includes(x.id) ? '✓ ' : '+ '}
                  <b>{x.name}</b> <span className="muted">{x.sku || 'nincs cikkszám'}</span>
                </button>
              ))}
              {!found.length && <p className="footnote">Nincs találat.</p>}
            </div>
          )}
          {chosen.length > 0 && (
            <div className="pl-chips">
              {chosen.map(p => (
                <span key={p.id} className="pl-chip">
                  {p.name}
                  <button type="button" aria-label={`${p.name} eltávolítása`} onClick={() => toggle(p.id)}>
                    <X size={13} />
                  </button>
                </span>
              ))}
              {chosen.length > 1 && (
                <button type="button" className="text-button" onClick={() => setIds([])}>
                  Mind törlése
                </button>
              )}
            </div>
          )}
          {chosen.map(p => (
            <ProductCard
              key={p.id}
              p={p}
              all={all}
              {...{ data, save, busy }}
              // a csak névvel ismert termék mentéskor új azonosítót kap: a kiválasztás kövesse
              onSaved={next => next !== p.id && setIds(list => list.map(x => (x === p.id ? next : x)))}
            />
          ))}
        </>
      )}
    </section>
  );
}

function ProductCard({ p, all, data, save, busy, onSaved }: Props & { p: CatalogItem; all: CatalogItem[]; onSaved: (id: string) => void }) {
  const [edit, setEdit] = useState<CatalogItem | null>(null),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    [records, setRecords] = useState<{ key: string; rows: Actual[] } | null>(null);
  const photo = useRef<HTMLInputElement>(null);
  // a termék öntött sorai a szerverről (a böngészőben lévő előzményben nincs terméknév)
  const key = JSON.stringify([p.name, p.sku]);
  useEffect(() => {
    const c = new AbortController();
    fetch(`/api/reports/product?name=${encodeURIComponent(p.name)}&sku=${encodeURIComponent(p.sku)}`, { signal: c.signal, cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as { records?: Actual[]; error?: string };
        if (!r.ok || !j.records) throw Error(j.error);
        setRecords({ key, rows: j.records });
      })
      .catch(e => !c.signal.aborted && setError((e as Error).message || 'A termék statisztikája nem tölthető be.'));
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const stats = useMemo(() => (records?.key === key ? productStats(p, records.rows) : null), [p, records, key]);
  const image = p.attachments.find(a => a.type.startsWith('image/'));

  async function store(item: CatalogItem) {
    setError('');
    if (!item.name.trim() || !item.sku.trim()) return setError('A név és a cikkszám kötelező.'), false;
    if (all.some(x => x.id !== item.id && x.sku && searchKey(x.sku) === searchKey(item.sku)))
      return setError('Ez a cikkszám már egy másik terméknél szerepel.'), false;
    // a régi, csak névvel ismert termék mentéskor kap saját azonosítót
    const next = { ...item, id: item.id.startsWith('legacy:') ? crypto.randomUUID() : item.id, name: item.name.trim(), sku: item.sku.trim() };
    const ok = await save(
      { ...data, catalog: [...(data.catalog ?? []).filter(x => x.id !== next.id), next] },
      `Termék mentve: ${next.sku} · ${next.name}`,
    );
    if (ok) onSaved(next.id);
    return ok;
  }
  async function upload(file: File) {
    if (busy || working) return;
    setWorking(true);
    setError('');
    try {
      if (!(data.catalog ?? []).some(x => x.id === p.id)) throw Error('Előbb add meg a cikkszámot és mentsd el a terméket.');
      const form = new FormData();
      form.set('id', p.id);
      form.set('file', await prepareCatalogImage(file), file.name.replace(/\.[^.]+$/, '') + '.jpg');
      const r = await fetch('/api/catalog/file', { method: 'POST', body: form }),
        j = (await r.json()) as { attachment?: import('../lib/catalog').Attachment; error?: string };
      if (!r.ok || !j.attachment) throw Error(j.error || 'A képfeltöltés nem sikerült.');
      if (!(await store({ ...p, attachments: [j.attachment, ...p.attachments] }))) throw Error('A kép mentése nem sikerült.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Number(v.replace(',', '.'))) || 0);

  if (!stats)
    return error ? <div className="error">{p.name}: {error}</div> : <p className="footnote">{p.name} · betöltés…</p>;
  return (
    <article className="pl-card">
      {error && <div className="error pl-foot">{error}</div>}
      <div className="pl-photo">
        {image ? <img src={'/api/catalog/file?key=' + encodeURIComponent(image.key)} alt={p.name} /> : <span className="muted">Nincs kép</span>}
        <button type="button" className="button" disabled={busy || working} onClick={() => photo.current?.click()}>
          <Camera size={15} /> {working ? 'Feltöltés…' : 'Fénykép feltöltése'}
        </button>
        <input
          ref={photo}
          type="file"
          accept="image/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
      </div>
      <div className="pl-info">
        {edit ? (
          <form
            className="pl-edit"
            onSubmit={async e => {
              e.preventDefault();
              if (await store(edit)) setEdit(null);
            }}
          >
            <label className="field"><span>Név</span><input value={edit.name} maxLength={500} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="field"><span>Cikkszám</span><input value={edit.sku} maxLength={100} onChange={e => setEdit({ ...edit, sku: e.target.value })} /></label>
            <label className="field"><span>Súly (kg/db)</span><input inputMode="decimal" value={edit.weightKg ?? ''} onChange={e => setEdit({ ...edit, weightKg: num(e.target.value) })} /></label>
            <label className="field"><span>Fekete töltet (kg)</span><input inputMode="decimal" value={edit.blackKg ?? ''} onChange={e => setEdit({ ...edit, blackKg: num(e.target.value) })} /></label>
            <label className="field"><span>Natúr töltet (kg)</span><input inputMode="decimal" value={edit.naturalKg ?? ''} onChange={e => setEdit({ ...edit, naturalKg: num(e.target.value) })} /></label>
            <TechFields item={edit} data={data} onChange={patch => setEdit({ ...edit, ...patch })} />
            <label className="field pl-note"><span>Megjegyzés</span><textarea value={edit.note} maxLength={2000} rows={3} onChange={e => setEdit({ ...edit, note: e.target.value })} /></label>
            <div className="pl-actions">
              <button className="button primary" disabled={busy}>Mentés</button>
              <button type="button" className="button" onClick={() => (setEdit(null), setError(''))}>Mégse</button>
            </div>
          </form>
        ) : (
          <>
            <div className="pl-title">
              <h3>{p.name}</h3>
              <button type="button" className="button" disabled={busy} onClick={() => setEdit(p)}>
                <Pencil size={14} /> Szerkesztés
              </button>
            </div>
            <dl className="pl-facts">
              <dt>Cikkszám</dt><dd>{p.sku || '—'}</dd>
              <dt>Súly</dt><dd>{kgPerPiece(p) != null ? fmt(kgPerPiece(p)!) + ' kg/db' : '— (add meg a szerkesztésnél)'}</dd>
              {(p.blackKg != null || p.naturalKg != null) && (<><dt>Töltet</dt><dd>fekete {fmt(p.blackKg ?? 0)} kg · natúr {fmt(p.naturalKg ?? 0)} kg</dd></>)}
              {!!p.colors?.length && (
                <>
                  <dt>Töltet (színek)</dt>
                  <dd>
                    {p.colors.map((c, i) => (
                      <div key={i}>
                        {paletteColor(c.color) && <span className="ml-dot" style={{ background: swatchHex[paletteColor(c.color)] }} />}{' '}
                        {c.color || '—'}
                        {c.kg != null && ` · ${fmt(c.kg)} kg/db`}
                      </div>
                    ))}
                  </dd>
                </>
              )}
              {(p.ovenMinutes != null || p.ovenTempC != null) && (<><dt>Kemence</dt><dd>{p.ovenMinutes != null ? fmt(p.ovenMinutes) + ' perc' : '—'} · {p.ovenTempC != null ? fmt(p.ovenTempC) + ' °C' : '—'}</dd></>)}
              {p.toolChangeNote && (<><dt>Szerszámcsere</dt><dd>{p.toolChangeNote}</dd></>)}
              <dt>Összesen leöntve</dt><dd>{fmt(stats.total)} db{stats.last && ` · utoljára ${stats.last}`}</dd>
              {p.note && (<><dt>Megjegyzés</dt><dd>{p.note}</dd></>)}
            </dl>
          </>
        )}
        <h4>Öntőkarok</h4>
        {stats.arms.length ? (
          <div className="pl-arms">
            {stats.arms.map(a => (
              <span key={a.arm} className="pl-arm">{a.arm} <b>{fmt(a.qty)} db</b></span>
            ))}
          </div>
        ) : (
          <p className="footnote">Nincs termelési adat.</p>
        )}
      </div>
      <div className="pl-stats">
        <div>
          <h4>Éves bontás</h4>
          <table>
            <thead><tr><th>Év</th><th className="num">Leöntött db</th><th className="num">Alapanyag kg</th></tr></thead>
            <tbody>
              {stats.years.map(y => (
                <tr key={y.year}><td>{y.year}</td><td className="num">{fmt(y.qty)}</td><td className="num">{y.kg == null ? '—' : fmt(y.kg)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h4>Havi bontás</h4>
          <table>
            <thead><tr><th>Hónap</th><th className="num">Leöntött db</th><th className="num">Alapanyag kg</th></tr></thead>
            <tbody>
              {stats.months.map(m => (
                <tr key={m.month}><td>{m.month}</td><td className="num">{fmt(m.qty)}</td><td className="num">{m.kg == null ? '—' : fmt(m.kg)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="footnote pl-foot">
        A leöntött darab a NormaX termelési előzményből jön („Szerszám szerelés” sorok). Az alapanyag kg becslés: darab × a
        termék súlya.
      </p>
    </article>
  );
}
