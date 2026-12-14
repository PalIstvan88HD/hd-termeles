'use client';
// Telefonos felület (http://<szerver>:8460/m): MEO-ellenőrzés vonalkóddal, gyűjtők (raktár, utómunka, selejt),
// karbantartási hibabejelentés és a karbantartók feladatlistája. Mindenhol üzenetváltás a tételen belül.
import { useEffect, useMemo, useRef, useState } from 'react';
import { DailyTasksPda, ToolChangesPda } from '../quality-tasks-pda';
import ToolPda from '../tool-pda';
import { usePresence } from '../use-presence';
import {
  commonDefects,
  faultTypes,
  itemCode,
  maintenanceCategories,
  maintenanceOrder,
  qualityResults,
  queueLabels,
  type FieldItem,
  type FieldPhoto,
  type MaintenanceCategory,
  type MaintenanceTicket,
  type QualityCheck,
  type QualityQueue,
  type QualityResult,
  findProduct,
  normText as norm,
  searchMatch,
  serialFrom,
} from '../../lib/field';
import { decodeBarcodeFile } from '../../lib/barcode';
import { THEME_KEY } from '../../lib/theme';
import LiveScanner, { liveScanAvailable, qrFromFile } from '../live-scanner';
import WmsPda, { wmsViews, type WmsView } from '../wms-pda';
import LeadPda, { leadViews, type LeadView } from '../lead-pda';
import RecipePda from '../recipe-pda';
import SuggestInput from '../suggest-input';
import {
  ago,
  fieldApi,
  ItemDetail,
  itemActions,
  itemTitle,
  PhotoButton,
  StateBadge,
  SyncBanner,
  useFieldList,
  type Meta,
} from '../field-ui';

type Group = 'g-store' | 'g-meo' | 'g-maint' | 'g-lead';
type View =
  | 'home'
  | Group
  | 'meo'
  | QualityQueue
  | 'report'
  | 'tasks'
  | 'mine'
  | 'recipe'
  | 'daily'
  | 'toolchg'
  | 'newtool'
  | WmsView
  | LeadView;
const views: { key: View; label: string; hint: string; icon: string; tone: string }[] = [
  { key: 'meo', label: 'MEO ellenőrzés', hint: 'Vonalkód, darab, hiba, minősítés', icon: '✔', tone: 'blue' },
  {
    key: 'recipe',
    label: 'Receptúra-ellenőrzés',
    hint: 'Reggeli körbejárás: idők, forgás karonként',
    icon: '⏱',
    tone: 'green',
  },
  { key: 'report', label: 'Hibabejelentés', hint: 'Gép, forma, szerszám hibája', icon: '⚠', tone: 'orange' },
  { key: 'afterwork', label: 'Utómunka gyűjtő', hint: 'Javítandó termékek', icon: '✎', tone: 'yellow' },
  { key: 'scrap', label: 'Selejt gyűjtő', hint: 'Selejtraktárba', icon: '✖', tone: 'red' },
  { key: 'tasks', label: 'Karbantartói feladatok', hint: 'Prioritás szerint', icon: '⚙', tone: 'slate' },
  { key: 'mine', label: 'Saját bejelentéseim', hint: 'Állapot és válaszok', icon: '✉', tone: 'slate' },
  {
    key: 'newtool',
    label: 'Öntőszerszámok létrehozása',
    hint: 'Formaszám, cikkszámok, fotó, tárhely, súly',
    icon: '＋',
    tone: 'green',
  },
  { key: 'daily', label: 'Napi feladataim', hint: 'Minőségügyi feladatok prioritás szerint', icon: '☑', tone: 'red' },
  {
    key: 'toolchg',
    label: 'Szerszámcserék',
    hint: 'Öntésterv szerint · első darab ellenőrzése',
    icon: '⟳',
    tone: 'orange',
  },
  ...wmsViews,
  ...leadViews,
];
// Kezdőlap: három főmenü, alattuk a hozzájuk tartozó csempék.
const groups: { key: Group; label: string; hint: string; icon: string; tone: string; items: View[] }[] = [
  {
    key: 'g-store',
    label: 'Raktári feladatok',
    hint: 'Betárolás, áttárolás, kiadás, készlet, leltár',
    icon: '▣',
    tone: 'green',
    items: wmsViews.map(v => v.key),
  },
  {
    key: 'g-meo',
    label: 'MEO feladatok',
    hint: 'Napi feladatok, receptúra, szerszámcserék',
    icon: '✔',
    tone: 'blue',
    // a MEO-ellenőrzés és az utómunka/selejt gyűjtő a SharePoint-listákba került (JavSelAzonosito, UtomunkaEsJavitas)
    items: ['daily', 'recipe', 'toolchg'],
  },
  {
    key: 'g-maint',
    label: 'Karbantartás feladatok',
    hint: 'Hibabejelentés, feladatsor, saját bejelentések',
    icon: '⚙',
    tone: 'orange',
    items: ['report', 'tasks', 'mine', 'newtool'],
  },
  {
    key: 'g-lead',
    label: 'Műszakvezetés',
    hint: 'Átadás, jelenlét, öntésterv, szabadság (PIN-kód)',
    icon: '★',
    tone: 'slate',
    items: leadViews.map(v => v.key),
  },
];
const groupOf = (v: View) => groups.find(g => g.items.includes(v));
const Tile = ({
  v,
  onClick,
  count,
}: {
  v: { label: string; hint: string; icon: string; tone: string };
  onClick: () => void;
  /** nyitott feladatok száma: piros körben a csempe sarkán, nullánál nem látszik */
  count?: number;
}) => (
  <button className={'fx-tile fx-tone-' + v.tone} onClick={onClick}>
    {!!count && (
      <span className="fx-count" aria-label={count + ' nyitott feladat'}>
        {count > 99 ? '99+' : count}
      </span>
    )}
    <span className="fx-tile-icon" aria-hidden="true">
      {v.icon}
    </span>
    <strong>{v.label}</strong>
    <small>{v.hint}</small>
  </button>
);

export default function MobilePage() {
  const [view, setViewState] = useState<View>('home'),
    [meta, setMeta] = useState<Meta | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    fieldApi
      .meta()
      .then(setMeta)
      .catch(e => setError((e as Error).message));
    // offline gyorsítótár (csak megbízható https-en sikerül; különben csendben kimarad)
    if (window.isSecureContext && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/m-sw.js', { scope: '/m' }).catch(() => {});
    const fromHash = () => setViewState(((location.hash.slice(1) as View) || 'home') as View);
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  const setView = (v: View) => {
    location.hash = v === 'home' ? '' : v;
    setViewState(v);
    window.scrollTo({ top: 0 });
  };
  // csempeszámlálók: a kezdőlapon és a főmenükben 30 mp-enként frissülnek
  const [counts, setCounts] = useState<Record<string, number>>({}),
    [userOpen, setUserOpen] = useState(false),
    [who, setWho] = useState('');
  useEffect(() => {
    if (view !== 'home' && !view.startsWith('g-')) return;
    const load = () =>
      fetch('/api/field/badges', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(j => j && setCounts(j as Record<string, number>))
        .catch(() => {});
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [view]);
  // daily már tartalmazza a szerszámcserék első darabjait: a csoportszámlálóban egyszer
  const groupCount = (g: (typeof groups)[number]) =>
    g.items.reduce((n, k) => n + (k === 'toolchg' && g.items.includes('daily') ? 0 : (counts[k] ?? 0)), 0);
  const current = views.find(v => v.key === view) ?? groups.find(g => g.key === view);
  const group = groups.find(g => g.key === view);
  usePresence('PDA · ' + (current?.label ?? 'Főoldal'));
  return (
    <div className="fx-app">
      <header className="fx-top">
        {view !== 'home' ? (
          <button className="fx-back" onClick={() => setView(groupOf(view)?.key ?? 'home')} aria-label="Vissza">
            ‹
          </button>
        ) : (
          <img src="/rotatech-logo.png" alt="HD-Rotatech" className="fx-logo" />
        )}
        <div className="fx-top-title">
          <strong>{current?.label ?? 'Üzemi feladatok'}</strong>
          <small>{meta?.me ?? ''}</small>
        </div>
        <ThemeHold />
        <button
          type="button"
          className="fx-back fx-user-btn"
          aria-label="Felhasználóváltás / kilépés"
          aria-expanded={userOpen}
          onClick={() => setUserOpen(o => !o)}
        >
          👤
        </button>
      </header>
      {userOpen && (
        <form className="fx-user" method="post" action="/_hd/nevvaltas">
          <label className="fx-label" htmlFor="fx-user-name">
            Ki rögzít? (a belépés megmarad, csak a rögzítő kolléga változik)
          </label>
          <SuggestInput
            id="fx-user-name"
            className="fx-input"
            name="nev"
            required
            maxLength={60}
            value={who}
            onChange={e => setWho(e.target.value)}
            options={(meta?.employees ?? []).map(e => ({ value: e.name }))}
            onPick={setWho}
            placeholder={meta?.me ?? 'Név'}
          />
          <input type="hidden" name="vissza" value="/m" />
          <div className="fx-actions">
            <button className="fx-btn fx-primary">Felhasználóváltás</button>
            <a className="fx-btn" href="/_hd/kilepes">
              Kilépés
            </a>
          </div>
        </form>
      )}
      <SyncBanner />
      {error && <p className="fx-error fx-pad">{error}</p>}
      <main className="fx-main">
        {view === 'home' && (
          <div className="fx-tiles">
            {groups.map(g => (
              <Tile key={g.key} v={g} count={groupCount(g)} onClick={() => setView(g.key)} />
            ))}
            <a className="fx-link" href="/">
              Teljes program megnyitása
            </a>
            <a className="fx-link" href="/_hd/tanusitvany">
              Tanúsítvány telepítése (élő kamera és offline mód)
            </a>
          </div>
        )}
        {group && (
          <div className="fx-tiles">
            {group.items.map(k => {
              const v = views.find(x => x.key === k)!;
              return <Tile key={k} v={v} count={counts[k]} onClick={() => setView(k)} />;
            })}
          </div>
        )}
        {view === 'meo' && meta && <QualityForm meta={meta} />}
        {(view === 'warehouse' || view === 'afterwork' || view === 'scrap') && <QueueView queue={view} />}
        {view === 'report' && meta && <ReportForm meta={meta} onDone={() => setView('mine')} />}
        {view === 'tasks' && <TaskList />}
        {view === 'recipe' && <RecipePda />}
        {view === 'daily' && <DailyTasksPda />}
        {view === 'newtool' && <ToolPda />}
        {view === 'toolchg' && <ToolChangesPda />}
        {view === 'mine' && meta && <MineList me={meta.me} />}
        {view.startsWith('w-') && <WmsPda view={view as WmsView} />}
        {view.startsWith('l-') && meta && <LeadPda view={view as LeadView} meta={meta} />}
        {!meta &&
          view !== 'home' &&
          view !== 'daily' &&
          view !== 'toolchg' &&
          view !== 'newtool' &&
          !group &&
          !error && <p className="fx-pad">Betöltés…</p>}
        <p className="fx-foot">
          Cégen kívülről: <b>https://hd-termeles.tailc63ba3.ts.net/m</b> – az eszközt a{' '}
          <b>https://console.tailscale.com/admin/machines</b> oldalon kell jóváhagyni.
        </p>
      </main>
    </div>
  );
}

/** Sötét/világos váltás csak hosszú nyomásra (zsebben, kesztyűben véletlenül ne váltson). */
function ThemeHold() {
  const [dark, setDark] = useState(false),
    [holding, setHolding] = useState(false),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setDark(document.documentElement.getAttribute('data-theme') === 'dark'), []);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    stop();
    setHolding(true);
    timer.current = setTimeout(() => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // privát módban csak erre a munkamenetre
      }
      setDark(next === 'dark');
      navigator.vibrate?.(30);
      stop();
    }, 700);
  };
  return (
    <button
      type="button"
      className={'fx-back fx-theme-btn' + (holding ? ' holding' : '')}
      aria-label={(dark ? 'Világos' : 'Sötét') + ' megjelenés (tartsd nyomva)'}
      title="Tartsd nyomva a váltáshoz"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={e => e.preventDefault()}
    >
      {dark ? '☀' : '☾'}
    </button>
  );
}

function Chips<T extends string>({
  options,
  value,
  onChange,
  multi,
}: {
  options: { value: T; label: string; sub?: string }[];
  value: T[];
  onChange: (v: T[]) => void;
  multi?: boolean;
}) {
  return (
    <div className="fx-chips">
      {options.map(o => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className={'fx-chip' + (on ? ' on' : '')}
            aria-pressed={on}
            onClick={() =>
              onChange(multi ? (on ? value.filter(v => v !== o.value) : [...value, o.value]) : on ? [] : [o.value])
            }
          >
            {o.label}
            {o.sub && <small>{o.sub}</small>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------- MEO ----------------
function QualityForm({ meta }: { meta: Meta }) {
  const [code, setCodeRaw] = useState(''),
    [serial, setSerial] = useState(''),
    [serialAuto, setSerialAuto] = useState(false),
    [picked, setPicked] = useState<Meta['products'][number] | null>(null),
    [qty, setQty] = useState(1),
    [result, setResult] = useState<QualityResult | null>(null),
    [defect, setDefect] = useState(''),
    [note, setNote] = useState(''),
    [team, setTeam] = useState(''),
    [people, setPeople] = useState<string[]>([]),
    [solo, setSolo] = useState(false),
    [photos, setPhotos] = useState<{ p: FieldPhoto; url: string }[]>([]),
    [labelPhoto, setLabelPhoto] = useState<{ p: FieldPhoto; url: string } | null>(null),
    [labelBusy, setLabelBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [scanning, setScanning] = useState(false),
    [live, setLive] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const setCode = (v: string) => {
    const s = serialFrom(v);
    if (s) {
      setSerial(s);
      setSerialAuto(true);
    }
    setCodeRaw(s ? v.toUpperCase().replace(s, '').trim() : v);
  };
  const takeQr = (text: string) => {
    const s = serialFrom(text);
    if (s) {
      setSerial(s);
      setSerialAuto(true);
    }
  };
  const scanInput = useRef<HTMLInputElement>(null),
    labelInput = useRef<HTMLInputElement>(null),
    codeInput = useRef<HTMLInputElement>(null);
  const found = picked ?? findProduct(meta.products, code);
  const [httpsUrl, setHttpsUrl] = useState('');
  useEffect(() => {
    if (location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname))
      setHttpsUrl('https://' + location.host + '/m#meo');
  }, []);
  // egy mező: ha a beírt / beolvasott érték nem pontos cikkszám, név vagy cikkszámrész szerint listáz
  const matches = useMemo(() => {
    const s = norm(code);
    return found || s.length < 2 ? [] : meta.products.filter(p => searchMatch(p.name + ' ' + p.sku, code)).slice(0, 12);
  }, [code, found, meta.products]);
  const operators = meta.employees.filter(e => /gepkezelo/.test(norm(e.role))).map(e => e.name);
  const others = meta.employees.map(e => e.name).filter(n => !operators.includes(n));
  async function submit() {
    if (!result) return setError('Válaszd ki a minősítést (Jó / Javításra vár / Rossz).');
    setBusy(true);
    setError('');
    try {
      const item = await fieldApi.create('quality', {
        sku: found?.sku ?? code.trim(),
        serial,
        product: found?.name ?? '',
        qty,
        result,
        defect: result === 'ok' ? '' : defect,
        note,
        team: solo ? '' : team,
        people: solo ? people : (meta.teams.find(t => t.name === team)?.members ?? []),
        photos: [...(labelPhoto ? [labelPhoto.p] : []), ...photos.map(x => x.p)],
      });
      setMsg(
        `${item.pending ? 'A telefonon tárolva (nincs kapcsolat), később elküldjük' : itemCode(item) + ' rögzítve'} · ${qualityResults.find(r => r.key === result)?.label} · ${queueLabels[(item.data as QualityCheck).queue]}`,
      );
      // a csapat megmarad a következő termékhez
      setCode('');
      setSerial('');
      setSerialAuto(false);
      setPicked(null);
      setQty(1);
      setResult(null);
      setDefect('');
      setNote('');
      setPhotos([]);
      setLabelPhoto(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      codeInput.current?.focus();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fx-form">
      {msg && (
        <p className="fx-ok" role="status">
          {msg}
        </p>
      )}
      <section className="fx-card">
        <label className="fx-label">Termék (vonalkód, cikkszám vagy név)</label>
        <div className="fx-row">
          <input
            ref={codeInput}
            className="fx-input fx-code"
            value={code}
            inputMode="text"
            autoFocus
            placeholder="Olvasd be, vagy írj be cikkszámot, nevet…"
            autoComplete="off"
            onChange={e => {
              setCode(e.target.value);
              setPicked(null);
              setMsg('');
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && matches.length === 1) {
                e.preventDefault();
                setPicked(matches[0]);
                setCode(matches[0].sku);
              }
            }}
          />
          <button
            type="button"
            className="fx-btn fx-primary"
            disabled={scanning}
            onClick={() => (liveScanAvailable() ? setLive(true) : scanInput.current?.click())}
          >
            {scanning ? 'Olvasás…' : '📷 Vonalkód'}
          </button>
          <input
            ref={scanInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setScanning(true);
              setError('');
              try {
                void qrFromFile(f).then(q => q && takeQr(q));
                const r = await decodeBarcodeFile(f);
                if (r) {
                  setCode(r);
                  setPicked(null);
                } else
                  setError('A vonalkód nem olvasható a fotóról. Fotózd közelebbről, egyenesen, vagy írd be a számot.');
              } catch {
                setError('A fotó nem dolgozható fel.');
              } finally {
                setScanning(false);
              }
            }}
          />
        </div>
        {live && (
          <LiveScanner
            onClose={() => setLive(false)}
            onQr={takeQr}
            onCode={c => {
              setLive(false);
              setCode(c);
              setPicked(null);
              setMsg('');
            }}
          />
        )}
        {!liveScanAvailable() && httpsUrl && (
          <p className="fx-https">
            Élő kamerás olvasáshoz nyisd meg a biztonságos címet: <a href={httpsUrl}>{httpsUrl.replace(/#.*$/, '')}</a>
          </p>
        )}
        {code && (
          <p className={found ? 'fx-found' : 'fx-warn'}>
            {found
              ? `${found.name} (${found.sku})`
              : matches.length
                ? 'Válaszd ki a listából:'
                : 'Nincs ilyen termék – rögzítheted így is.'}
          </p>
        )}
        {matches.map(p => (
          <button
            key={p.sku + p.name}
            type="button"
            className="fx-pick"
            onClick={() => {
              setPicked(p);
              setCode(p.sku);
            }}
          >
            {p.name} <small>{p.sku}</small>
          </button>
        ))}
      </section>
      <section className="fx-card">
        <label className="fx-label">Egyedi azonosító (a címkén, pl. D12723/1//1)</label>
        <div className="fx-serial-row">
          <input
            className="fx-input fx-code"
            value={serial}
            placeholder="Írd be, vagy fotózd le a címkét"
            autoCapitalize="characters"
            onChange={e => {
              setSerial(e.target.value.toUpperCase());
              setSerialAuto(false);
            }}
          />
          <button
            type="button"
            className="fx-btn fx-primary fx-icon-btn"
            aria-label="Címke lefényképezése"
            title="Címke lefényképezése"
            disabled={labelBusy}
            onClick={() => labelInput.current?.click()}
          >
            {labelBusy ? '…' : '📷'}
          </button>
          <input
            ref={labelInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setLabelBusy(true);
              setError('');
              try {
                // ha a címke QR-kódjában benne van az azonosító, kitöltjük
                void qrFromFile(f).then(q => q && takeQr(q));
                const p = await fieldApi.photo(f);
                setLabelPhoto({ p: { ...p, tag: 'label' }, url: URL.createObjectURL(f) });
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setLabelBusy(false);
              }
            }}
          />
        </div>
        {serialAuto && serial && <p className="fx-found">Felismerve a címkéről: {serial}</p>}
        {labelPhoto && (
          <div className="fx-label-photo">
            <img src={labelPhoto.url} alt="Címkefotó" />
            <span>Címkefotó – a rögzítéskor a termékhez mentjük.</span>
            <button type="button" className="fx-btn" onClick={() => setLabelPhoto(null)}>
              Törlés
            </button>
          </div>
        )}
      </section>
      <section className="fx-card">
        <label className="fx-label">Darabszám</label>
        <div className="fx-stepper">
          <button type="button" onClick={() => setQty(q => Math.max(1, q - 1))} aria-label="Kevesebb">
            −
          </button>
          <input
            className="fx-input"
            inputMode="numeric"
            value={qty}
            onChange={e => setQty(Math.max(1, Math.min(100000, Number(e.target.value.replace(/\D/g, '')) || 1)))}
          />
          <button type="button" onClick={() => setQty(q => q + 1)} aria-label="Több">
            +
          </button>
        </div>
      </section>
      <section className="fx-card">
        <label className="fx-label">Minősítés</label>
        <div className="fx-results">
          {qualityResults.map(r => (
            <button
              key={r.key}
              type="button"
              className={'fx-result fx-res-' + r.key + (result === r.key ? ' on' : '')}
              aria-pressed={result === r.key}
              onClick={() => setResult(r.key)}
            >
              <strong>{r.label}</strong>
              <small>{r.hint}</small>
            </button>
          ))}
        </div>
      </section>
      {result && result !== 'ok' && (
        <section className="fx-card">
          <label className="fx-label">Hiba</label>
          <Chips
            options={commonDefects.map(d => ({ value: d, label: d }))}
            value={defect ? [defect] : []}
            onChange={v => setDefect(v[0] ?? '')}
          />
          <textarea
            className="fx-input"
            rows={3}
            value={note}
            maxLength={2000}
            placeholder="A hiba leírása (hol, mekkora)…"
            onChange={e => setNote(e.target.value)}
          />
        </section>
      )}
      <section className="fx-card">
        <label className="fx-label">Ki gyártotta?</label>
        <div className="fx-segment">
          <button type="button" className={!solo ? 'on' : ''} onClick={() => setSolo(false)}>
            Csapat
          </button>
          <button type="button" className={solo ? 'on' : ''} onClick={() => setSolo(true)}>
            Egyéni kolléga
          </button>
        </div>
        {!solo ? (
          meta.teams.length ? (
            <Chips
              options={meta.teams.map(t => ({ value: t.name, label: t.members.join(' + '), sub: t.machine }))}
              value={team ? [team] : []}
              onChange={v => setTeam(v[0] ?? '')}
            />
          ) : (
            <p className="fx-muted">Ma nincs érvényes csapat – válassz egyéni kollégát.</p>
          )
        ) : (
          <>
            <Chips options={operators.map(n => ({ value: n, label: n }))} value={people} onChange={setPeople} multi />
            {others.length > 0 && (
              <details>
                <summary>Többi kolléga</summary>
                <Chips options={others.map(n => ({ value: n, label: n }))} value={people} onChange={setPeople} multi />
              </details>
            )}
          </>
        )}
      </section>
      <section className="fx-card">
        <label className="fx-label">Fotók</label>
        <div className="fx-photos">
          {photos.map(x => (
            <img key={x.p.key} src={x.url} alt="" />
          ))}
        </div>
        <PhotoButton
          label="Fotó készítése"
          onPhoto={(p, url) => setPhotos(list => [...list, { p, url }])}
          disabled={photos.length >= (labelPhoto ? 7 : 8)}
        />
      </section>
      {error && <p className="fx-error">{error}</p>}
      <button type="button" className="fx-submit" disabled={busy || (!code.trim() && !found)} onClick={submit}>
        {busy ? 'Mentés…' : 'Rögzítés'}
      </button>
    </div>
  );
}

// ---------------- Gyűjtők ----------------
function ListOf({
  items,
  empty,
  actions,
}: {
  items: FieldItem[] | null;
  empty: string;
  actions: (i: FieldItem) => ReturnType<typeof itemActions>;
}) {
  const [open, setOpen] = useState<string | null>(null),
    [local, setLocal] = useState<Record<string, FieldItem>>({});
  if (!items) return <p className="fx-pad">Betöltés…</p>;
  const list = items.map(i => (local[i.id] && local[i.id].updatedAt > i.updatedAt ? local[i.id] : i));
  if (!list.length) return <p className="fx-empty">{empty}</p>;
  return (
    <div className="fx-list">
      {list.map(i => (
        <div key={i.id} className={'fx-item' + (open === i.id ? ' open' : '')}>
          <button type="button" className="fx-item-head" onClick={() => setOpen(open === i.id ? null : i.id)}>
            <span>
              <strong>{itemTitle(i)}</strong>
              <small>
                {itemCode(i)} · {i.by} · {ago(i.createdAt)}
                {i.data.messages.length ? ` · ✉ ${i.data.messages.length}` : ''}
              </small>
            </span>
            <StateBadge item={i} />
          </button>
          {open === i.id && (
            <ItemDetail item={i} actions={actions(i)} onChange={n => setLocal(l => ({ ...l, [n.id]: n }))} />
          )}
        </div>
      ))}
    </div>
  );
}

function QueueView({ queue }: { queue: QualityQueue }) {
  const { items, error } = useFieldList('quality', 30);
  const [showDone, setShowDone] = useState(false);
  const mine = items?.filter(i => (i.data as QualityCheck).queue === queue) ?? null;
  const open = mine?.filter(i => (i.data as QualityCheck).status !== 'done') ?? null;
  const done = mine?.filter(i => (i.data as QualityCheck).status === 'done').slice(0, 30) ?? [];
  return (
    <>
      {error && <p className="fx-error fx-pad">{error}</p>}
      <p className="fx-summary">
        {open ? `${open.length} tétel · ${open.reduce((n, i) => n + (i.data as QualityCheck).qty, 0)} db vár` : ''}
      </p>
      <ListOf items={open} empty="Nincs várakozó tétel." actions={i => itemActions(i, 'queue')} />
      {done.length > 0 && (
        <button type="button" className="fx-link" onClick={() => setShowDone(s => !s)}>
          {showDone ? 'Lezártak elrejtése' : `Lezártak (${done.length})`}
        </button>
      )}
      {showDone && <ListOf items={done} empty="" actions={() => []} />}
    </>
  );
}

// ---------------- Hibabejelentés ----------------
function ReportForm({ meta, onDone }: { meta: Meta; onDone: () => void }) {
  const [category, setCategory] = useState<MaintenanceCategory | null>(null),
    [asset, setAsset] = useState(''),
    [fault, setFault] = useState(''),
    [text, setText] = useState(''),
    [photos, setPhotos] = useState<{ p: FieldPhoto; url: string }[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const assets =
    category === 'machine'
      ? [...new Set(meta.arms.map(a => a.machine))].flatMap(m => [
          m,
          ...meta.arms.filter(a => a.machine === m).map(a => a.id),
        ])
      : category === 'mold'
        ? meta.tools.map(t => (t.sku ? t.sku + ' · ' : '') + t.name)
        : [];
  return (
    <div className="fx-form">
      <section className="fx-card">
        <label className="fx-label">Mi ment tönkre?</label>
        <div className="fx-cats">
          {maintenanceCategories.map(c => (
            <button
              key={c.key}
              type="button"
              className={'fx-cat' + (category === c.key ? ' on' : '')}
              onClick={() => {
                setCategory(c.key);
                setAsset('');
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        {category && (
          <>
            <label className="fx-label">
              {category === 'machine' ? 'Gép / öntőkar' : category === 'mold' ? 'Öntőforma' : 'Megnevezés'}
            </label>
            {assets.length ? (
              <select className="fx-input" value={asset} onChange={e => setAsset(e.target.value)}>
                <option value="">Válassz…</option>
                {assets.map(a => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            ) : (
              <input
                className="fx-input"
                value={asset}
                maxLength={200}
                placeholder={category === 'hand-tool' ? 'pl. sarokcsiszoló, fúrógép' : 'pl. targonca, világítás'}
                onChange={e => setAsset(e.target.value)}
              />
            )}
          </>
        )}
      </section>
      <section className="fx-card">
        <label className="fx-label">A hiba típusa</label>
        <Chips
          options={faultTypes.map(f => ({ value: f, label: f }))}
          value={fault ? [fault] : []}
          onChange={v => setFault(v[0] ?? '')}
        />
        <label className="fx-label">Mi a hiba?</label>
        <textarea
          className="fx-input"
          rows={4}
          value={text}
          maxLength={3000}
          placeholder="Írd le röviden: mi történt, mikor, mi nem működik…"
          onChange={e => setText(e.target.value)}
        />
      </section>
      <section className="fx-card">
        <label className="fx-label">Fotók</label>
        <div className="fx-photos">
          {photos.map(x => (
            <img key={x.p.key} src={x.url} alt="" />
          ))}
        </div>
        <PhotoButton
          label="Fotó készítése"
          onPhoto={(p, url) => setPhotos(l => [...l, { p, url }])}
          disabled={photos.length >= 8}
        />
      </section>
      {error && <p className="fx-error">{error}</p>}
      <button
        type="button"
        className="fx-submit fx-orange"
        disabled={busy || !category || text.trim().length < 3}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await fieldApi.create('maintenance', {
              category,
              asset,
              faultType: fault || 'Egyéb',
              description: text,
              photos: photos.map(x => x.p),
            });
            onDone();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Küldés…' : 'Hiba bejelentése'}
      </button>
    </div>
  );
}

function TaskList() {
  const { items, error } = useFieldList('maintenance', 30);
  const open =
    items
      ?.filter(i => !['done', 'rejected'].includes((i.data as MaintenanceTicket).status))
      .sort((a, b) => maintenanceOrder(a as FieldItem<MaintenanceTicket>, b as FieldItem<MaintenanceTicket>)) ?? null;
  return (
    <>
      {error && <p className="fx-error fx-pad">{error}</p>}
      <p className="fx-summary">A karbantartás vezető sorrendje szerint – fentről lefelé.</p>
      <ListOf items={open} empty="Nincs nyitott feladat." actions={i => itemActions(i, 'worker')} />
    </>
  );
}

function MineList({ me }: { me: string }) {
  const q = useFieldList('quality', 30),
    m = useFieldList('maintenance', 60);
  const items =
    q.items && m.items
      ? [...q.items, ...m.items].filter(i => i.by === me).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      : null;
  return (
    <>
      <p className="fx-summary">A legutóbb változott elöl. A válaszokat és az állapotot itt látod.</p>
      <ListOf items={items} empty="Még nincs saját bejelentésed." actions={i => itemActions(i, 'reporter')} />
    </>
  );
}
