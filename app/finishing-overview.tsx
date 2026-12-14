'use client';
// Áttekintés · Utómunka: a termelési importból az utómunkás kollégák „Készremunkálás” fázisa (a dabasi
// „Dabas-készremunkálás” és a „Készremunkálás-műanyag” egy néven, lib/afterwork.ts canonicalPhase).
// Választható nap (‹ ›, dátum): soronként alkalmazott (fényképpel), munkalap neve, megrendelő, beírt darabszám.
// A megrendelő a NormaX export „Megrendelő” oszlopából jön (az import az utómunka-sorokon eltárolja).
// Alapból a tegnapi nap látszik. A fényképező gomb a nap kimutatását (ki, mit, kinek, mennyit) képként a vágólapra teszi
// (Teamsbe beilleszthető); ha a böngésző nem engedi, PNG-fájlként letölti.
import { budapestToday, dateAdd } from '../lib/model';
import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import type { Actual } from '../lib/model';
import type { EmployeePhotos } from '../lib/employees';
import EmployeeAvatar from './employee-avatar';

const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
const today = budapestToday;
const addDays = dateAdd;
export const FINISHING = 'Készremunkálás';

export type FinishingRow = { employee: string; product: string; customer: string; qty: number };
/**
 * Készremunkálás a választott napon: soronként alkalmazott, munkalap neve, megrendelő (a NormaX „Megrendelő”
 * oszlopából) és beírt darabszám; a 0 darabos sorok kimaradnak. Mellette a hónap elejétől a napig összesített darab.
 */
export function finishingSummary(records: Actual[], date: string) {
  const from = date.slice(0, 8) + '01';
  const all = records.filter(r => (r.phase || r.kind) === FINISHING && r.qty > 0 && r.date <= date);
  const lines = new Map<string, FinishingRow>();
  for (const r of all.filter(r => r.date === date)) {
    const employee = r.employee?.trim() || 'Nincs megadva',
      product = r.product || '—',
      customer = r.customer?.trim() || '',
      key = JSON.stringify([employee, product, customer]);
    const l = lines.get(key) ?? { employee, product, customer, qty: 0 };
    l.qty += r.qty;
    lines.set(key, l);
  }
  const rows = [...lines.values()].sort((a, b) => a.employee.localeCompare(b.employee, 'hu') || b.qty - a.qty);
  return {
    lastDay: all.reduce((m, r) => (r.date > m ? r.date : m), ''),
    day: rows.reduce((n, r) => n + r.qty, 0),
    month: all.filter(r => r.date >= from).reduce((n, r) => n + r.qty, 0),
    rows,
  };
}

/** A nap kimutatása PNG-képként: cím, összesen, soronként alkalmazott, munkalap neve, megrendelő, darab. */
export function finishingImage(rows: FinishingRow[], date: string, total: number): Promise<Blob> {
  const s = 2, pad = 16, rowH = 26, font = '14px Segoe UI, Arial, sans-serif', bold = 'bold ' + font;
  const head = ['Alkalmazott', 'Munkalap neve', 'Megrendelő', 'Darab'],
    body = rows.length
      ? rows.map(r => [r.employee, r.product, r.customer || '—', fmt(r.qty)])
      : [['Erre a napra nincs rögzített készremunkálás.', '', '', '']];
  const ctx = document.createElement('canvas').getContext('2d')!;
  const measure = (f: string, v: string) => ((ctx.font = f), ctx.measureText(v).width);
  const w = head.map((h, i) => Math.max(measure(bold, h), ...body.map(r => measure(font, r[i]))) + 24);
  const title = `Utómunka · Készremunkálás · ${date}`, sum = `Összesen: ${fmt(total)} db`;
  const width = Math.max(w.reduce((a, b) => a + b, 0), 320) + 2 * pad, height = pad * 2 + 30 + 22 + rowH * (body.length + 1);
  const c = ctx.canvas;
  c.width = width * s;
  c.height = height * s;
  ctx.scale(s, s);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1b1f24';
  ctx.font = 'bold 17px Segoe UI, Arial, sans-serif';
  ctx.fillText(title, pad, pad + 10);
  ctx.font = font;
  ctx.fillText(sum, pad, pad + 34);
  let y = pad + 52;
  const x = w.map((_, i) => pad + w.slice(0, i).reduce((a, b) => a + b, 0)),
    last = w.length - 1;
  [head, ...body].forEach((r, ri) => {
    if (ri === 0) { ctx.fillStyle = '#eef1f4'; ctx.fillRect(pad, y, width - 2 * pad, rowH); }
    ctx.fillStyle = '#1b1f24';
    ctx.font = ri === 0 ? bold : font;
    r.forEach((v, i) => {
      if (i === last) { ctx.textAlign = 'right'; ctx.fillText(v, x[last] + w[last] - 8, y + rowH / 2); ctx.textAlign = 'left'; }
      else ctx.fillText(v, x[i] + 8, y + rowH / 2);
    });
    y += rowH;
    ctx.strokeStyle = '#d5dae0';
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width - pad, y); ctx.stroke();
  });
  return new Promise((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(Error('A kép nem készíthető el.'))), 'image/png'));
}

export default function FinishingOverview({ onOpen }: { onOpen: () => void }) {
  const [date, setDate] = useState(() => addDays(today(), -1)),
    [shot, setShot] = useState(''),
    [data, setData] = useState<Actual[] | null>(null),
    [photos, setPhotos] = useState<EmployeePhotos>({}),
    [error, setError] = useState('');
  const from = date.slice(0, 8) + '01';
  useEffect(() => {
    fetch('/api/employees/photos', { cache: 'no-store' })
      .then(r => (r.ok ? (r.json() as Promise<{ photos: EmployeePhotos }>) : null))
      .then(j => j && setPhotos(j.photos))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    fetch(`/api/reports/afterwork?from=${from}&to=${date}`, { signal: c.signal, cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as { records?: Actual[]; error?: string };
        if (!r.ok || !j.records) throw Error(j.error);
        setData(j.records);
        setError('');
      })
      .catch(e => !c.signal.aborted && setError((e as Error).message || 'Az utómunka adatai nem tölthetők be.'));
    return () => c.abort();
  }, [from, date]);
  const s = data && finishingSummary(data, date);
  async function copyImage() {
    if (!s) return;
    const blob = finishingImage(s.rows, date, s.day);
    try {
      // a Promise-t adjuk át, hogy a kattintás engedélye megmaradjon (Safari is)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setShot('Kép a vágólapon: Teamsben Ctrl+V.');
    } catch {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await blob);
      a.download = `utomunka-${date}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setShot('A vágólap nem érhető el: a kép letöltve.');
    }
    setTimeout(() => setShot(''), 4000);
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Utómunka · Készremunkálás</h2>
          <p>A termelési importból (Dabas-készremunkálás, Készremunkálás-műanyag) kollégánként és megrendelőnként.</p>
        </div>
        <button className="text-button" onClick={onOpen}>
          Utómunka kimutatás →
        </button>
      </div>
      <div className="filters">
        <button type="button" className="button" onClick={() => setDate(addDays(date, -1))} aria-label="Előző nap">
          ‹
        </button>
        <label className="field">
          <span>Nap</span>
          <input type="date" value={date} max={today()} onChange={e => e.target.value && setDate(e.target.value)} />
        </label>
        <button type="button" className="button" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))} aria-label="Következő nap">
          ›
        </button>
        {date !== today() && (
          <button type="button" className="button" onClick={() => setDate(today())}>
            Ma
          </button>
        )}
        <button type="button" className="button" disabled={!s} onClick={() => void copyImage()} title="Kép a vágólapra (Teamsbe beilleszthető)" aria-label="Kép a vágólapra">
          <Camera size={15} />
        </button>
        {shot && <span className="footnote">{shot}</span>}
        {s && s.lastDay && s.lastDay !== date && (
          <button type="button" className="button" onClick={() => setDate(s.lastDay)}>
            Utolsó rögzített nap: {s.lastDay}
          </button>
        )}
      </div>
      {error && <div className="error">{error}</div>}
      {!s && !error && <p className="footnote">Betöltés…</p>}
      {s && (
        <>
          <p className="footnote">
            {date}: <b>{fmt(s.day)} db</b> · a hónapban {from} – {date}: <b>{fmt(s.month)} db</b>
          </p>
          <div className="table-wrap">
            <table className="fin-table">
              <thead>
                <tr>
                  <th>Alkalmazott</th>
                  <th>Munkalap neve</th>
                  <th>Megrendelő</th>
                  <th className="num">Beírt darabszám</th>
                </tr>
              </thead>
              <tbody>
                {s.rows.map(r => (
                  <tr key={r.employee + r.product + r.customer}>
                    <td>
                      <span className="fin-who">
                        <EmployeeAvatar name={r.employee} photos={photos} />
                        {r.employee}
                      </span>
                    </td>
                    <td>{r.product}</td>
                    <td className={r.customer ? '' : 'muted'}>{r.customer || '—'}</td>
                    <td className="num">{fmt(r.qty)}</td>
                  </tr>
                ))}
                {!s.rows.length && (
                  <tr>
                    <td colSpan={4}>Erre a napra nincs rögzített készremunkálás.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            A megrendelő a NormaX „Megrendelő” oszlopából jön. A korábban importált napoknál „—” látszik, amíg a nap
            importját újra be nem töltöd.
          </p>
        </>
      )}
    </section>
  );
}
