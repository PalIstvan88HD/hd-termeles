'use client';
import { useState, useEffect, useRef } from 'react';
import { Check, RefreshCw, Trash2, Printer, Mail, X } from 'lucide-react';
import { budapestToday, hu, type State } from '../lib/model';
import {
  preparationTasks,
  clearPreparationList,
  restorePreparationList,
  reportPreparation,
  hidePreparation,
  preparationFinished,
  preparationStats,
} from '../lib/preparation';
const todayStr = budapestToday;
export default function PreparationPanel({
  data,
  week,
  busy,
  save,
  onOpenPlan,
}: {
  data: State;
  week: string;
  busy: boolean;
  save: (state: State, message: string, revision?: number) => Promise<boolean>;
  onOpenPlan: () => void;
}) {
  const [clearing, setClearing] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [view, setView] = useState<'open' | 'done' | 'stats'>('open');
  const dialog = useRef<HTMLElement>(null);
  const all = preparationTasks(data, week),
    finished = all.filter(preparationFinished),
    tasks = view === 'done' ? finished : all.filter(p => !preparationFinished(p)),
    blocked = busy || refreshing;
  useEffect(() => {
    setClearing(false);
    setError('');
    setMessage('');
  }, [week]);
  useEffect(() => {
    if (!clearing) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setClearing(false);
      if (e.key === 'Tab') {
        const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        if (!buttons?.length) {
          e.preventDefault();
          return;
        }
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [clearing, busy]);
  async function refresh() {
    setRefreshing(true);
    setError('');
    setMessage('');
    try {
      const r = await fetch('/api/state', { cache: 'no-store' }),
        j = (await r.json()) as { state: State; revision: number; error?: string };
      if (!r.ok) throw Error(j.error || 'Az öntésterv nem tölthető be.');
      const next = restorePreparationList(j.state, week);
      if (await save(next, `${week} forma-előkészítési lista frissítve az aktuális öntéstervből`, j.revision))
        setMessage(
          `Az előkészítési lista frissítve · ${preparationTasks(next, week).length} feladat. A már lejelentett állapotokat megtartottuk.`,
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }
  async function clear() {
    setError('');
    setMessage('');
    if (
      await save(
        clearPreparationList(data, week),
        `${week} forma-előkészítési lista kiürítve, az öntésterv megtartásával`,
      )
    ) {
      setClearing(false);
      setMessage(
        'Az előkészítési lista kiürítve. Az Öntésterv frissítése gombbal betöltheted az aktuális terv feladatait.',
      );
    }
  }
  return (
    <>
      <div className="section-tools preparation-tools">
        <span>
          {all.length} tervezett csere · {all.filter(p => p.prep === 'Előkészítve').length} előkészítve · {finished.length} kész
        </span>
        <div>
          <button className="button primary" disabled={blocked} onClick={refresh}>
            <RefreshCw size={16} />
            {refreshing ? 'Öntésterv betöltése…' : 'Öntésterv frissítése'}
          </button>
          <button className="button danger" disabled={blocked || !all.length} onClick={() => setClearing(true)}>
            <Trash2 size={16} />
            Előkészítési lista törlése
          </button>
          <a className="button" href={`/api/reports/preparation?week=${week}`} target="_blank" rel="noreferrer">
            <Printer size={16} />
            A4 PDF / Nyomtatás
          </a>
          <a
            className="button"
            href={`/api/reports/preparation?week=${week}&format=eml`}
            title="Outlook-piszkozat a mentett címzettekkel és a PDF-fel; megnyitás után Küldés"
          >
            <Mail size={16} />
            E-mail (Outlook)
          </a>
        </div>
      </div>
      <p className="footnote">
        A kiválasztott hét öntéstervéből származó szerszámcserék. Az „Előkészítve” gomb az öntéstervezőben is zöldre
        váltja a csempét.
      </p>
      {message && (
        <div className="import-success" role="status">
          <Check size={20} />
          <div>{message}</div>
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {data.weeks[week]?.status !== 'Kiadott' && (
        <div className="notice">Ez a hét még piszkozat. Az alábbi feladatok előzetesek.</div>
      )}
      <div className="segmented prep-tabs" role="tablist">
        {(
          [
            ['open', `Előkészítendő / cserére vár (${all.length - finished.length})`],
            ['done', `Kész – előkészítve és cserélve (${finished.length})`],
            ['stats', 'Statisztika'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'selected' : ''} onClick={() => setView(k)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'stats' && <PrepStats data={data} />}
      {view !== 'stats' && (
      <section className="panel">
        <div className="table-wrap">
          <table className="preparation-table">
            <thead>
              <tr>
                <th>Felhasználás napja</th>
                <th>Gép / kar / oldal</th>
                <th>Termék és szerszám</th>
                <th>Megjegyzés</th>
                <th>Előkészítés lejelentése</th>
                <th>Szerszámcsere kész</th>
                <th aria-label="Törlés" />
              </tr>
            </thead>
            <tbody>
              {tasks.map(p => (
                <tr key={p.id} className={p.prep === 'Előkészítve' ? 'preparation-ready' : ''}>
                  <td>{hu(p.date)}</td>
                  <td>
                    <strong>{p.arm}</strong>
                    <small className="block">{p.side}</small>
                  </td>
                  <td>
                    <strong>{p.product}</strong>
                    <small className="block">{p.mold || 'Szerszámazonosító nincs megadva'}</small>
                  </td>
                  <td>{p.note || '—'}</td>
                  <td>
                    <div className="preparation-actions">
                      {p.prep === 'Előkészítve' ? (
                        <>
                          <span className="preparation-ready-label">
                            <Check size={17} />
                            Előkészítve
                          </span>
                          <button
                            className="button"
                            disabled={blocked}
                            onClick={() =>
                              save(
                                reportPreparation(data, p.id, 'Előkészítendő'),
                                `${p.arm} · ${p.date} előkészítés visszanyitva`,
                              )
                            }
                          >
                            Visszanyitás
                          </button>
                        </>
                      ) : (
                        <>
                          <span>{p.prep}</span>
                          {p.prepRejected && (
                            <span className="preparation-rejected" title="A karbantartó elutasította">
                              Karbantartás elutasította: {p.prepRejected}
                            </span>
                          )}
                          <button
                            className="button preparation-done"
                            disabled={blocked}
                            onClick={() =>
                              save(
                                reportPreparation(data, p.id, 'Előkészítve'),
                                `${p.arm} · ${p.date} előkészítés: Előkészítve`,
                              )
                            }
                          >
                            <Check size={17} />
                            Előkészítve
                          </button>
                          {p.prep === 'Előkészítendő' && (
                            <button
                              className="button"
                              disabled={blocked}
                              onClick={() =>
                                save(
                                  reportPreparation(data, p.id, 'Folyamatban'),
                                  `${p.arm} · ${p.date} előkészítés: Folyamatban`,
                                )
                              }
                            >
                              Előkészítés indítása
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                  <td>
                    <label className="check-field">
                      <input
                        type="checkbox"
                        disabled={blocked}
                        checked={p.done}
                        aria-label={`${p.product} szerszámcsere elvégezve`}
                        onChange={e =>
                          save(
                            {
                              ...data,
                              plans: data.plans.map(x => (x.id === p.id ? { ...x, done: e.target.checked } : x)),
                            },
                            `${p.arm} · szerszámcsere ${e.target.checked ? 'visszaigazolva' : 'visszanyitva'}`,
                          )
                        }
                      />
                      Csere elvégezve
                    </label>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="text-button danger"
                      disabled={blocked}
                      title="Levétel a listáról (az öntésterv nem változik; az „Öntésterv frissítése” visszahozza)"
                      aria-label={`${p.product} levétele az előkészítési listáról`}
                      onClick={() =>
                        window.confirm(
                          `${p.date} · ${p.arm} · ${p.product}\nLevétel a forma-előkészítési listáról? Az öntésterv nem változik, és a karbantartói feladata is lezárul. Az „Öntésterv frissítése” visszahozza.`,
                        ) &&
                        void save(hidePreparation(data, p.id), `${p.date} ${p.arm} ${p.product} levéve a forma-előkészítési listáról`)
                      }
                    >
                      Törlés
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!tasks.length && view === 'done' && (
          <div className="empty">
            <p>Ezen a héten még nincs olyan szerszám, amely előkészítve és cserélve is van.</p>
          </div>
        )}
        {!tasks.length && view === 'open' && (
          <div className="empty">
            <p>
              {all.length
                ? 'Minden csere kész ezen a héten – a „Kész” fülön láthatók.'
                : 'Nincs előkészítési feladat ezen a héten. A fenti „Öntésterv frissítése” betölti a terv szerszámcseréit.'}
            </p>
            {!all.length && (
              <button className="button" onClick={onOpenPlan}>
                Öntésterv megnyitása
              </button>
            )}
          </div>
        )}
      </section>
      )}
      {clearing && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget && !busy) setClearing(false);
          }}
        >
          <section
            className="modal"
            ref={dialog}
            tabIndex={-1}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="clear-preparation-title"
            aria-describedby="clear-preparation-description"
          >
            <button
              className="icon-button close"
              aria-label="Bezárás"
              disabled={busy}
              onClick={() => setClearing(false)}
            >
              <X size={20} />
            </button>
            <h2 id="clear-preparation-title">Előkészítési lista törlése?</h2>
            <p id="clear-preparation-description">
              A(z) {hu(week)} kezdetű hét {all.length} feladata eltűnik ebből a táblából. Az öntésterv tételei és a
              korábban lejelentett állapotok megmaradnak. Az „Öntésterv frissítése” gomb újra betölti az aktuális
              öntésterv szerszámcseréit.
            </p>
            <div className="photo-actions">
              <button className="button" disabled={busy} onClick={() => setClearing(false)}>
                Mégse
              </button>
              <button className="button danger" disabled={busy} onClick={clear}>
                {busy ? 'Törlés…' : 'Előkészítési lista törlése'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

/** Szerszámcsere-statisztika (Karbantartás): választható hónapra vagy egész évre. */
function PrepStats({ data }: { data: State }) {
  const [month, setMonth] = useState(() => todayStr().slice(0, 7)),
    [wholeYear, setWholeYear] = useState(false);
  const from = wholeYear ? month.slice(0, 4) + '-01-01' : month + '-01',
    to = wholeYear ? month.slice(0, 4) + '-12-31' : month + '-31';
  const s = preparationStats(data.plans, from, to, todayStr());
  return (
    <section className="panel">
      <div className="filters">
        <label className="field">
          <span>Hónap</span>
          <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        </label>
        <label className="check-field">
          <input type="checkbox" checked={wholeYear} onChange={e => setWholeYear(e.target.checked)} /> Egész év ({month.slice(0, 4)})
        </label>
      </div>
      <div className="stats ops-stats">
        {(
          [
            ['Tervezett szerszámcsere', s.total, 'db'],
            ['Kész (előkészítve és cserélve)', s.finished, s.rate === null ? '' : s.rate.toLocaleString('hu-HU') + '%'],
            ['Előkészítve', s.prepared, 'db'],
            ['Nyitott', s.open, 'db'],
            ['Lejárt, nem kész', s.overdue, 'db'],
            ['Cserélve előkészítés nélkül', s.changedOnly, 'db'],
          ] as const
        ).map(([k, v, u]) => (
          <div key={k} className={'stat' + (k === 'Lejárt, nem kész' && v ? ' rc-alert' : '')}>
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
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gép</th>
              <th className="num">Tervezett csere</th>
              <th className="num">Kész</th>
              <th className="num">Arány</th>
            </tr>
          </thead>
          <tbody>
            {s.byMachine.map(m => (
              <tr key={m.machine}>
                <td>{m.machine}</td>
                <td className="num">{m.total}</td>
                <td className="num">{m.finished}</td>
                <td className="num">{m.total ? Math.round((m.finished / m.total) * 100) + '%' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!!s.topMolds.length && (
        <>
          <h3>Leggyakrabban cserélt szerszámok</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Szerszám / termék</th>
                  <th className="num">Csere</th>
                </tr>
              </thead>
              <tbody>
                {s.topMolds.map(([k, n]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td className="num">{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
