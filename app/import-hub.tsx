'use client';
// Adatimport: importtípusonként egy csempe (utolsó import, figyelt mappa), a kiválasztotthoz
// fájlbehúzás / -választás és az automatikus import mappájának beállítása.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Factory,
  FolderInput,
  FolderOpen,
  FolderSync,
  Layers,
  Package,
  PackageOpen,
  ShoppingCart,
  Upload,
  XCircle,
} from 'lucide-react';
import { importKinds, importLabel, isExcel, lastImport, type ImportKind } from '../lib/import-actions';
import { desktop, type AutoImportStatus } from '../lib/desktop';
import type { State } from '../lib/model';
import InfoDot from './info-dot';
import ImportedData from './imported-data';

const icons: Record<ImportKind, typeof Factory> = {
  production: Factory,
  castingList: ClipboardList,
  material: Package,
  orders: ShoppingCart,
  components: Layers,
  stock: PackageOpen,
  catalog: BookOpen,
};
const ago = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso),
    days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days <= 0
    ? 'ma ' + d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })
    : days === 1
      ? 'tegnap'
      : `${days} napja`;
};

export default function ImportHub({
  data,
  busy,
  runImport,
  details,
  manual = {},
  initial = null,
}: {
  data: State;
  busy: boolean;
  /** Megnyitáskor kiválasztott importtípus (pl. az Áttekintés csempéjéről érkezve). */
  initial?: ImportKind | null;
  runImport: (kind: ImportKind, file: File) => Promise<string>;
  /** Importtípusonkénti további tartalom a panel alján (pl. betöltött fájlok, részletes import). */
  details: Partial<Record<ImportKind, ReactNode>>;
  /** Saját beállításokkal dolgozó import: a fájlbehúzó mező helyén jelenik meg. */
  manual?: Partial<Record<ImportKind, ReactNode>>;
}) {
  // alapból minden csempe össze van csukva; kattintásra nyílik a részletes panel
  const [selected, setSelected] = useState<ImportKind | null>(initial),
    // mappa-beolvasás visszajelzése: a beolvasás kezdete és a futó típusok
    [batch, setBatch] = useState<{ since: string; label: string } | null>(null),
    [done, setDone] = useState<{ ok: number; failed: number; label: string } | null>(null),
    [status, setStatus] = useState<AutoImportStatus>({ available: false }),
    [working, setWorking] = useState(false),
    [result, setResult] = useState<{ ok: boolean; text: string } | null>(null),
    [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const api = desktop()?.autoImport;
  useEffect(() => {
    if (!api) return;
    const load = () =>
      api
        .status()
        .then(setStatus)
        .catch(() => {});
    load();
    // beolvasás közben sűrűbben frissül, hogy látsszon a haladás
    const t = setInterval(load, status.queued ? 2_000 : 10_000);
    return () => clearInterval(t);
  }, [api, !!status.queued]);

  // a sor kiürülésekor összesítjük a beolvasás eredményét
  useEffect(() => {
    if (!batch || status.queued) return;
    const events = (status.history ?? []).filter(h => h.at >= batch.since);
    setDone({ ok: events.filter(h => h.ok).length, failed: events.filter(h => !h.ok).length, label: batch.label });
    setBatch(null);
  }, [batch, status.queued, status.history]);
  async function readFolders(kinds: ImportKind[], label: string) {
    if (!api?.importAll || !kinds.length) return;
    setDone(null);
    setBatch({ since: new Date(Date.now() - 1000).toISOString(), label });
    for (const k of kinds) {
      const r = await api.importAll(k);
      if (r) setStatus(r);
    }
  }
  const watchedKinds = importKinds.filter(k => status.folders?.[k.key]?.exists).map(k => k.key);
  async function handle(file: File) {
    if (!selected) return;
    setResult(null);
    if (!isExcel(file.name)) return setResult({ ok: false, text: 'XLS vagy XLSX fájlt válassz.' });
    setWorking(true);
    try {
      setResult({ ok: true, text: await runImport(selected, file) });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setWorking(false);
    }
  }
  const folder = selected ? status.folders?.[selected] : null;
  const kind = importKinds.find(k => k.key === selected);
  // az adott importtípus eseményei (legújabb elöl): összesítő, a sikertelenek okkal, majd a legutóbbi sikeresek
  const events = (status.history ?? []).filter(h => h.kind === selected),
    kindStats = (k: ImportKind) => {
      const e = (status.history ?? []).filter(h => h.kind === k);
      return { ok: e.filter(h => h.ok).length, failed: e.filter(h => !h.ok).length };
    },
    failed = events.filter(h => !h.ok),
    succeeded = events.filter(h => h.ok);
  const [showAll, setShowAll] = useState(false);

  return (
    <div className="ih">
      {api?.importAll && (
        <div className="ih-toolbar">
          <button
            type="button"
            className="button primary"
            disabled={busy || !!status.queued || !watchedKinds.length}
            title={
              watchedKinds.length ? 'Minden figyelt mappa tartalmának újraolvasása' : 'Nincs beállított figyelt mappa'
            }
            onClick={() => {
              if (
                confirm(
                  `Mind a ${watchedKinds.length} figyelt mappa tartalmát újraolvasom. A már betöltött fájlok nem duplázódnak. Indulhat?`,
                )
              )
                void readFolders(watchedKinds, 'Összes import frissítése');
            }}
          >
            <FolderSync size={15} />
            {status.queued ? `Beolvasás folyamatban · ${status.queued} fájl van hátra` : 'Összes import frissítése'}
          </button>
          <span className="ih-muted">{watchedKinds.length} figyelt mappa</span>
        </div>
      )}
      {done && (
        <div className={'ih-result ' + (done.failed ? 'bad' : 'ok')} role="status">
          {done.failed ? <XCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>
            <b>{done.label}: kész.</b> {done.ok} fájl sikeresen beolvasva
            {done.failed ? `, ${done.failed} nem sikerült (a csempén megnyitva látod az okát)` : ''}.
          </span>
          <button type="button" className="text-button" onClick={() => setDone(null)}>
            Bezárás
          </button>
        </div>
      )}
      <div className="ih-tiles">
        {importKinds.map(k => {
          const Icon = icons[k.key],
            last = lastImport(data, k.key),
            watched = status.folders?.[k.key],
            st = kindStats(k.key);
          return (
            <button
              key={k.key}
              type="button"
              className={'ih-tile' + (selected === k.key ? ' on' : '')}
              aria-expanded={selected === k.key}
              onClick={() => {
                setSelected(selected === k.key ? null : k.key);
                setResult(null);
              }}
            >
              <span className="ih-icon">
                <Icon size={22} />
              </span>
              <strong>{k.label}</strong>
              <small className="ih-tile-file" title={last?.name}>
                {last ? last.name : 'Még nincs import'}
              </small>
              <small>{last ? ago(last.at) : ''}</small>
              {(st.ok > 0 || st.failed > 0) && (
                <span className="ih-tile-stats">
                  <span className="ok">
                    <CheckCircle2 size={12} /> {st.ok}
                  </span>
                  {st.failed > 0 && (
                    <span className="bad">
                      <XCircle size={12} /> {st.failed}
                    </span>
                  )}
                </span>
              )}
              {watched && (
                <span className={'ih-watch' + (watched.exists ? '' : ' bad')} title={watched.path}>
                  <FolderSync size={12} /> {watched.exists ? 'Figyelt mappa' : 'Mappa nem érhető el'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selected === null ? (
        <p className="ih-hint">
          Kattints egy csempére a részletekhez (fájl betöltése, figyelt mappa, betöltött adatok).
        </p>
      ) : (
        <div className="ih-panel">
          <div className="ih-panel-head">
            <h2>
              {kind?.label} importálása <InfoDot text={kind?.hint ?? ''} />
            </h2>
            {lastImport(data, selected) && (
              <span className="ih-last">
                Utolsó: <b>{lastImport(data, selected)!.name}</b> · {ago(lastImport(data, selected)!.at)}
              </span>
            )}
          </div>
          <div className="ih-grid">
            {manual[selected] ? (
              <div className="ih-manual">{manual[selected]}</div>
            ) : (
              <div
                className={'ih-drop' + (over ? ' over' : '') + (working ? ' working' : '')}
                onDragOver={e => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={e => {
                  e.preventDefault();
                  setOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) void handle(f);
                }}
              >
                <Upload size={30} />
                <strong>{working ? 'Feldolgozás és mentés…' : 'Húzd ide az Excel-fájlt'}</strong>
                <span>vagy</span>
                <button className="button primary" disabled={busy || working} onClick={() => input.current?.click()}>
                  Fájl kiválasztása
                </button>
                <input
                  ref={input}
                  type="file"
                  hidden
                  accept=".xls,.xlsx"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handle(f);
                  }}
                />
              </div>
            )}
            <div className="ih-auto">
              <h3>
                <FolderSync size={17} /> Automatikus import mappából
              </h3>
              {!api ? (
                <p className="ih-muted">
                  Az asztali programban állítható be: a megadott mappába kerülő új Excel-fájlokat magától betölti.
                </p>
              ) : folder ? (
                <>
                  <p className="ih-path" title={folder.path}>
                    {folder.path}
                  </p>
                  <p className={'ih-state' + (folder.exists ? ' ok' : ' bad')}>
                    {folder.exists
                      ? `Figyelve · ${folder.files ?? 0} Excel-fájl a mappában · az újak 15–30 mp-en belül betöltődnek`
                      : 'A mappa nem érhető el'}
                  </p>
                  {api.importAll && (
                    <button
                      className="button primary ih-read-all"
                      disabled={busy || !folder.exists || !folder.files || !!status.queued}
                      onClick={async () => {
                        if (
                          !confirm(
                            `A mappában ${folder.files} Excel-fájl van. Mindet betöltöm, a legrégebbitől a legújabbig? A már betöltött fájlok is újra feldolgozódnak.`,
                          )
                        )
                          return;
                        const r = await api.importAll!(selected);
                        if (r) {
                          setStatus(r);
                          setResult({
                            ok: true,
                            text: `${r.started ?? 0} fájl beolvasása elindult. Az eredmény lent, a listában látszik.`,
                          });
                        }
                      }}
                    >
                      <FolderInput size={15} />
                      {status.queued
                        ? `Beolvasás folyamatban · ${status.queued} fájl van hátra`
                        : 'Mappa tartalmának beolvasása'}
                    </button>
                  )}
                  <div className="ih-actions">
                    <button className="button" onClick={() => api.open(selected)}>
                      <FolderOpen size={15} /> Megnyitás
                    </button>
                    <button className="button" onClick={async () => setStatus((await api.choose(selected)) ?? status)}>
                      Másik mappa
                    </button>
                    <button
                      className="button danger"
                      onClick={async () => setStatus((await api.clear(selected)) ?? status)}
                    >
                      Kikapcsolás
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="ih-muted">
                    Válassz mappát: az ide kerülő új {importLabel(selected).toLowerCase()}-fájlok automatikusan
                    betöltődnek. A már ott lévő fájlokat nem tölti be újra.
                  </p>
                  <button
                    className="button primary"
                    onClick={async () => setStatus((await api.choose(selected)) ?? status)}
                  >
                    <FolderOpen size={15} /> Mappa kiválasztása
                  </button>
                </>
              )}
              {events.length > 0 && (
                <>
                  <p className="ih-summary">
                    <span className="ok">
                      <CheckCircle2 size={14} /> {succeeded.length} betöltve
                    </span>
                    {failed.length > 0 && (
                      <span className="bad">
                        <XCircle size={14} /> {failed.length} nem sikerült
                      </span>
                    )}
                  </p>
                  <ul className="ih-history">
                    {[...failed.slice(0, showAll ? failed.length : 6), ...succeeded.slice(0, showAll ? 20 : 3)].map(
                      (h, i) => (
                        <li key={h.at + h.name + i} className={h.ok ? 'ok' : 'bad'} title={h.message}>
                          {h.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                          <span>{h.name}</span>
                          <small>{ago(h.at)}</small>
                          {!h.ok && <em className="ih-reason">{h.message}</em>}
                        </li>
                      ),
                    )}
                  </ul>
                  {(failed.length > 6 || succeeded.length > 3) && (
                    <button type="button" className="text-button" onClick={() => setShowAll(v => !v)}>
                      {showAll
                        ? 'Kevesebb'
                        : `Összes megjelenítése (${failed.length} hibás, ${succeeded.length} sikeres)`}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {result && (
            <div className={result.ok ? 'ih-result ok' : 'ih-result bad'} role="status">
              {result.ok ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              {result.text}
            </div>
          )}
          {details[selected] && <div className="ih-details">{details[selected]}</div>}
          <ImportedData key={selected} data={data} kind={selected} />
        </div>
      )}
    </div>
  );
}
