'use client';
// Terméklekérdezés · Alapanyag: színpaletta (szín szerint egyszerre felvehetők az alapanyagok), keresés, több alapanyag
// együtt, időszak-szűrő (-tól, -ig); felhasználás összesen, alapanyagonként, évente és havonta; az aktív rendelésekhez
// szükséges fekete / natúr töltet (lib/material-lookup.ts).
import { budapestToday } from '../lib/model';
import { useMemo, useState } from 'react';
import { Printer, Search, X } from 'lucide-react';
import { printMaterialOrder } from './material-order-print';
import type { State } from '../lib/model';
import { searchKey } from '../lib/catalog';
import { currentInventory, materialColor } from '../lib/material-stock';
import { materialOptions, materialStock, materialUsage, orderLines, orderNeed, swatchHex } from '../lib/material-lookup';

const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 0 });
const today = budapestToday;
const colorOf = (name: string) => materialColor({ name });
const Dot = ({ name }: { name: string }) => (
  <span className="ml-dot" style={{ background: swatchHex[colorOf(name)] ?? 'transparent' }} title={colorOf(name)} />
);

export default function MaterialLookup({ data }: { data: State }) {
  const stock = useMemo(() => materialStock(data), [data]);
  const options = useMemo(
    () => materialOptions(data.materialImports, currentInventory(data).filter(r => r.present).map(r => ({ sku: r.sku, name: r.name }))),
    [data],
  );
  const [q, setQ] = useState(''),
    [skus, setSkus] = useState<string[]>([]),
    [from, setFrom] = useState(() => today().slice(0, 4) + '-01-01'),
    [to, setTo] = useState(today);
  const found = q.trim()
    ? options.filter(o => searchKey(o.name).includes(searchKey(q)) || searchKey(o.sku).includes(searchKey(q))).slice(0, 30)
    : [];
  const palette = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const o of options) m.set(colorOf(o.name), [...(m.get(colorOf(o.name)) ?? []), o.sku]);
    return [...m].sort((a, b) => a[0].localeCompare(b[0], 'hu'));
  }, [options]);
  const toggle = (sku: string) => setSkus(cur => (cur.includes(sku) ? cur.filter(x => x !== sku) : [...cur, sku]));
  // szín szerint: ha mind kiválasztva, elveszi őket; különben hozzáadja a hiányzókat
  const addAll = (list: string[]) =>
    setSkus(cur => (list.every(s => cur.includes(s)) ? cur.filter(s => !list.includes(s)) : [...new Set([...cur, ...list])]));
  const chosen = skus.map(s => options.find(o => o.sku === s)).filter((o): o is (typeof options)[number] => !!o);
  const usages = useMemo(
    () => chosen.map(m => ({ m, u: materialUsage(data.materialImports, m.sku, from, to) })),
    [chosen, data.materialImports, from, to],
  );
  const total = usages.reduce((n, x) => n + x.u.total, 0);
  // készlet: ha valamelyik kiválasztottnál nincs adat, az összeg mellett jelezzük
  const stockOf = (sku: string) => stock.bySku.get(sku),
    stockKnown = chosen.filter(m => stockOf(m.sku) != null),
    stockTotal = stockKnown.reduce((n, m) => n + stockOf(m.sku)!, 0);
  const rows = (pick: 'years' | 'months') => {
    const keys = [...new Set(usages.flatMap(x => x.u[pick].map(r => ('year' in r ? r.year : r.month))))].sort().reverse();
    return keys.map(k => ({
      k,
      per: usages.map(x => x.u[pick].find(r => ('year' in r ? r.year : r.month) === k)?.kg ?? 0),
    }));
  };
  // a kiválasztott alapanyagok színei (a megnevezésből); színenként az aktív rendelések töltetigénye
  const colors = [...new Set(chosen.map(m => colorOf(m.name)).filter(c => c !== 'Nincs besorolva'))];
  const needs = useMemo(() => colors.map(k => ({ k, n: orderNeed(data, k) })), [colors.join(), data]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => orderLines(data, colors), [colors.join(), data]); // eslint-disable-line react-hooks/exhaustive-deps
  // a rendelések blokkban mutatott mennyiségek: rendelt, készleten, gyártandó (db és töltet kg)
  const qtyCols = [
    { k: 'ordered', label: 'Rendelt' },
    { k: 'stock', label: 'Készleten' },
    { k: 'toMake', label: 'Gyártandó' },
  ] as const;
  const [show, setShow] = useState<string[]>(['ordered']);
  const shown = qtyCols.filter(c => show.includes(c.k));
  const lineKg = (l: (typeof lines)[number]) => Object.values(l.kg).reduce((a, b) => a + b, 0);
  const table = (pick: 'years' | 'months', title: string, head: string) => (
    <div>
      <h4>{title}</h4>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{head}</th>
              {chosen.length > 1 && chosen.map(m => <th key={m.sku} className="num" title={m.name}><Dot name={m.name} /> {m.sku}</th>)}
              <th className="num">{chosen.length > 1 ? 'Összesen kg' : 'Felhasználás kg'}</th>
            </tr>
          </thead>
          <tbody>
            {rows(pick).map(r => (
              <tr key={r.k}>
                <td>{r.k}</td>
                {chosen.length > 1 && r.per.map((v, i) => <td key={i} className="num">{v ? fmt(v) : '—'}</td>)}
                <td className="num"><b>{fmt(r.per.reduce((a, b) => a + b, 0))}</b></td>
              </tr>
            ))}
            {!rows(pick).length && (<tr><td colSpan={chosen.length + 2}>Az időszakban nincs felhasználás.</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <>
      <div className="ml-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            try {
              printMaterialOrder(data, today());
            } catch (e) {
              alert((e as Error).message);
            }
          }}
          title="Minden szín: rendelt és gyártandó töltetigény, készlet, különbözet – nyomtatás vagy mentés PDF-ként"
        >
          <Printer size={15} /> Alapanyagrendelés (PDF)
        </button>
      </div>
      {palette.length > 0 && (
        <div className="ml-palette" aria-label="Színpaletta">
          {palette.map(([color, list]) => (
            <button
              key={color}
              type="button"
              className={'ml-swatch' + (list.every(s => skus.includes(s)) ? ' active' : '')}
              onClick={() => addAll(list)}
              title={`${color}: ${list.length} alapanyag hozzáadása / elvétele`}
            >
              <span className="ml-dot big" style={{ background: swatchHex[color] ?? 'transparent' }} />
              {color} <span className="muted">{list.length}</span>
            </button>
          ))}
        </div>
      )}
      <label className="field pl-search">
        <span>Alapanyag hozzáadása</span>
        <span className="pl-input">
          <Search size={15} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="pl. Black vagy 1010" />
        </span>
      </label>
      {q.trim() && (
        <div className="pl-results">
          {found.map(o => (
            <button key={o.sku} type="button" className={'pl-hit' + (skus.includes(o.sku) ? ' active' : '')} onClick={() => toggle(o.sku)}>
              {skus.includes(o.sku) ? '✓ ' : '+ '}
              <Dot name={o.name} /> <b>{o.name}</b> <span className="muted">{o.sku}</span>
            </button>
          ))}
          {!found.length && <p className="footnote">Nincs találat a betöltött alapanyag-exportokban.</p>}
        </div>
      )}
      {!options.length && <p className="footnote">Még nincs betöltött alapanyag-export (Alapanyag menü).</p>}
      {chosen.length > 0 && (
        <div className="pl-chips">
          {chosen.map(m => (
            <span key={m.sku} className="pl-chip">
              <Dot name={m.name} /> {m.name}
              <button type="button" aria-label={`${m.name} eltávolítása`} onClick={() => toggle(m.sku)}>
                <X size={13} />
              </button>
            </span>
          ))}
          {chosen.length > 1 && (
            <button type="button" className="text-button" onClick={() => setSkus([])}>
              Mind törlése
            </button>
          )}
        </div>
      )}
      {chosen.length > 0 && (
        <article className="ml-card">
          <div className="filters">
            <label className="field">
              <span>Időszak kezdete</span>
              <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} />
            </label>
            <label className="field">
              <span>Időszak vége</span>
              <input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} />
            </label>
          </div>
          <div className="ml-kpis">
            <div className="ml-kpi">
              <span>Felhasználás {from} – {to}{chosen.length > 1 ? ` · ${chosen.length} alapanyag` : ''}</span>
              <b>{fmt(total)} kg</b>
            </div>
            <div className="ml-kpi">
              <span>Készleten{stock.date ? ` (${stock.date})` : ''}</span>
              <b>{stockKnown.length ? fmt(stockTotal) + ' kg' : '—'}</b>
              <small>
                {!stock.date
                  ? 'Nincs betöltött alapanyagkészlet (Alapanyag menü).'
                  : stockKnown.length < chosen.length
                    ? `${chosen.length - stockKnown.length} alapanyag nincs a készletlistában`
                    : 'az Alapanyag menü készletlistájából'}
              </small>
            </div>
            {needs.map(({ k, n }) => (
              <div key={k} className="ml-kpi">
                <span><Dot name={k} /> Aktív rendelésekhez kell ({k.toLocaleLowerCase('hu')} töltet)</span>
                <b>{n.lines ? fmt(n.kg) + ' kg' : '—'}</b>
                <small>
                  {n.lines
                    ? `${fmt(n.pieces)} db, ${n.lines} rendelési sor` + (n.products.length <= 4 ? ': ' + n.products.join(', ') : '')
                    : 'Nincs ilyen színű töltet a rendelt termékeknél.'}
                  {n.missing.length > 0 && ` · ${n.missing.length} terméknél nincs megadva töltet`}
                </small>
              </div>
            ))}
            {needs.map(({ k, n }) => {
              // különbözet: a kiválasztott ilyen színű alapanyagok készlete − az aktív rendelések igénye
              const mats = chosen.filter(m => colorOf(m.name) === k && stockOf(m.sku) != null);
              if (!mats.length || !n.lines) return null;
              const diff = mats.reduce((s, m) => s + stockOf(m.sku)!, 0) - n.kg;
              return (
                <div key={'diff-' + k} className={'ml-kpi ' + (diff < 0 ? 'ml-short' : 'ml-surplus')}>
                  <span><Dot name={k} /> Különbözet ({k.toLocaleLowerCase('hu')})</span>
                  <b>{(diff > 0 ? '+' : '') + fmt(diff)} kg</b>
                  <small>{diff < 0 ? 'hiányzik a rendelésekhez' : 'többlet a rendelések után'} · készlet − rendelési igény</small>
                </div>
              );
            })}
          </div>
          {lines.length > 0 && (
            <details className="ml-orders">
              <summary>Rendelések · {lines.length} tétel ({colors.map(c => c.toLocaleLowerCase('hu')).join(', ')} töltet)</summary>
              <div className="ml-checks">
                {qtyCols.map(c => (
                  <label key={c.k}>
                    <input
                      type="checkbox"
                      checked={show.includes(c.k)}
                      onChange={() => setShow(cur => (cur.includes(c.k) ? cur.filter(x => x !== c.k) : [...cur, c.k]))}
                    />{' '}
                    {c.label}
                  </label>
                ))}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Termék</th>
                      <th>Töltet kg/db</th>
                      {shown.map(c => [<th key={c.k} className="num">{c.label} db</th>, <th key={c.k + 'kg'} className="num">{c.label} kg</th>])}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(l => (
                      <tr key={l.name + l.sku}>
                        <td>{l.name} <span className="muted">{l.sku}</span></td>
                        <td>{Object.entries(l.kg).map(([c, v]) => <span key={c}><Dot name={c} /> {v.toLocaleString('hu-HU')} </span>)}</td>
                        {shown.map(c => {
                          const n = l[c.k];
                          return [
                            <td key={c.k} className="num">{n == null ? '—' : fmt(n)}</td>,
                            <td key={c.k + 'kg'} className="num">{n == null ? '—' : fmt(n * lineKg(l))}</td>,
                          ];
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan={2}>Összesen</th>
                      {shown.map(c => [
                        <th key={c.k} className="num">{fmt(lines.reduce((s, l) => s + (l[c.k] ?? 0), 0))}</th>,
                        <th key={c.k + 'kg'} className="num">{fmt(lines.reduce((s, l) => s + (l[c.k] ?? 0) * lineKg(l), 0))}</th>,
                      ])}
                    </tr>
                  </tfoot>
                </table>
              </div>
              {!shown.length && <p className="footnote">Jelöld be, melyik mennyiség kell.</p>}
              <p className="footnote">
                A Tervező igénylistájából: rendelt db (nyitott rendelések), készleten (a rendelés-Excel Munka1 lapjának Kész oszlopa,
                ennek híján a SharePoint-készlet), gyártandó = rendelt − kész (több kész = többlet, gyártandó 0).
                A kg a db × a termék kiválasztott színű töltete. „—”: nincs készletadat.
              </p>
            </details>
          )}
          {chosen.length > 1 && (
            <table className="ml-sum">
              <thead><tr><th>Alapanyag</th><th>Cikkszám</th><th className="num">Felhasználás kg</th><th className="num">Készlet kg</th></tr></thead>
              <tbody>
                {usages.map(({ m, u }) => (
                  <tr key={m.sku}><td><Dot name={m.name} /> {m.name}</td><td>{m.sku}</td><td className="num">{fmt(u.total)}</td><td className="num">{stockOf(m.sku) != null ? fmt(stockOf(m.sku)!) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <details className="ml-orders">
            <summary>Éves és havi bontás</summary>
            <div className="pl-stats">
              {table('years', 'Éves bontás', 'Év')}
              {table('months', 'Havi bontás', 'Hónap')}
            </div>
          </details>
          {needs.some(x => x.n.missing.length) && (
            <details className="footnote">
              <summary>Töltet nélküli termékek a rendelésekben</summary>
              {[...new Set(needs.flatMap(x => x.n.missing))].slice(0, 200).join(' · ')}
            </details>
          )}
          <p className="footnote">
            A felhasználás az Alapanyag menüben betöltött exportokból, a készlet az ott betöltött készletlistából jön. A szín a megnevezésből adódik. A rendelési igény
            színenként: nyitott rendelési mennyiség × a termék adott színű töltete (Terméklekérdezés → Szerkesztés → Töltet), az
            összes azonos színű alapanyagra együtt.
          </p>
        </article>
      )}
    </>
  );
}
