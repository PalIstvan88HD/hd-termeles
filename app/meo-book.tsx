'use client';
// MEO raktári gyűjtő → készlet: célraktár (késztermék, értékcsökkent, selejt…), tárhely és darabszám választása.
// Ugyanez a sor jelenik meg a Minőségügy → MEO táblában és a Raktár (PDA) → Feladatok listában; mindkettő a MEO
// áttárolási feladatát teljesíti (POST /api/field/book), így a két hely és a PDA gyűjtői szinkronban maradnak.
import { useState } from 'react';
import type { Warehouse } from '../lib/wms';

/** Ahová MEO-tétel könyvelhető: késztermék jellegű (Késztermék, Értékcsökkent) és selejtraktár. */
export const bookTargets = (warehouses: Warehouse[]) => warehouses.filter(w => w.kind === 'finished' || w.kind === 'scrap');

export async function bookMeo(id: string, target: { toWh?: string; toLoc?: string; qty?: number } = {}) {
  const r = await fetch('/api/field/book', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, ...target }),
  });
  const j = (await r.json().catch(() => ({}))) as { error?: string; remaining?: number; item?: unknown };
  if (!r.ok) throw Error(j.error ?? 'A könyvelés nem sikerült.');
  return j;
}

export default function MeoBook({
  id,
  warehouses,
  remaining,
  unit = 'db',
  defaultWh,
  disabled,
  onBooked,
  onError,
}: {
  id: string;
  warehouses: Warehouse[];
  remaining: number;
  unit?: string;
  defaultWh?: string;
  disabled?: boolean;
  onBooked: (r: { remaining?: number; item?: unknown }, text: string) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const targets = bookTargets(warehouses);
  const [wh, setWh] = useState(defaultWh && targets.some(t => t.code === defaultWh) ? defaultWh : (targets[0]?.code ?? '')),
    [loc, setLoc] = useState(''),
    [qty, setQty] = useState(''),
    [busy, setBusy] = useState(false);
  const target = targets.find(t => t.code === wh);
  const n = qty === '' ? remaining : Number(qty.replace(',', '.'));
  return (
    <span className="meo-book" onClick={e => e.stopPropagation()}>
      <select
        aria-label="Célraktár"
        value={wh}
        disabled={disabled || busy}
        onChange={e => (setWh(e.target.value), setLoc(''))}
      >
        {targets.map(t => (
          <option key={t.code} value={t.code}>
            {t.name}
          </option>
        ))}
      </select>
      {!!target?.locations.length && (
        <select aria-label="Tárhely" value={loc} disabled={disabled || busy} onChange={e => setLoc(e.target.value)}>
          <option value="">Tárhely…</option>
          {target.locations.map(l => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      )}
      <input
        aria-label="Könyvelt darab"
        inputMode="decimal"
        placeholder={String(remaining)}
        title={`Legfeljebb ${remaining} ${unit}; üresen: mind`}
        value={qty}
        disabled={disabled || busy}
        onChange={e => setQty(e.target.value)}
      />
      <button
        type="button"
        className="fb-mini fb-book"
        disabled={disabled || busy || !wh || !(n > 0) || n > remaining || (!!target?.locations.length && !loc)}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await bookMeo(id, { toWh: wh, toLoc: loc || undefined, qty: n });
            setQty('');
            await onBooked(r, `${n} ${unit} → ${target?.name ?? wh}`);
          } catch (e) {
            onError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? '…' : 'Készletre'}
      </button>
    </span>
  );
}
