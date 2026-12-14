'use client';
// Áttekintés → Aktív felhasználók: a központi gép belépési munkamenetei (ki, melyik részt használja, mikor lépett be,
// utolsó aktivitás), és a munkamenet megszüntetése (kilökés – a következő kérésnél újra be kell lépnie).
import { Fragment, useCallback, useEffect, useState } from 'react';

type Session = {
  id: string;
  name: string;
  as?: string;
  created: string;
  seen?: string;
  ip?: string;
  ua?: string;
  place?: string;
  placeAt?: string;
  /** mai napló: programrész-váltás (place) vagy mentés (act) */
  trail?: { at: string; place?: string; act?: string }[];
  trailDay?: string;
};
const ACTIVE_MIN = 15;
const time = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
const ago = (iso?: string) => {
  if (!iso) return 'nincs adat';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? 'most' : m < 60 ? m + ' perce' : m < 1440 ? Math.floor(m / 60) + ' órája' : Math.floor(m / 1440) + ' napja';
};
/** Eszköz a böngésző azonosítójából (PDA/telefon vagy számítógép). */
export const deviceOf = (ua = '') =>
  /Android|iPhone|iPad|Mobile/i.test(ua) ? 'PDA / telefon' : /Electron/i.test(ua) ? 'Asztali program' : ua ? 'Böngésző (gép)' : '—';
export const isActive = (s: Pick<Session, 'seen'>, now = Date.now()) =>
  !!s.seen && now - new Date(s.seen).getTime() <= ACTIVE_MIN * 60_000;

export default function ActiveUsers() {
  const [list, setList] = useState<Session[] | null>(null),
    [me, setMe] = useState<string | null>(null),
    [all, setAll] = useState(false),
    [kick, setKick] = useState<Session | null>(null),
    [openLog, setOpenLog] = useState<string | null>(null),
    [who, setWho] = useState(''),
    [error, setError] = useState(''),
    [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch('/_hd/munkamenetek', { cache: 'no-store' });
      if (r.status === 404) throw Error('A munkamenetek csak a központi gépen (szerver / asztali program) érhetők el.');
      const j = (await r.json()) as { sessions?: Session[]; me?: string | null; error?: string };
      if (!r.ok || !j.sessions) throw Error(j.error ?? 'Nem tölthető be.');
      setList(j.sessions);
      setMe(j.me ?? null);
      setError('');
    } catch (e) {
      setError((e as Error).message.startsWith('Unexpected') ? 'A munkamenetek csak a központi gépen érhetők el.' : (e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);
  /** Távoli frissítés: a felület a következő jelzéskor (legfeljebb fél perc) újratölti magát. */
  async function doReload(s: Session) {
    try {
      const r = await fetch('/_hd/munkamenetek', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reload: s.id }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw Error(j.error ?? 'A frissítés kérése nem sikerült.');
      setError('');
      setMsg(`${s.as ?? s.name}: frissítés elküldve – fél percen belül újratölt (${s.place ?? 'ismeretlen rész'}).`);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function doKick(s: Session) {
    try {
      const r = await fetch('/_hd/munkamenetek', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kick: s.id }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw Error(j.error ?? 'A kiléptetés nem sikerült.');
      setMsg(`${s.as ?? s.name} kiléptetve. A következő kattintásnál újra be kell lépnie.`);
      setKick(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
      setKick(null);
    }
  }
  const sorted = (list ?? [])
    .slice()
    .sort((a, b) => (b.seen ?? b.created).localeCompare(a.seen ?? a.created));
  const active = sorted.filter(s => isActive(s));
  const shownAll = all ? sorted : active;
  const names = [...new Set(shownAll.map(s => s.as ?? s.name))].sort((a, b) => a.localeCompare(b, 'hu'));
  const shown = who ? shownAll.filter(s => (s.as ?? s.name) === who) : shownAll;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Aktív felhasználók</h2>
          <p>
            Belépett munkamenetek a központi gépen. Aktív: az utolsó {ACTIVE_MIN} percben használta a programot. A
            „Kiléptetés” megszünteti a munkamenetet; újra belépni csak a hozzáférési jelszóval lehet.
          </p>
        </div>
        <div className="filters au-filters">
          <label className="field">
            <span>Felhasználó</span>
            <select value={who} onChange={e => setWho(e.target.value)}>
              <option value="">Mindenki ({shownAll.length})</option>
              {who && !names.includes(who) && <option value={who}>{who}</option>}
              {names.map(n => (
                <option key={n} value={n}>
                  {n} ({shownAll.filter(s => (s.as ?? s.name) === n).length})
                </option>
              ))}
            </select>
          </label>
          <label className="check-field">
            <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Régebbi munkamenetek is ({sorted.length})
          </label>
        </div>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          {msg}
        </div>
      )}
      {list && (
        <div className="stats ops-stats">
          {(
            [
              ['Most aktív', active.length, 'munkamenet'],
              ['Ebből PDA / telefon', active.filter(s => deviceOf(s.ua) === 'PDA / telefon').length, 'db'],
              ['Összes munkamenet', sorted.length, 'db'],
            ] as const
          ).map(([k, v, u]) => (
            <div key={k} className="stat">
              <span className="stat-top">
                <span>{k}</span>
              </span>
              <span className="stat-value">
                {v}
                <small>{u}</small>
              </span>
            </div>
          ))}
        </div>
      )}
      {list && !shown.length && <p className="footnote ld-wrap">Most senki sincs aktívan a programban.</p>}
      {!!shown.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Felhasználó</th>
                <th>Programrész</th>
                <th>Eszköz</th>
                <th>Belépett</th>
                <th>Utolsó aktivitás</th>
                <th>Cím</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map(s => {
                const log = s.trailDay === new Date().toLocaleDateString('sv-SE') ? (s.trail ?? []) : [];
                return (
                <Fragment key={s.id}>
                <tr className={isActive(s) ? '' : 'au-idle'}>
                  <td>
                    <span className={'au-dot' + (isActive(s) ? ' on' : '')} aria-hidden="true" />
                    <b>{s.as ?? s.name}</b>
                    {s.as && <small className="au-sub"> (belépve: {s.name})</small>}
                    {s.id === me && <small className="au-sub"> · te</small>}
                  </td>
                  <td>{s.place ?? '—'}</td>
                  <td>{deviceOf(s.ua)}</td>
                  <td>{time(s.created)}</td>
                  <td title={time(s.seen)}>{ago(s.seen)}</td>
                  <td>{s.ip ?? '—'}</td>
                  <td className="au-actions">
                    <button
                      type="button"
                      className="button"
                      aria-expanded={openLog === s.id}
                      disabled={!log.length}
                      onClick={() => setOpenLog(o => (o === s.id ? null : s.id))}
                    >
                      Mai napló ({log.length}) {openLog === s.id ? '▾' : '▸'}
                    </button>
                    {s.id !== me && (
                      <button
                        type="button"
                        className="button"
                        title="Az ott megnyitott oldal újratöltése (pl. a TV-n változás után)"
                        onClick={() => void doReload(s)}
                      >
                        Frissítés
                      </button>
                    )}
                    {s.id !== me && (
                      <button type="button" className="button danger" onClick={() => setKick(s)}>
                        Kiléptetés
                      </button>
                    )}
                  </td>
                </tr>
                {openLog === s.id && (
                  <tr className="au-log-row">
                    <td colSpan={7}>
                      <ol className="au-log">
                        {log
                          .slice()
                          .reverse()
                          .map((e, i) => (
                            <li key={i} className={e.act ? 'act' : ''}>
                              <time>{new Date(e.at).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}</time>
                              {e.act ? <b>{e.act}</b> : 'Megnyitotta:'} {e.act ? (e.place ? '· ' + e.place : '') : e.place}
                            </li>
                          ))}
                      </ol>
                    </td>
                  </tr>
                )}
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="footnote ld-wrap">
        A „Frissítés” az ott megnyitott oldalt tölti újra (pl. a TV-n változás után), legfeljebb fél percen belül; a
        régebbi programverzióval nyitott ablakot egyszer kézzel kell frissíteni, utána ez is működik. A programrészt a felület
        félpercenként jelzi; a régebbi programverzióval nyitott ablakoknál ez üres. Az asztali programban
        a gépen helyben futó ablak nem szerepel a listában (annak nincs belépése). A mai napló a megnyitott programrészeket és a
        mentéseket mutatja időrendben (éjfélkor újraindul); a részletes adatváltozások a Törzsadatok → Módosítási naplóban vannak.
      </p>
      {kick && (
        <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && setKick(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="kick-title">
            <h2 id="kick-title">Kiléptetés</h2>
            <p>
              <b>{kick.as ?? kick.name}</b> munkamenete megszűnik ({deviceOf(kick.ua)}, {kick.place ?? 'ismeretlen rész'}). A
              nem mentett módosításai elveszhetnek; újra belépni a jelszóval tud.
            </p>
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setKick(null)}>
                Mégse
              </button>
              <button type="button" className="button danger" onClick={() => void doKick(kick)}>
                Kiléptetés
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
