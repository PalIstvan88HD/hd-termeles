'use client';
// Raktár → Termékkészlet: termékkarton egy kattintásra. Minden, ami a termékkel történt: Excel-készlet, PDA-raktár
// raktáranként, minden raktári mozgás (PDA, gép, korrekció), MEO-ellenőrzések, öntésterv és nyitott rendelések.
// A cikkszám 2xxx (gyártási) és 3xxx (rendelési) párja együtt számít, a név ékezet- és kisbetűfüggetlenül.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { State } from '../lib/model';
import { fmtQty, moveLabels, type Move, type StockSummary } from '../lib/wms';
import { itemCode, normText, type FieldItem, type QualityCheck } from '../lib/field';
import type { StockItem } from '../lib/stock-list';

const huDate = (s: string) =>
  s ? new Date(s).toLocaleString('hu-HU', { dateStyle: 'short', timeStyle: 'short' }) : '';
/** A cikkszám és a 2xxx ↔ 3xxx párja. */
export function skuFamily(sku: string) {
  const s = sku.trim().toLowerCase();
  if (!s) return [];
  return /^[23]/.test(s) ? [s, (s[0] === '2' ? '3' : '2') + s.slice(1)] : [s];
}
async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw Error(j.error || 'Nem sikerült betölteni.');
  return j as T;
}

export default function StockProductCard({
  data,
  item,
  onClose,
}: {
  data: State;
  item: StockItem;
  onClose: () => void;
}) {
  const skus = skuFamily(item.sku);
  const names = [item.name, item.product?.name ?? ''].map(n => normText(n.replace(/^\s*test\s+/i, ''))).filter(Boolean);
  const mine = (sku = '', name = '') =>
    skus.includes(sku.trim().toLowerCase()) || (!!name && names.includes(normText(name.replace(/^\s*test\s+/i, ''))));
  const [wms, setWms] = useState<StockSummary[] | null>(null),
    [moves, setMoves] = useState<Move[] | null>(null),
    [checks, setChecks] = useState<FieldItem<QualityCheck>[] | null>(null),
    [whNames, setWhNames] = useState<Record<string, string>>({}),
    [error, setError] = useState('');
  useEffect(() => {
    const fail = (e: unknown) => setError((e as Error).message);
    getJson<{ config: { warehouses: { code: string; name: string }[] } }>('/api/wms?view=meta')
      .then(r => setWhNames(Object.fromEntries(r.config.warehouses.map(w => [w.code, w.name]))))
      .catch(() => {});
    getJson<{ stock: StockSummary[] }>('/api/wms?view=stock')
      .then(r => setWms(r.stock.filter(s => mine(s.sku, s.name))))
      .catch(fail);
    // a mozgásnapló keresése részszöveges: a cikkszám-pár mindkét tagjára, utána pontos szűrés
    Promise.all(skus.map(s => getJson<{ moves: Move[] }>('/api/wms?view=moves&limit=2000&q=' + encodeURIComponent(s))))
      .then(rs => {
        const seen = new Set<string>();
        setMoves(
          rs
            .flatMap(r => r.moves)
            .filter(m => mine(m.sku, m.name) && !seen.has(m.id) && seen.add(m.id))
            .sort((a, b) => b.at.localeCompare(a.at)),
        );
      })
      .catch(fail);
    // MEO (SharePoint): cikkszámra és névre is (a SharePoint-termékek cikkszáma eltérhet), utána pontos szűrés
    Promise.all(
      [...skus, ...names].map(s =>
        getJson<{ items: FieldItem<QualityCheck>[] }>('/api/meo?days=400&q=' + encodeURIComponent(s)),
      ),
    )
      .then(rs => {
        const seen = new Set<string>();
        setChecks(
          rs
            .flatMap(r => r.items)
            .filter(i => mine(i.data.sku, i.data.product) && !seen.has(i.id) && seen.add(i.id))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      })
      .catch(fail);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [item.sku]);

  const today = new Date().toISOString().slice(0, 10);
  const plans = (data.plans ?? [])
    .filter(p => p.date >= today && !p.done && mine(p.sku, p.product))
    .sort((a, b) => a.date.localeCompare(b.date) || a.arm.localeCompare(b.arm));
  const orders = (data.manufacturing?.orders?.rows ?? []).filter(r => r.qty > 0 && mine(r.sku, r.name));
  const whName = (code: string) => whNames[code] ?? code;
  const wmsRows = (wms ?? []).flatMap(s => s.rows).filter(r => r.qty !== 0);
  const byWh = new Map<string, number>();
  for (const r of wmsRows) byWh.set(r.wh, (byWh.get(r.wh) ?? 0) + r.qty);
  const unit = item.unit || 'db';
  const result = { ok: 'Jó', repair: 'Utómunka', scrap: 'Selejt' } as Record<string, string>;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal spc" role="dialog" aria-modal="true" aria-labelledby="spc-title">
        <div className="spc-head">
          {item.image ? (
            <img src={'/api/catalog/file?key=' + encodeURIComponent(item.image.key)} alt="" />
          ) : (
            <span className="spc-noimg">Nincs kép</span>
          )}
          <div>
            <h2 id="spc-title">{item.name.replace(/^\s*test\s+/i, '')}</h2>
            <p>
              {skus.join(' / ')}
              {item.product && item.product.name !== item.name ? ' · ' + item.product.name : ''}
            </p>
            <p className="spc-big">
              {fmtQty(item.qty ?? 0, unit)} <small>Excel-készlet</small>
            </p>
          </div>
          <button type="button" className="icon-button" aria-label="Bezárás" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {error && <p className="error">{error}</p>}

        <h3>Készlet raktáranként (PDA-raktár)</h3>
        {!wms ? (
          <p className="muted">Betöltés…</p>
        ) : !wmsRows.length ? (
          <p className="muted">Nincs raktárhelyen nyilvántartott készlet.</p>
        ) : (
          <div className="spc-chips">
            {[...byWh].map(([wh, q]) => (
              <span key={wh} className="spc-chip">
                <b>{fmtQty(q, unit)}</b> {whName(wh)}
                <small>
                  {wmsRows
                    .filter(r => r.wh === wh && (r.loc || r.lot))
                    .map(r => [r.loc, r.lot].filter(Boolean).join(' · ') + ': ' + fmtQty(r.qty))
                    .join(', ')}
                </small>
              </span>
            ))}
          </div>
        )}

        <h3>Öntésterv ({plans.length})</h3>
        {!plans.length ? (
          <p className="muted">Nincs betervezve.</p>
        ) : (
          <table className="spc-table">
            <tbody>
              {plans.slice(0, 30).map(p => (
                <tr key={p.id}>
                  <td>{p.date}</td>
                  <td>
                    {p.arm} {p.side}
                  </td>
                  <td>{p.mold}</td>
                  <td className="num">{p.qty ?? '—'} db</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h3>Nyitott rendelések ({orders.length})</h3>
        {!orders.length ? (
          <p className="muted">Nincs nyitott rendelés.</p>
        ) : (
          <table className="spc-table">
            <tbody>
              {orders.map(r => (
                <tr key={r.row + r.sku}>
                  <td>{r.order || '—'}</td>
                  <td>{r.customer || ''}</td>
                  <td>{r.dueDate ? 'határidő ' + r.dueDate : ''}</td>
                  <td className="num">{fmtQty(r.qty, 'db')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h3>Raktári mozgások ({moves?.length ?? '…'})</h3>
        {!moves ? (
          <p className="muted">Betöltés…</p>
        ) : !moves.length ? (
          <p className="muted">Nincs raktári mozgás.</p>
        ) : (
          <table className="spc-table">
            <tbody>
              {moves.slice(0, 200).map(m => (
                <tr key={m.id}>
                  <td>{huDate(m.at)}</td>
                  <td>
                    {moveLabels[m.type]}
                    {m.manual ? ' · kézi' : ''}
                  </td>
                  <td>
                    {[
                      m.fromWh && whName(m.fromWh) + (m.fromLoc ? '/' + m.fromLoc : ''),
                      m.toWh && whName(m.toWh) + (m.toLoc ? '/' + m.toLoc : ''),
                    ]
                      .filter(Boolean)
                      .join(' → ')}
                    {m.lot ? ' · ' + m.lot : ''}
                    {m.note ? ' · ' + m.note : ''}
                  </td>
                  <td>{m.by}</td>
                  <td className="num">{fmtQty(m.qty, m.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h3>MEO-ellenőrzések ({checks?.length ?? '…'})</h3>
        {!checks ? (
          <p className="muted">Betöltés…</p>
        ) : !checks.length ? (
          <p className="muted">Nincs MEO-ellenőrzés.</p>
        ) : (
          <table className="spc-table">
            <tbody>
              {checks.slice(0, 100).map(i => (
                <tr key={i.id}>
                  <td>{huDate(i.createdAt)}</td>
                  <td>{itemCode(i)}</td>
                  <td>{result[i.data.result] ?? i.data.result}</td>
                  <td>{i.by}</td>
                  <td className="num">{i.data.qty} db</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
