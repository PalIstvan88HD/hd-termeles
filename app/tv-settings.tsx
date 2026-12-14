'use client';
// Üzemi TV beállítása: mely diák jelenjenek meg, saját kiírások és képdiák (prezentáció), diaváltási idő.
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  Factory,
  FilePen,
  Wrench,
  Gauge,
  ImagePlus,
  Megaphone,
  Package,
  Presentation,
  ShieldCheck,
  ShieldAlert,
  ClipboardCheck,
  HardHat,
  Cake,
  Siren,
  Trash2,
  Trophy,
  Users,
  UsersRound,
} from 'lucide-react';
import type { State } from '../lib/model';
import { defaultTvSettings, type TvSettings } from '../lib/production-teams';
import { MAX_TV_ITEMS, toneLabels, type TvItem, type TvTone } from '../lib/tv-content';
import Choice from './choice';

export const tvOptions = [
  ['castingPlan', 'Öntésterv · aktuális hét', 'Az aktuális hét kiadott öntésterve, gépenként egy dián.', CalendarDays],
  ['castingPlanNext', 'Öntésterv · következő hét', 'A következő hét öntésterve, ha már kiadták.', CalendarDays],
  ['shiftPlan', 'Műszakbeosztás · aktuális hét', 'Az aktuális hét kiadott beosztása, gépenként egy dián.', Users],
  ['shiftPlanNext', 'Műszakbeosztás · következő hét', 'A következő hét beosztása, ha már kiadták.', Users],
  ['toolChanges', 'Szerszámcserék', 'A hét szerszámcseréi napokra bontva, a forma-előkészítés állapotával.', Wrench],
  [
    'unreleased',
    'Nem kiadott terv is',
    'Ha a hétre még nincs kiadott öntésterv, a szerkesztés alatti változat jelenik meg „nem kiadott” jelöléssel. A műszakbeosztás csak kiadás után kerül ki.',
    FilePen,
  ],
  [
    'executive',
    'Vezetői összefoglaló',
    'Az előző teljes hónap: főmutatók, 13 havi trend, hatékonyság, top termékek, kollégák, csapatok és előrejelzés.',
    Presentation,
  ],
  ['machines', 'Napi gépteljesítmény', 'Karszám és darabszám gépenként a legutóbbi adatnapon.', Factory],
  ['teams', 'Napi csapatteljesítmény', 'A csapatok napi karszáma a normához képest.', UsersRound],
  ['norms', 'Napi normateljesítés', 'Kik érték el a napi normát.', Check],
  ['monthly', 'Havi legjobb csapat', 'A hónap eddigi legjobb normateljesítésű csapata.', Trophy],
  ['teamRanking', 'Havi csapatranglista', 'Csapatok sorrendje a hónapban.', Gauge],
  ['monthlyMachines', 'Havi gépteljesítmény', 'Gépenkénti karszám és darabszám a hónapban.', Factory],
  ['quality', 'Minőségügy', 'A hónap hibabejegyzései csapatonként.', ShieldCheck],
  [
    'meoItems',
    'MEO · selejt és javítandó',
    'Nyitott tételek egyenként: piros dia a selejt, sárga a javítandó; fotó, ki gyártotta, hiba, darab.',
    ShieldAlert,
  ],
  [
    'meoStats',
    'MEO · havi összesítő',
    'A hónap selejtje és javítandója darabban és értékben, csapatonként, hibánként, termékenként.',
    ShieldCheck,
  ],
  [
    'meoBoard',
    'MEO · hibatábla',
    'A hónap hibái a SharePointból: termékkép, hiba, selejtsúly (kg), érték (Ft), valószínű gyártó (gyártási adatokból) és személyes rangsor.',
    ShieldAlert,
  ],
  ['meoDaily', 'MEO · napi mérleg', 'Ma ellenőrzött darab, megfelelt %, selejt és javítandó.', ClipboardCheck],
  [
    'safety',
    'Biztonság · napok baleset nélkül',
    'Nagy kiírás: hány napja nem volt baleset (az utolsó baleset napja alább adható meg).',
    HardHat,
  ],
  [
    'celebrations',
    'Születésnapok, új és régi kollégák',
    'A hét születésnaposai (ha nincs, a legközelebbi; a napján köszöntővel), az elmúlt 30 nap új kollégái és a legrégebbi kollégák (év, nap) fotóval, a Kollégák adatlapjáról.',
    Cake,
  ],
  [
    'maintenance',
    'Karbantartás · hibabejelentések',
    'Bent lévő hibabejelentések egyenként, nagy fotóval és állapottal (új, ütemezve, javítás alatt, javítva).',
    Siren,
  ],
  ['workforce', 'Létszám', 'Aktív kollégák munkakörönként.', Users],
  ['materials', 'Alapanyag-trend', 'Alapanyag-felhasználás az elmúlt 6 hónapban.', Package],
] as const;

const fresh = (kind: TvItem['kind']): TvItem => ({
  id: crypto.randomUUID(),
  kind,
  title: '',
  text: '',
  tone: 'info',
  active: true,
});

export default function TvSettingsPanel({
  data,
  busy,
  save,
}: {
  data: State;
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<TvSettings>({ ...defaultTvSettings, ...data.tvSettings }),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    [edit, setEdit] = useState<TvItem | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft({ ...defaultTvSettings, ...data.tvSettings }), [data.tvSettings]);
  const items = data.tvItems ?? [];

  async function run(fn: () => Promise<boolean>, fail: string) {
    setWorking(true);
    setError('');
    try {
      if (!(await fn())) setError(fail);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setWorking(false);
    }
  }
  const saveSettings = (next: TvSettings, msg: string) => {
    setDraft(next);
    return run(() => save({ ...data, tvSettings: next }, msg), 'A TV-beállítás mentése nem sikerült.');
  };
  const saveItems = (next: TvItem[], msg: string) =>
    run(() => save({ ...data, tvItems: next }, msg), 'A TV-tartalom mentése nem sikerült.');

  async function upload(f: File) {
    setWorking(true);
    setError('');
    try {
      const form = new FormData();
      form.set('file', f);
      const r = await fetch('/api/tv/image', { method: 'POST', body: form }),
        j = (await r.json()) as { key?: string; error?: string };
      if (!r.ok || !j.key) throw Error(j.error || 'A kép feltöltése nem sikerült.');
      setEdit({ ...fresh('image'), title: f.name.replace(/\.[^.]+$/, ''), imageKey: j.key });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  const disabled = busy || working;
  return (
    <div className="tvset">
      <div className="tvset-head">
        <div>
          <h2>Mi jelenjen meg a TV-n?</h2>
          <p>
            Kattints egy csempére a be- vagy kikapcsoláshoz. A TV percenként frissül; a felső sáv „Üzemi TV” gombja
            megnyitja.
          </p>
        </div>
      </div>

      <div className="tvset-tiles">
        {tvOptions.map(([key, label, hint, Icon]) => (
          <button
            key={key}
            type="button"
            className={'tvset-tile' + (draft[key] ? ' on' : '')}
            aria-pressed={!!draft[key]}
            title={hint}
            disabled={disabled}
            onClick={() =>
              saveSettings(
                { ...draft, [key]: !draft[key] },
                `Üzemi TV: ${label} ${draft[key] ? 'kikapcsolva' : 'bekapcsolva'}`,
              )
            }
          >
            <Icon size={22} />
            <strong>{label}</strong>
            <small>{draft[key] ? 'Bekapcsolva' : 'Kikapcsolva'}</small>
          </button>
        ))}
      </div>

      {draft.safety && (
        <div className="tvset-safety">
          <label className="field">
            <span>Az utolsó baleset napja</span>
            <input
              type="date"
              disabled={disabled}
              value={draft.lastAccident ?? ''}
              onChange={e =>
                saveSettings(
                  { ...draft, lastAccident: e.target.value },
                  'Üzemi TV: utolsó baleset napja ' + (e.target.value || 'törölve'),
                )
              }
            />
          </label>
          <label className="field">
            <span>Eddigi rekord (nap, nem kötelező)</span>
            <input
              type="number"
              min={0}
              max={100000}
              disabled={disabled}
              defaultValue={draft.accidentRecord ?? ''}
              onBlur={e => {
                const v = e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value)));
                if (v !== draft.accidentRecord)
                  saveSettings({ ...draft, accidentRecord: v }, 'Üzemi TV: baleset nélküli rekord ' + (v ?? 'törölve'));
              }}
            />
          </label>
          <small>
            Baleset után add meg az aznapi dátumot – a számláló nulláról indul. Dátum nélkül a dia nem jelenik meg.
          </small>
        </div>
      )}

      <div className="choice-field">
        <span>Diaváltás</span>
        <Choice
          label="Diaváltás"
          value={draft.seconds}
          disabled={disabled}
          onChange={seconds => saveSettings({ ...draft, seconds }, `Üzemi TV diaváltás: ${seconds} mp`)}
          options={[10, 20, 30, 45, 60, 90].map(n => ({ value: n, label: n + ' mp' }))}
        />
      </div>

      <div className="tvset-head">
        <div>
          <h2>Kiírások és bemutató diák</h2>
          <p>Nagy betűs kiírás vagy kép (pl. PowerPoint-dia képként mentve). Ezek minden más dia előtt jelennek meg.</p>
        </div>
        <div className="tvset-actions">
          <button
            className="button primary"
            disabled={disabled || items.length >= MAX_TV_ITEMS}
            onClick={() => setEdit(fresh('announcement'))}
          >
            <Megaphone size={16} /> Új kiírás
          </button>
          <button
            className="button"
            disabled={disabled || items.length >= MAX_TV_ITEMS}
            onClick={() => file.current?.click()}
          >
            <ImagePlus size={16} /> Kép / dia feltöltése
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp"
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void upload(f);
            }}
          />
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {edit && (
        <form
          className="tvset-editor"
          onSubmit={async e => {
            e.preventDefault();
            const clean = {
              ...edit,
              title: edit.title.trim(),
              text: edit.text?.trim() || undefined,
              from: edit.from || undefined,
              to: edit.to || undefined,
            };
            const exists = items.some(i => i.id === edit.id);
            const next = exists ? items.map(i => (i.id === edit.id ? clean : i)) : [...items, clean];
            if (
              await saveItems(
                next,
                `Üzemi TV ${edit.kind === 'image' ? 'képdia' : 'kiírás'} mentve: ${clean.title || 'kép'}`,
              )
            )
              setEdit(null);
          }}
        >
          <div className={'tvset-preview tone-' + edit.tone}>
            {edit.kind === 'image' ? (
              <img src={'/api/tv/image?key=' + encodeURIComponent(edit.imageKey ?? '')} alt="" />
            ) : (
              <>
                <strong>{edit.title || 'Cím'}</strong>
                <span>{edit.text || 'Szöveg'}</span>
              </>
            )}
          </div>
          <div className="tvset-fields">
            <label className="field">
              <span>{edit.kind === 'image' ? 'Megnevezés (a fejlécben)' : 'Cím (nagy betűvel)'}</span>
              <input
                required={edit.kind === 'announcement'}
                maxLength={200}
                value={edit.title}
                onChange={e => setEdit({ ...edit, title: e.target.value })}
              />
            </label>
            <label className="field">
              <span>{edit.kind === 'image' ? 'Képaláírás (nem kötelező)' : 'Szöveg'}</span>
              <textarea
                maxLength={2000}
                rows={3}
                value={edit.text ?? ''}
                onChange={e => setEdit({ ...edit, text: e.target.value })}
              />
            </label>
            {edit.kind === 'announcement' && (
              <div className="choice-field">
                <span>Szín</span>
                <Choice
                  label="Szín"
                  size="sm"
                  value={edit.tone}
                  onChange={tone => setEdit({ ...edit, tone: tone as TvTone })}
                  options={(Object.keys(toneLabels) as TvTone[]).map(t => ({ value: t, label: toneLabels[t] }))}
                />
              </div>
            )}
            <div className="tvset-dates">
              <label className="field">
                <span>Ettől (nem kötelező)</span>
                <input type="date" value={edit.from ?? ''} onChange={e => setEdit({ ...edit, from: e.target.value })} />
              </label>
              <label className="field">
                <span>Eddig (nem kötelező)</span>
                <input type="date" value={edit.to ?? ''} onChange={e => setEdit({ ...edit, to: e.target.value })} />
              </label>
            </div>
            <div className="tvset-actions">
              <button className="button primary" disabled={disabled}>
                Mentés
              </button>
              <button type="button" className="button" onClick={() => setEdit(null)}>
                Mégse
              </button>
            </div>
          </div>
        </form>
      )}

      {items.length > 0 ? (
        <div className="tvset-items">
          {items.map((i, n) => (
            <div key={i.id} className={'tvset-item' + (i.active ? '' : ' off')}>
              <div className={'tvset-thumb tone-' + i.tone}>
                {i.kind === 'image' ? (
                  <img src={'/api/tv/image?key=' + encodeURIComponent(i.imageKey ?? '')} alt="" />
                ) : (
                  <Megaphone size={20} />
                )}
              </div>
              <div className="tvset-item-text">
                <strong>{i.title || 'Kép'}</strong>
                <small>
                  {i.kind === 'image' ? 'Képdia' : toneLabels[i.tone]}
                  {i.from || i.to ? ` · ${i.from ?? '…'} – ${i.to ?? '…'}` : ' · folyamatosan'}
                </small>
              </div>
              <div className="tvset-item-actions">
                <button
                  className={'tvset-switch' + (i.active ? ' on' : '')}
                  aria-pressed={i.active}
                  title={i.active ? 'Látszik a TV-n' : 'Nem látszik'}
                  disabled={disabled}
                  onClick={() =>
                    saveItems(
                      items.map(x => (x.id === i.id ? { ...x, active: !x.active } : x)),
                      `Üzemi TV tartalom ${i.active ? 'kikapcsolva' : 'bekapcsolva'}: ${i.title}`,
                    )
                  }
                >
                  <i />
                </button>
                <button
                  className="icon-button"
                  aria-label="Feljebb"
                  disabled={disabled || n === 0}
                  onClick={() => saveItems(move(items, n, -1), 'Üzemi TV tartalmak sorrendje módosítva')}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label="Lejjebb"
                  disabled={disabled || n === items.length - 1}
                  onClick={() => saveItems(move(items, n, 1), 'Üzemi TV tartalmak sorrendje módosítva')}
                >
                  <ArrowDown size={15} />
                </button>
                <button className="button" disabled={disabled} onClick={() => setEdit({ ...i, text: i.text ?? '' })}>
                  Szerkesztés
                </button>
                <button
                  className="icon-button danger"
                  aria-label="Törlés"
                  disabled={disabled}
                  onClick={() =>
                    confirm(`Törlöd: ${i.title || 'kép'}?`) &&
                    saveItems(
                      items.filter(x => x.id !== i.id),
                      `Üzemi TV tartalom törölve: ${i.title}`,
                    )
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !edit && <p className="tvset-empty">Még nincs saját kiírás vagy kép.</p>
      )}
      <TvPreview />
    </div>
  );
}

/** A TV élő előnézete a beállítások alatt (a valódi /tv oldal, 16:9-ben): a diák a TV megnyitása nélkül átnézhetők. */
function TvPreview() {
  const frame = useRef<HTMLIFrameElement>(null),
    box = useRef<HTMLDivElement>(null),
    [n, setN] = useState(0),
    [scale, setScale] = useState(0.5);
  // a TV 1920×1080-ban renderel, a doboz szélességéhez kicsinyítve (pontosan a TV képe)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / 1920);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const key = (k: string) => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    w.focus();
  };
  return (
    <section className="tvset-preview">
      <div className="tvset-preview-head">
        <div>
          <h2>Előnézet</h2>
          <p>
            Így látszik most a TV (percenként frissül, a mentett beállítással). Léptetés a gombokkal; a „Megállít” a
            forgatást állítja meg ebben az előnézetben.
          </p>
        </div>
        <div className="tvset-preview-actions">
          <button type="button" className="button" onClick={() => key('ArrowLeft')}>
            ‹ Előző
          </button>
          <button type="button" className="button" onClick={() => key(' ')}>
            Megállít / folytat
          </button>
          <button type="button" className="button" onClick={() => key('ArrowRight')}>
            Következő ›
          </button>
          <button type="button" className="button" onClick={() => setN(x => x + 1)} title="Az előnézet újratöltése">
            Frissítés
          </button>
          <a className="button" href="/tv" target="_blank" rel="noreferrer">
            Megnyitás új ablakban
          </a>
        </div>
      </div>
      <div className="tvset-preview-frame" ref={box}>
        <iframe
          key={n}
          ref={frame}
          src="/tv"
          title="Üzemi TV előnézet"
          loading="lazy"
          style={{ transform: `scale(${scale})` }}
        />
      </div>
    </section>
  );
}

function move<T>(list: T[], i: number, d: number) {
  const next = [...list];
  [next[i], next[i + d]] = [next[i + d], next[i]];
  return next;
}
