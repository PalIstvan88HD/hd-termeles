'use client';
// Minőségügy → MEO: a SharePoint-listák (JavSelAzonosito: gyártott termékek ellenőrzése, UtomunkaEsJavitas: utómunka
// és javítás) élő nézete. 30 mp-enként frissül; a szerver a SharePointtól csak a változásokat kéri le.
import { useCallback, useEffect, useState } from 'react';
import type { State } from '../lib/model';
import type { FieldItem, QualityCheck } from '../lib/field';
import { normText } from '../lib/field';
import type { AfterworkRow } from '../lib/sp-meo-map';
import { MeoSummaryView } from './meo-report';
import { num as nf } from '../lib/format';

type Status = {
  connected: boolean;
  connectedBy: string;
  synced: string;
  error: string;
  counts: Record<string, number>;
};
const resultLabel: Record<QualityCheck['result'], string> = { ok: 'Megfelelt', repair: 'Javításra', scrap: 'Selejt' };
const when = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString('hu-HU', {
        timeZone: 'Europe/Budapest',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const budapestDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(d);
async function post<T>(action: string): Promise<T> {
  const r = await fetch('/api/meo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok) throw Error(j.error || 'A művelet nem sikerült.');
  return j;
}

export default function MeoDesk({ data }: { data: State }) {
  const today = budapestDay(new Date());
  const [from, setFrom] = useState(today.slice(0, 8) + '01'),
    [to, setTo] = useState(today),
    [items, setItems] = useState<FieldItem<QualityCheck>[] | null>(null),
    [afterwork, setAfterwork] = useState<AfterworkRow[]>([]),
    [status, setStatus] = useState<Status | null>(null),
    [error, setError] = useState(''),
    [q, setQ] = useState(''),
    [showOk, setShowOk] = useState(false),
    [device, setDevice] = useState<{ code: string; url: string } | null>(null);
  const days = Math.min(400, Math.max(1, Math.ceil((Date.now() - Date.parse(from + 'T00:00:00Z')) / 864e5) + 1));
  const load = useCallback(() => {
    fetch('/api/meo?days=' + days, { cache: 'no-store' })
      .then(r =>
        r.json().then(j => ({
          ok: r.ok,
          j: j as { items?: FieldItem<QualityCheck>[]; afterwork?: AfterworkRow[]; status?: Status; error?: string },
        })),
      )
      .then(({ ok, j }) => {
        if (!ok) throw Error(j.error);
        setItems(j.items ?? []);
        setAfterwork(j.afterwork ?? []);
        setStatus(j.status ?? null);
        setError('');
      })
      .catch(e => setError((e as Error).message || 'A MEO-adatok nem tölthetők be.'));
  }, [days]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);
  // összekötés: a kód megjelenése után 5 mp-enként kérdezzük, belépett-e a felhasználó
  useEffect(() => {
    if (!device) return;
    const t = setInterval(() => {
      post<{ state: string }>('connect-poll')
        .then(r => {
          if (r.state === 'pending') return;
          setDevice(null);
          if (r.state === 'expired') setError('A kód lejárt, kérj újat.');
          setTimeout(load, 3000);
        })
        .catch(e => {
          setDevice(null);
          setError((e as Error).message);
        });
    }, 5000);
    return () => clearInterval(t);
  }, [device, load]);

  const inRange = (iso: string) => {
    const d = budapestDay(new Date(iso));
    return d >= from && d <= to;
  };
  const search = normText(q);
  const hit = (...s: (string | undefined)[]) => !search || s.some(x => x && normText(x).includes(search));
  const checks = (items ?? []).filter(
      i =>
        inRange(i.createdAt) &&
        (showOk || i.data.result !== 'ok') &&
        hit(i.data.product, i.data.sku, i.data.serial, i.data.defect, i.by),
    ),
    works = afterwork.filter(a => inRange(a.at) && hit(a.product, a.sku, a.serial, a.order, a.by));

  return (
    <div className="meo-desk">
      <div className="panel meo-sp">
        {status?.connected ? (
          <p>
            <b>SharePoint összekötve</b>
            {status.connectedBy ? ' (' + status.connectedBy + ')' : ''} · utolsó frissítés:{' '}
            {status.synced ? when(status.synced) : 'első letöltés folyamatban…'} · {nf(status.counts.jsa ?? 0)}{' '}
            ellenőrzés, {nf(status.counts.uto ?? 0)} utómunka-sor
          </p>
        ) : (
          <p>
            <b>A SharePoint nincs összekötve.</b> Kösd össze egy olyan fiókkal, amely látja a „Minőségirányítás – Dabas”
            webhelyet.
          </p>
        )}
        {status?.error && <p className="error">{status.error}</p>}
        {device && (
          <p className="meo-code">
            Nyisd meg:{' '}
            <a href={device.url} target="_blank" rel="noreferrer">
              {device.url}
            </a>{' '}
            · kód: <b>{device.code}</b> · jelentkezz be a Microsoft-fiókkal (várakozás…)
          </p>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!device && (
            <button
              className="button"
              onClick={() =>
                post<{ code: string; url: string }>('connect-start')
                  .then(setDevice)
                  .catch(e => setError((e as Error).message))
              }
            >
              {status?.connected ? 'Újra összekötés' : 'SharePoint összekötése'}
            </button>
          )}
          {status?.connected && (
            <>
              <button
                className="button"
                onClick={() =>
                  post('sync')
                    .then(load)
                    .catch(e => setError((e as Error).message))
                }
              >
                Frissítés most
              </button>
              <button
                className="button"
                onClick={() =>
                  confirm('Leválasztod a SharePointot? A MEO-adatok nem frissülnek tovább.') &&
                  post('disconnect').then(load)
                }
              >
                Leválasztás
              </button>
            </>
          )}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="toolbar meo-filter">
        <label className="field">
          <span>Ettől</span>
          <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Eddig</span>
          <input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} />
        </label>
        <label className="field">
          <span>Keresés</span>
          <input value={q} placeholder="Termék, cikkszám, azonosító, hiba…" onChange={e => setQ(e.target.value)} />
        </label>
      </div>
      {!items ? (
        <p className="footnote">Betöltés…</p>
      ) : (
        <>
          <MeoSummaryView data={data} items={items} afterwork={afterwork} from={from} to={to} />
          <h3>
            Gyártott termékek ellenőrzése ({nf(checks.length)})
            <label className="check-field meo-ok">
              <input type="checkbox" checked={showOk} onChange={e => setShowOk(e.target.checked)} />
              <span>Megfelelt tételek is</span>
            </label>
          </h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Idő</th>
                  <th>Sorszám</th>
                  <th>Termék</th>
                  <th>Azonosító</th>
                  <th>Eredmény</th>
                  <th className="num">Súly (kg)</th>
                  <th>Hiba típusa</th>
                  <th>Megjegyzés</th>
                  <th>Rögzítette</th>
                </tr>
              </thead>
              <tbody>
                {checks.slice(0, 300).map(i => (
                  <tr key={i.id} className={'meo-' + i.data.result}>
                    <td>{when(i.createdAt)}</td>
                    <td>{i.no}</td>
                    <td>
                      {i.data.product}
                      {i.data.sku && <small> · {i.data.sku}</small>}
                    </td>
                    <td>{i.data.serial}</td>
                    <td>{resultLabel[i.data.result]}</td>
                    <td className="num">{i.data.scrapKg ? nf(i.data.scrapKg) : ''}</td>
                    <td>{i.data.defect}</td>
                    <td>{i.data.note}</td>
                    <td>{i.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Utómunka és javítás ({nf(works.length)})</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Idő</th>
                  <th>Típus</th>
                  <th>Termék</th>
                  <th>Azonosító</th>
                  <th>Rendelés</th>
                  <th className="num">Perc</th>
                  <th>Eredmény</th>
                  <th>Megjegyzés</th>
                  <th>Rögzítette</th>
                </tr>
              </thead>
              <tbody>
                {works.slice(0, 300).map(a => (
                  <tr key={a.id}>
                    <td>{when(a.at)}</td>
                    <td>{a.type}</td>
                    <td>
                      {a.product}
                      {a.sku && <small> · {a.sku}</small>}
                    </td>
                    <td>{a.serial}</td>
                    <td>{a.order}</td>
                    <td className="num">{nf(a.minutes)}</td>
                    <td>{a.result}</td>
                    <td>{a.note}</td>
                    <td>{a.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(checks.length > 300 || works.length > 300) && (
            <p className="footnote">Az első 300 sor látszik; szűkíts az időszakon vagy keress.</p>
          )}
        </>
      )}
    </div>
  );
}
