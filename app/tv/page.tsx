'use client';
import { usePresence } from '../use-presence';
import {
  CelebrationSlide,
  MaintSlide,
  MeoBoardSlide,
  MeoDailySlide,
  MeoItemSlide,
  MeoStatsSlide,
  SafetySlide,
} from './field-slides';
import type { MeoBoard } from '../../lib/meo-board';
import type { TvCelebrations, TvMaintItem, TvMeoItem, TvMeoStats, TvSafety } from '../../lib/tv-field';
// Üzemi TV: nagy, messziről olvasható diák – kiírások, képdiák, vezetői összefoglaló, öntésterv, műszakbeosztás és teljesítmény.
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Pause,
  Play,
  RefreshCw,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import PerformanceSlideView, { performanceSlides, type PerformanceSlide } from './performance-slides';
import { defaultTvSettings, type TvSettings } from '../../lib/production-teams';
import type { TvTeamReport, OrgSlide, TvMachineExec } from '../../lib/tv-data';
import { machineForArm } from '../../lib/employees';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { budapestToday, dateAdd, monday, weekDays } from '../../lib/model';
import { releaseLabel } from '../../lib/releases';
import './tv.css';
import EmployeeAvatar from '../employee-avatar';
import type { EmployeePhotos } from '../../lib/employees';
import { stationColor } from '../../lib/station-colors';
import { plannerDates, snapshotDays, dayLabel } from '../../lib/planner-calendar';
import { screensFor, type Snapshot } from '../../lib/tv-screens';
import type { TvItem } from '../../lib/tv-content';
import type { ExecutiveReport } from '../../lib/executive-report';
import { MONTHS } from '../../lib/format';

const today = budapestToday;
const nf = (n: number, d = 0) => n.toLocaleString('hu-HU', { maximumFractionDigits: d, minimumFractionDigits: d });
const monthName = (m: string) => `${m.slice(0, 4)}. ${MONTHS[Number(m.slice(5, 7)) - 1]}`;

type ExecPage = 'kpi' | 'trend' | 'efficiency' | 'top' | 'people' | 'forecast';
type ExecRef = { page: ExecPage; machine?: TvMachineExec };
// Csak az adattal rendelkező vezetői diák jelennek meg; a hatékonyság, a kollégák és az előrejelzés gépenként.
function execPages(r: ExecutiveReport, machines: TvMachineExec[]): ExecRef[] {
  const per = (page: ExecPage, has: (m: TvMachineExec) => boolean) =>
    machines.filter(has).map(machine => ({ page, machine }));
  return [
    { page: 'kpi' },
    ...(r.trend.some(m => m.loads !== null) ? [{ page: 'trend' as const }] : []),
    ...per('efficiency', m => m.ratios.some(x => x.value !== null)),
    ...(r.topProducts.length ? [{ page: 'top' as const }] : []),
    ...per('people', m => m.people.length > 0),
    ...per('forecast', m => m.forecast.some(f => f.ready && f.key !== 'kg')),
  ];
}
type ToolChange = {
  id: string;
  date: string;
  arm: string;
  product: string;
  mold: string;
  side: string;
  prep: string;
  done: boolean;
  note: string;
};
const TOOLS_PER_SLIDE = 6;
type Slide =
  | { key: string; kind: 'release'; screen: ReturnType<typeof screensFor>[number] }
  | { key: string; kind: 'tools'; list: ToolChange[]; page: number; pages: number; machine: string }
  | { key: string; kind: 'item'; item: TvItem }
  | { key: string; kind: 'exec'; page: ExecPage; machine?: TvMachineExec }
  | { key: string; kind: 'meo'; item: TvMeoItem; n: number; of: number }
  | { key: string; kind: 'meo-stats'; stats: TvMeoStats }
  | { key: string; kind: 'maint'; item: TvMaintItem; n: number; of: number }
  | { key: string; kind: 'safety'; safety: TvSafety }
  | { key: string; kind: 'celebrate'; c: TvCelebrations }
  | { key: string; kind: 'meo-daily'; stats: TvMeoStats }
  | { key: string; kind: 'meo-board'; board: MeoBoard }
  | PerformanceSlide;

/** A dia tartalma mindig belefér a képernyőbe: ha nagyobb, arányosan kicsinyítjük (görgetni a TV-n nem lehet). */
function FitStage({ children, k }: { children: ReactNode; k: string }) {
  const outer = useRef<HTMLDivElement>(null),
    inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current,
      i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      i.style.transform = 'none';
      const s = Math.min(1, o.clientHeight / Math.max(1, i.scrollHeight), o.clientWidth / Math.max(1, i.scrollWidth));
      i.style.transform = s < 1 ? `scale(${s})` : 'none';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    // a betöltődő képek után újra
    const imgs = [...i.querySelectorAll('img')];
    imgs.forEach(img => img.addEventListener('load', fit));
    return () => {
      ro.disconnect();
      imgs.forEach(img => img.removeEventListener('load', fit));
    };
  }, [k]);
  return (
    <div className="tv-fit" ref={outer}>
      <div className="tv-fit-inner" ref={inner}>
        {children}
      </div>
    </div>
  );
}

export default function Tv() {
  usePresence(typeof window !== 'undefined' && window.self !== window.top ? null : 'Üzemi TV');
  const [week, setWeek] = useState(() => monday(today())),
    [follow, setFollow] = useState(true),
    [mode, setMode] = useState<'both' | 'plan' | 'shifts'>('both'),
    [seconds, setSeconds] = useState(20),
    [paused, setPaused] = useState(false),
    [index, setIndex] = useState(0),
    [snapshots, setSnapshots] = useState<Snapshot[]>([]),
    [nextSnapshots, setNextSnapshots] = useState<Snapshot[]>([]),
    [planImages, setPlanImages] = useState<Record<string, string>>({}),
    [items, setItems] = useState<TvItem[]>([]),
    [toolChanges, setToolChanges] = useState<ToolChange[]>([]),
    [executive, setExecutive] = useState<ExecutiveReport | null>(null),
    [last, setLast] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [now, setNow] = useState(() => new Date()),
    [controls, setControls] = useState(true);
  const [settings, setSettings] = useState<TvSettings>(defaultTvSettings),
    [report, setReport] = useState<TvTeamReport | null>(null),
    [org, setOrg] = useState<OrgSlide[]>([]),
    [execMachines, setExecMachines] = useState<TvMachineExec[]>([]),
    [photos, setPhotos] = useState<EmployeePhotos>({}),
    [meoItems, setMeoItems] = useState<TvMeoItem[]>([]),
    [meoStats, setMeoStats] = useState<TvMeoStats | null>(null),
    [maint, setMaint] = useState<TvMaintItem[]>([]),
    [safety, setSafety] = useState<TvSafety | null>(null),
    [celebrate, setCelebrate] = useState<TvCelebrations | null>(null),
    [meoDaily, setMeoDaily] = useState<TvMeoStats | null>(null),
    [meoBoard, setMeoBoard] = useState<MeoBoard | null>(null);
  const main = useRef<HTMLDivElement>(null),
    refreshRef = useRef<(() => void) | null>(null),
    hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      fetch('/api/employees/photos')
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (alive && j) setPhotos((j as { photos: EmployeePhotos }).photos);
        })
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const screens = useMemo(
    () => [...screensFor(snapshots, mode, 'current'), ...screensFor(nextSnapshots, mode, 'next')],
    [snapshots, nextSnapshots, mode],
  );
  const slides: Slide[] = useMemo(
    () => [
      ...items.map(item => ({ key: 'item-' + item.id, kind: 'item' as const, item })),
      ...(mode === 'both' && safety ? [{ key: 'safety', kind: 'safety' as const, safety }] : []),
      ...(mode === 'both' &&
      celebrate &&
      (celebrate.birthdays.length ||
        celebrate.newcomers.length ||
        celebrate.next?.length ||
        celebrate.seniority?.length)
        ? [{ key: 'celebrate', kind: 'celebrate' as const, c: celebrate }]
        : []),
      ...(mode === 'both' && executive
        ? execPages(executive, execMachines).map(e => ({
            key: 'exec-' + e.page + (e.machine ? '-' + e.machine.machine : ''),
            kind: 'exec' as const,
            ...e,
          }))
        : []),
      ...screens.map(screen => ({ key: screen.key, kind: 'release' as const, screen })),
      // szerszámcserék gépenként, gépenként külön diákon
      ...(mode !== 'shifts'
        ? ['Ferry', 'Orex', 'RisingSun', ''].flatMap(machine => {
            const list = toolChanges.filter(t =>
              machine
                ? machineForArm(t.arm) === machine
                : !['Ferry', 'Orex', 'RisingSun'].includes(machineForArm(t.arm)),
            );
            const pages = Math.ceil(list.length / TOOLS_PER_SLIDE);
            return Array.from({ length: pages }, (_, i: number) => ({
              key: 'tools-' + machine + '-' + i,
              kind: 'tools' as const,
              list: list.slice(i * TOOLS_PER_SLIDE, (i + 1) * TOOLS_PER_SLIDE),
              page: i + 1,
              pages,
              machine: machine || 'Egyéb',
            }));
          })
        : []),
      // MEO: selejt (piros) és javítandó (sárga) tételenként, havi összesítő; karbantartás: hibabejelentésenként
      ...(mode === 'both'
        ? [
            ...(meoDaily ? [{ key: 'meo-daily', kind: 'meo-daily' as const, stats: meoDaily }] : []),
            ...(meoBoard && meoBoard.checked
              ? [{ key: 'meo-board', kind: 'meo-board' as const, board: meoBoard }]
              : []),
            ...meoItems.map((item, i) => ({
              key: 'meo-' + item.id,
              kind: 'meo' as const,
              item,
              n: i + 1,
              of: meoItems.length,
            })),
            ...(meoStats && (meoStats.scrap || meoStats.repair || meoStats.checked)
              ? [{ key: 'meo-stats', kind: 'meo-stats' as const, stats: meoStats }]
              : []),
            ...maint.map((item, i) => ({
              key: 'maint-' + item.id,
              kind: 'maint' as const,
              item,
              n: i + 1,
              of: maint.length,
            })),
          ]
        : []),
      ...(mode === 'both' ? performanceSlides(report, settings, org) : []),
    ],
    [
      items,
      executive,
      execMachines,
      screens,
      toolChanges,
      mode,
      report,
      settings,
      org,
      meoItems,
      meoStats,
      maint,
      safety,
      celebrate,
      meoDaily,
    ],
  );
  const active = slides.length ? slides[index % slides.length] : undefined;
  const current = active?.kind === 'release' ? active.screen : undefined;

  useEffect(() => {
    const t = setInterval(() => {
      setNow(new Date());
      if (follow) setWeek(monday(today()));
    }, 15000);
    return () => clearInterval(t);
  }, [follow]);
  useEffect(() => {
    let alive = true,
      inflight = false;
    let controller: AbortController | undefined;
    setSnapshots([]);
    setLast('');
    setError('');
    setBusy(true);
    setIndex(0);
    async function refresh() {
      if (inflight) return;
      inflight = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 20000);
      try {
        const r = await fetch('/api/tv?week=' + week, { cache: 'no-store', signal: controller.signal });
        const j = (await r.json()) as {
          snapshots: Snapshot[];
          nextSnapshots?: Snapshot[];
          planImages?: Record<string, string>;
          toolChanges?: ToolChange[];
          refreshedAt: string;
          error?: string;
          settings: TvSettings;
          report: TvTeamReport;
          items?: TvItem[];
          executive?: ExecutiveReport | null;
          executiveMachines?: TvMachineExec[];
          org?: OrgSlide[];
          meoItems?: TvMeoItem[];
          meoStats?: TvMeoStats | null;
          maintenance?: TvMaintItem[];
          safety?: TvSafety | null;
          celebrations?: TvCelebrations | null;
          meoDaily?: TvMeoStats | null;
          meoBoard?: MeoBoard | null;
        };
        if (!r.ok) throw Error(j.error || 'A frissítés nem sikerült.');
        if (alive) {
          setSnapshots(j.snapshots);
          setNextSnapshots(j.nextSnapshots ?? []);
          setPlanImages(j.planImages ?? {});
          setToolChanges(j.toolChanges ?? []);
          if (j.settings) {
            setSettings(j.settings);
            setSeconds(j.settings.seconds);
          }
          setReport(j.report);
          setItems(j.items ?? []);
          setExecutive(j.executive ?? null);
          setExecMachines(j.executiveMachines ?? []);
          setOrg(j.org ?? []);
          setMeoItems(j.meoItems ?? []);
          setMeoStats(j.meoStats ?? null);
          setMaint(j.maintenance ?? []);
          setSafety(j.safety ?? null);
          setCelebrate(j.celebrations ?? null);
          setMeoDaily(j.meoDaily ?? null);
          setMeoBoard(j.meoBoard ?? null);
          setLast(j.refreshedAt);
          setError('');
        }
      } catch (e) {
        if (alive) setError((e as Error).name === 'AbortError' ? 'A kapcsolat nem válaszol.' : (e as Error).message);
      } finally {
        clearTimeout(timeout);
        inflight = false;
        if (alive) setBusy(false);
      }
    }
    refreshRef.current = refresh;
    refresh();
    // 30 mp: a MEO-adatok (SharePoint) frissessége miatt
    const timer = setInterval(refresh, 30000);
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      refreshRef.current = null;
      alive = false;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [week]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (slides.length < 2) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex(i => (i + (e.key === 'ArrowRight' ? 1 : -1) + slides.length) % slides.length);
      }
      if (e.key === ' ') {
        e.preventDefault();
        setPaused(p => !p);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [slides.length]);
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % slides.length), seconds * 1000);
    return () => clearInterval(timer);
  }, [paused, seconds, slides.length, index]);
  // A vezérlősáv egérmozgásra jelenik meg, 4 mp után eltűnik – a TV-n így csak a tartalom látszik.
  function wake() {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 4000);
  }
  useEffect(() => {
    wake();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  const stale = !!error || (!!last && now.getTime() - Date.parse(last) > 90000);
  const dates = current ? current.dates : weekDays(week);
  const chooseWeek = (w: string) => {
    setFollow(false);
    setWeek(monday(w));
    setIndex(0);
  };
  const heading = !active
    ? { kicker: 'Üzemi tájékoztató', title: 'HD-Rotatech' }
    : active.kind === 'release'
      ? {
          kicker:
            releaseLabel(active.screen.snapshot.kind) +
            (active.screen.week === 'next' ? ' · jövő hét' : ' · ez a hét') +
            ` (${active.screen.dates[0].slice(5).replace('-', '.')}–${active.screen.dates.at(-1)!.slice(5).replace('-', '.')})` +
            (active.screen.snapshot.preview ? ' · nem kiadott' : '') +
            (active.screen.pages > 1 ? ` · ${active.screen.page}/${active.screen.pages}` : ''),
          title: active.screen.title,
        }
      : active.kind === 'tools'
        ? {
            kicker: 'Forma-előkészítés' + (active.pages > 1 ? ` · ${active.page}/${active.pages}` : ''),
            title: 'Szerszámcserék a héten · ' + active.machine,
          }
        : active.kind === 'item'
          ? {
              kicker: active.item.kind === 'image' ? 'Bemutató' : 'Kiírás',
              title: active.item.kind === 'image' ? active.item.title : '',
            }
          : active.kind === 'meo'
            ? {
                kicker:
                  'Minőségügy · ' +
                  (active.item.kind === 'scrap' ? 'selejt' : 'javítandó') +
                  ` · ${active.n}/${active.of}`,
                title: active.item.kind === 'scrap' ? 'Selejt' : 'Javításra vár',
              }
            : active.kind === 'safety'
              ? { kicker: 'Biztonság', title: 'Napok baleset nélkül' }
              : active.kind === 'celebrate'
                ? {
                    kicker: 'Kollégáink',
                    title: active.c.newcomers.length
                      ? 'Születésnapok, új és régi kollégák'
                      : 'Születésnapok és régi kollégák',
                  }
                : active.kind === 'meo-daily'
                  ? { kicker: 'Minőségügy · ma', title: 'Napi MEO-mérleg' }
                  : active.kind === 'meo-board'
                    ? {
                        kicker: 'Minőségügy · ' + monthName(active.board.from.slice(0, 7)),
                        title: 'Hibák a hónapban: darab, súly, érték, gyártó',
                      }
                    : active.kind === 'meo-stats'
                      ? {
                          kicker: 'Minőségügy · ' + monthName(active.stats.month),
                          title: 'Selejt és javítandó a hónapban',
                        }
                      : active.kind === 'maint'
                        ? {
                            kicker: `Karbantartás · hibabejelentés · ${active.n}/${active.of}`,
                            title: active.item.statusLabel,
                          }
                        : active.kind === 'exec'
                          ? {
                              kicker:
                                'Vezetői összefoglaló · ' + (executive ? monthName(executive.from.slice(0, 7)) : ''),
                              title:
                                active.page === 'trend' && executive
                                  ? 'Karszám és darabszám · ' + executive.to.slice(0, 4)
                                  : execTitle(active.page) + (active.machine ? ' · ' + active.machine.machine : ''),
                            }
                          : { kicker: 'Teljesítmény', title: active.title };

  return (
    <div className={'tv2' + (controls ? ' show-controls' : '')} ref={main} onMouseMove={wake} onClick={wake}>
      <header className="tv2-head">
        <img src="/rotatech-logo.png" alt="HD-Rotatech" />
        <div className="tv2-title">
          <span>{heading.kicker}</span>
          {heading.title && <h1>{heading.title}</h1>}
        </div>
        <div className="tv2-clock">
          <strong>
            {now.toLocaleTimeString('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' })}
          </strong>
          <span>
            {now.toLocaleDateString('hu-HU', {
              timeZone: 'Europe/Budapest',
              month: 'long',
              day: 'numeric',
              weekday: 'long',
            })}
          </span>
        </div>
      </header>
      <div className="tv2-progress" aria-hidden="true">
        {slides.length > 1 && !paused && (
          <i key={active?.key + ':' + index} style={{ animationDuration: seconds + 's' }} />
        )}
      </div>
      {stale && (
        <div className="tv2-stale" role="status">
          {error || 'A frissítés késik.'} {last ? 'A legutóbbi adat látható.' : ''}
        </div>
      )}
      <div className="tv2-stage">
        {active?.kind === 'item' ? (
          <ItemSlide item={active.item} />
        ) : active?.kind === 'meo' ? (
          <MeoItemSlide item={active.item} photos={photos} />
        ) : active?.kind === 'safety' ? (
          <SafetySlide s={active.safety} />
        ) : active?.kind === 'celebrate' ? (
          <CelebrationSlide c={active.c} photos={photos} />
        ) : active?.kind === 'meo-daily' ? (
          <MeoDailySlide s={active.stats} />
        ) : active?.kind === 'meo-board' ? (
          <MeoBoardSlide b={active.board} photos={photos} />
        ) : active?.kind === 'meo-stats' ? (
          <MeoStatsSlide s={active.stats} photos={photos} />
        ) : active?.kind === 'maint' ? (
          <MaintSlide m={active.item} />
        ) : active?.kind === 'tools' ? (
          <FitStage k={active.key}>
            <ToolChangeSlide list={active.list} />
          </FitStage>
        ) : active?.kind === 'exec' && executive ? (
          <FitStage k={active.key}>
            <ExecSlide page={active.page} r={executive} m={active.machine} />
          </FitStage>
        ) : active && active.kind !== 'release' ? (
          report && (
            <FitStage k={active.key}>
              <PerformanceSlideView slide={active as PerformanceSlide} report={report} photos={photos} />
            </FitStage>
          )
        ) : current ? (
          <FitStage k={current.key}>
            <ReleaseBoard screen={current} photos={photos} images={planImages} />
          </FitStage>
        ) : (
          <main className="tv2-empty">
            <h2>{busy ? 'Betöltés…' : 'Nincs megjeleníthető tartalom erre a hétre'}</h2>
            {!busy && (
              <p>
                A terveket a szerkesztőben a „Kiadás” gomb küldi a TV-re, vagy az Üzemi TV menüben a „Nem kiadott terv
                is” csempe bekapcsolásával a szerkesztés alatti terv is megjelenik. Kiírást ugyanott lehet felvenni.
              </p>
            )}
          </main>
        )}
      </div>
      <footer className="tv2-foot">
        <span className={stale ? 'tv2-dot off' : 'tv2-dot on'}>{stale ? 'Frissítésre vár' : 'Élő'}</span>
        <div className="tv2-dots" aria-label="Diák">
          {slides.length > 1 &&
            slides.length <= 24 &&
            slides.map((s, i) => <i key={s.key} className={i === index % slides.length ? 'on' : ''} />)}
          {slides.length > 24 && (
            <strong>
              {(index % slides.length) + 1} / {slides.length}
            </strong>
          )}
        </div>
        <span className="tv2-legend">
          {current
            ? current.snapshot.kind === 'shifts'
              ? '■ szabadság  ■ áthelyezve'
              : '■ szerszámcsere'
            : `${week.slice(5).replace('-', '.')} – ${weekDays(week)[6].slice(5).replace('-', '.')}`}
        </span>
      </footer>
      <nav className="tv2-controls" aria-label="TV vezérlés">
        <a href="/" title="Vissza az alkalmazásba">
          <ArrowLeft size={16} />
        </a>
        <button
          aria-label="Előző dia"
          disabled={slides.length < 2}
          onClick={() => setIndex(i => (i - 1 + slides.length) % slides.length)}
        >
          <ChevronLeft size={18} />
        </button>
        <button aria-label={paused ? 'Lapozás indítása' : 'Szünet'} onClick={() => setPaused(p => !p)}>
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
        <button
          aria-label="Következő dia"
          disabled={slides.length < 2}
          onClick={() => setIndex(i => (i + 1) % slides.length)}
        >
          <ChevronRight size={18} />
        </button>
        <span className="tv2-sep" />
        {(
          [
            ['both', 'Minden'],
            ['plan', 'Öntésterv'],
            ['shifts', 'Műszak'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            className={mode === k ? 'on' : ''}
            onClick={() => {
              setMode(k);
              setIndex(0);
            }}
          >
            {l}
          </button>
        ))}
        <span className="tv2-sep" />
        <button
          className={follow ? 'on' : ''}
          onClick={() => {
            setFollow(true);
            setWeek(monday(today()));
          }}
        >
          Ez a hét
        </button>
        <button className={!follow ? 'on' : ''} onClick={() => chooseWeek(dateAdd(monday(today()), 7))}>
          Jövő hét
        </button>
        <span className="tv2-sep" />
        {[10, 20, 30, 60].map(n => (
          <button key={n} className={seconds === n ? 'on' : ''} onClick={() => setSeconds(n)}>
            {n} mp
          </button>
        ))}
        <span className="tv2-sep" />
        <button aria-label="Frissítés" onClick={() => refreshRef.current?.()}>
          <RefreshCw size={16} />
        </button>
        <button
          aria-label="Teljes képernyő"
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await main.current?.requestFullscreen();
            } catch {
              /* F11-gyel is bekapcsolható */
            }
          }}
        >
          <Maximize size={16} />
        </button>
      </nav>
    </div>
  );
}

function execTitle(page: ExecPage) {
  return {
    kpi: 'Az előző hónap számokban',
    trend: 'Karszám és darabszám · 13 hónap',
    efficiency: 'Hatékonyság és gépek',
    top: 'Top termékek',
    people: 'Kollégák teljesítménye',
    forecast: 'Előrejelzés',
  }[page];
}

function ToolChangeSlide({ list }: { list: ToolChange[] }) {
  return (
    <section className="tv2-tools">
      {list.map(t => (
        <article key={t.id} className={'tv2-tool' + (t.done ? ' done' : '') + (t.date === today() ? ' today' : '')}>
          <div className="tv2-tool-day">
            <strong>{dayLabel(t.date, true)}</strong>
            <span>{t.date.slice(5).replace('-', '.')}</span>
          </div>
          <div className="tv2-tool-arm">{t.arm}</div>
          <div className="tv2-tool-main">
            <h3>{t.product}</h3>
            <p>{[t.mold, t.side].filter(Boolean).join(' · ')}</p>
            {t.note && <p className="tv-note">{t.note}</p>}
          </div>
          <div className="tv2-tool-state">{t.done ? 'Előkészítve' : t.prep ? t.prep : 'Előkészítendő'}</div>
        </article>
      ))}
    </section>
  );
}

function ItemSlide({ item }: { item: TvItem }) {
  if (item.kind === 'image')
    return (
      <figure className="tv2-image">
        <img src={'/api/tv/image?key=' + encodeURIComponent(item.imageKey ?? '')} alt={item.title} />
        {item.text && <figcaption>{item.text}</figcaption>}
      </figure>
    );
  return (
    <section className={'tv2-announce tone-' + item.tone}>
      <h2>{item.title}</h2>
      {item.text && <p>{item.text}</p>}
    </section>
  );
}

function Delta({ v, label }: { v: number | null; label: string }) {
  if (v === null) return null;
  const up = v >= 0;
  return (
    <span className={'tv2-delta ' + (up ? 'up' : 'down')}>
      {up ? <ArrowUpRight /> : <ArrowDownRight />}
      {up ? '+' : ''}
      {nf(v, 1)}% <em>{label}</em>
    </span>
  );
}

function ExecSlide({ page, r, m }: { page: ExecPage; r: ExecutiveReport; m?: TvMachineExec }) {
  if (page === 'kpi') {
    const kpis = r.kpis.filter(k => k.key !== 'changes' && k.value !== null).slice(0, 4);
    return (
      <section className="tv2-exec">
        <div className="tv2-kpis" style={{ gridTemplateColumns: `repeat(${kpis.length}, minmax(0,1fr))` }}>
          {kpis.map(k => (
            <div key={k.key} className="tv2-kpi">
              <span>{k.label}</span>
              <strong>{nf(k.value!)}</strong>
              <small>{k.unit}</small>
              <Delta v={r.previous.comparable ? k.previousPercent : null} label="előző hónap" />
            </div>
          ))}
        </div>
        <ul className="tv2-insights">
          {r.insights.slice(1, 4).map(t => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
    );
  }
  if (page === 'trend') {
    // csak az aktuális év hónapjai, nagy számokkal és hónapnevekkel
    const year = r.to.slice(0, 4),
      months = r.trend.filter(mm => mm.month.startsWith(year));
    return (
      <section className="tv2-exec">
        <div className="tv2-trend tv2-trend-year">
          {(
            [
              ['loads', 'Karszám'],
              ['products', 'Leöntött darab'],
            ] as const
          ).map(([key, label]) => {
            const max = Math.max(1, ...months.map(mm => mm[key] ?? 0));
            return (
              <div key={key} className="tv2-trend-row">
                <h3>{label}</h3>
                <div className="tv2-bars">
                  {months.map(mm => (
                    <div key={mm.month} className={'tv2-bar' + (mm.partial ? ' partial' : '')}>
                      <b>{mm[key] === null ? '' : nf(mm[key]!)}</b>
                      <i style={{ height: ((mm[key] ?? 0) / max) * 100 + '%' }} />
                      <span>{MONTHS[Number(mm.month.slice(5, 7)) - 1].slice(0, 3)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }
  if (page === 'efficiency' && m) {
    const loads = m.kpis.find(k => k.key === 'loads'),
      products = m.kpis.find(k => k.key === 'products');
    const tiles = [
      ...(loads?.value != null ? [{ key: 'l', label: 'Karszám', value: loads.value, unit: 'alkalom', d: 0 }] : []),
      ...(products?.value != null
        ? [{ key: 'p', label: 'Leöntött darab', value: products.value, unit: 'db', d: 0 }]
        : []),
      ...m.ratios
        .filter(x => x.value !== null)
        .map(x => ({ key: x.key, label: x.label, value: x.value!, unit: x.unit, d: x.value! < 10 ? 2 : 1 })),
    ].slice(0, 6);
    return (
      <section className="tv2-exec">
        <div
          className="tv2-kpis tv2-kpis-grid"
          style={{ gridTemplateColumns: `repeat(${tiles.length > 4 ? 3 : Math.min(2, tiles.length)}, minmax(0,1fr))` }}
        >
          {tiles.map(x => (
            <div key={x.key} className="tv2-kpi">
              <span>{x.label}</span>
              <strong>{nf(x.value, x.d)}</strong>
              <small>{x.unit}</small>
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (page === 'people' && m) {
    const list = m.people.slice(0, 8),
      max = list[0]?.products || 1;
    return (
      <section className="tv2-exec">
        <div className="tv2-top">
          {list.map((p, i) => (
            <div key={p.name} className="tv2-top-row">
              <b>{i + 1}.</b>
              <span className="tv2-top-name">{p.name}</span>
              <span className="tv2-top-bar">
                <i style={{ width: (p.products / max) * 100 + '%' }} />
              </span>
              <strong>{nf(p.products)} db</strong>
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (page === 'top') {
    const top = r.topProducts.slice(0, 6),
      max = top[0]?.qty ?? 1;
    return (
      <section className="tv2-exec">
        <div className="tv2-top">
          {top.map(p => (
            <div key={p.name} className="tv2-top-row">
              <b>{p.rank}.</b>
              <span className="tv2-top-name">{p.name}</span>
              <span className="tv2-top-bar">
                <i style={{ width: (p.qty / max) * 100 + '%' }} />
              </span>
              <strong>{nf(p.qty)} db</strong>
            </div>
          ))}
          {!top.length && <p className="tv2-muted">Nincs termékenkénti adat.</p>}
        </div>
      </section>
    );
  }
  const series = (m?.forecast ?? r.forecast).filter(f => f.ready && f.key !== 'kg');
  return (
    <section className="tv2-exec">
      <div className="tv2-forecast">
        {series.map(f => (
          <div key={f.key} className="tv2-fc">
            <h3>{f.label}</h3>
            <div className="tv2-fc-months">
              {f.points.slice(0, 3).map(p => (
                <div key={p.month}>
                  <span>{monthName(p.month)}</span>
                  <strong>≈ {p.expected === null ? '—' : nf(p.expected)}</strong>
                  {p.low !== null && p.high !== null && (
                    <small>
                      {nf(p.low)} – {nf(p.high)} {f.unit}
                    </small>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {!series.length && <p className="tv2-muted">Az előrejelzéshez legalább 12 lezárt hónap kell.</p>}
      </div>
    </section>
  );
}

/** Öntésterv / műszakbeosztás nagy csempékkel: sorok = öntőkar-szerszámhely vagy műszakhely, oszlopok = napok. */
function ReleaseBoard({
  screen,
  photos,
  images,
}: {
  screen: ReturnType<typeof screensFor>[number];
  photos: EmployeePhotos;
  images: Record<string, string>;
}) {
  const plan = screen.snapshot.kind === 'plan';
  return (
    <main className={'tvb ' + (plan ? 'tvb-plan' : 'tvb-shifts')}>
      <div
        className="tvb-grid"
        style={{
          gridTemplateColumns: `minmax(150px, 13vw) repeat(${screen.dates.length}, minmax(0, 1fr))`,
          gridTemplateRows: `auto repeat(${screen.rows.length}, minmax(0, 1fr))`,
        }}
      >
        <div className="tvb-corner">{plan ? 'Öntőkar' : 'Műszakhely'}</div>
        {screen.dates.map(d => (
          <div key={d} className={'tvb-day' + (d === today() ? ' today' : '')}>
            <strong>{dayLabel(d, true)}</strong>
            <span>{d.slice(5).replace('-', '.')}</span>
            {screen.snapshot.calendarLabels?.[d] && <em>{screen.snapshot.calendarLabels[d]}</em>}
          </div>
        ))}
        {screen.rows.map((row, i) => (
          <Fragment key={row.label + (row.sub ?? '') + i}>
            <div
              className="tvb-label"
              style={row.station ? { borderLeftColor: stationColor(row.station).color } : undefined}
            >
              <strong>{row.label}</strong>
              {row.sub && <span>{row.sub}</span>}
            </div>
            {row.cells.map((cells, j) => (
              <div
                key={j}
                className={
                  'tvb-cell' + (screen.dates[j] === today() ? ' today' : '') + (cells.length > 1 ? ' split' : '')
                }
              >
                {cells.length ? (
                  cells.map(c => (
                    <article
                      key={c.id}
                      className={
                        'tvb-tile' +
                        (c.change ? ' change' : '') +
                        (c.leave ? ' leave' : '') +
                        (c.moved ? ' moved' : '') +
                        (cells.length > 1 ? ' half' : '')
                      }
                    >
                      {plan ? (
                        images[c.id] && <img src={'/api/catalog/file?key=' + encodeURIComponent(images[c.id])} alt="" />
                      ) : (
                        <EmployeeAvatar name={c.title} photos={photos} />
                      )}
                      <div className="tvb-text">
                        {c.change && <b className="tvb-badge">Szerszámcsere</b>}
                        {c.stacked && (
                          <b className="tvb-badge stacked">{c.half === 'a' ? '1. szerszám' : '2. szerszám'}</b>
                        )}
                        <h3>{plan ? c.title.replace(/^\s*test\s+/i, '') : c.title}</h3>
                        {c.detail && <p>{c.detail}</p>}
                      </div>
                    </article>
                  ))
                ) : (
                  <span className="tvb-empty">—</span>
                )}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </main>
  );
}
