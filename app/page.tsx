'use client';
import { plannerSlotChoices } from '../lib/planner-slots';
import { copyPlanWeek } from '../lib/planner-copy';
import { setEmployeeProfile, jobRoles } from '../lib/employee-profiles';
import MaterialStockCard from './material-stock-card';
import HeaderHints from './header-hints';
import WorkforceCards from './workforce-cards';
import TeamNormOverview from './team-norm-overview';
import FinishingOverview from './finishing-overview';
import TodayStaffView from './today-staff';
import TeamPerformance from './team-performance';
import ApprovedCastingList from './approved-casting-list';
import { castingDemandResults, castingListFor } from '../lib/casting-list';
import { defaultDailyQty } from '../lib/arm-rank';
import { setDemandMapping, type DemandRow } from '../lib/orders';
import { planDayTargets, savePlanDays } from '../lib/planner-days';
import PlanDayPicker from './plan-day-picker';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  movePlan,
  setPlanChange,
  setPlanQuantity,
  clearPlanWeek,
  clearPlanScope,
  plansInClearScope,
  type PlanClearScope,
} from '../lib/planner-actions';
import { planRows, stabilizeRows, rowKey, minimumPlanRows } from '../lib/planner-rows';
import ClearWeekDialog from './clear-week-dialog';
import { weekendDays, plannerDates, dayLabel, weekdayIndex } from '../lib/planner-calendar';
import PlanQuantity from './plan-quantity';
import PlanHoverCard, { PlanThumb } from './plan-hover-card';
import { isCastingRecord } from '../lib/plan-align';
import { syncPlansWithProduction } from '../lib/plan-sync';
import ReleasePanel, { ReleaseSettings } from './release-panel';
import ProductPicker from './product-picker';
import { catalogItems } from '../lib/catalog';
import ImportSuccess from './import-success';
import ImportRevokeDialog from './import-revoke-dialog';
import { revokeImportedFile } from '../lib/import-revocation';
import { importProductionFile } from '../lib/production-import';
import { preparationTasks } from '../lib/preparation';
import { managementTotal } from '../lib/management-report';
import EmployeeOverview from './employee-overview';
import OverviewSection from './overview-section';
import OperationsOverview from './operations-overview';
import type { EmployeeTarget } from '../lib/targets';
import { activeEmployees, addEmployee, archiveEmployee } from '../lib/employee-directory';
import { employeeKey, type EmployeePhotos } from '../lib/employees';
import { mergeActuals, productionTotal, type HistoryData } from '../lib/report';
import {
  UsersRound,
  ClipboardList,
  Timer,
  ToolCase,
  FileInput,
  ChartNoAxesCombined,
  ShieldCheck,
  MonitorPlay,
  Database,
  LayoutDashboard,
  CalendarDays,
  Users,
  Wrench,
  Upload,
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
  ArrowUpRight,
  Download,
  Printer,
  X,
  Copy,
  Factory,
  FileCheck2,
  History,
  RefreshCw,
  Trash2,
  ArrowRight,
  AlertTriangle,
  PackageOpen,
  Warehouse,
  LayoutGrid,
  ListChecks,
  Package,
  ScanLine,
  Siren,
  Hammer,
  TrendingUp,
  Presentation,
  Puzzle,
  UserRound,
  Repeat,
  Layers,
  Network,
  Mail,
  DatabaseBackup,
  MonitorSmartphone,
  ScanSearch,
  Send,
} from 'lucide-react';
import { usePresence } from './use-presence';
import { normFulfilment } from '../lib/production-teams';
import { reportViews, type ReportView } from '../lib/report-views';
const reportIcons: Record<ReportView, SubTile['Icon']> = {
  overview: LayoutDashboard,
  production: Factory,
  quality: ShieldCheck,
  people: UserRound,
  market: TrendingUp,
  presentation: Presentation,
};
import SubTiles, { type SubTile } from './sub-tiles';
import ThemePicker from './theme-picker';
import InfoDot from './info-dot';
import Choice, { machineOptions } from './choice';
import {
  castingListFromFile,
  catalogFromFile,
  importLabel,
  materialFromFile,
  statisticsFromFile,
  type ImportKind,
} from '../lib/import-actions';
import { desktop } from '../lib/desktop';
import type { ToolStorageView } from './tool-storage';
import { budapestToday, arms, State, Plan, dateAdd, monday, weekDays, hu } from '../lib/model';
// Fülenkénti lusta betöltés: a ritkábban használt nézetek kódja csak az első megnyitáskor töltődik le,
// így az első oldalbetöltés (Áttekintés) kisebb és gyorsabb.
const MaterialStockManager = lazy(() => import('./material-stock-manager'));
const TeamManager = lazy(() => import('./team-manager'));
const QualityManager = lazy(() => import('./quality-manager'));
const QualityTasksDesk = lazy(() => import('./quality-tasks-desk'));
const TvSettingsPanel = lazy(() => import('./tv-settings'));
const ShiftPlanner = lazy(() => import('./shift-planner'));
const StockImport = lazy(() => import('./statistics-imports'));
const BacklogImport = lazy(() => import('./backlog-import'));
const CatalogManager = lazy(() => import('./catalog-manager'));
const ProductLookup = lazy(() => import('./product-lookup'));
const ToolStorageManager = lazy(() => import('./tool-storage'));
const MonthlyReport = lazy(() => import('./monthly-report'));
const MaterialImport = lazy(() => import('./material-import'));
const ImportHub = lazy(() => import('./import-hub'));
const PreparationPanel = lazy(() => import('./preparation-panel'));
const EmployeePhotosManager = lazy(() => import('./employee-photos'));
const JobRoles = lazy(() => import('./job-roles'));
const ShiftGroupManager = lazy(() => import('./shift-group-manager'));
const OrganizationChart = lazy(() => import('./organization-chart'));
const SeniorityList = lazy(() => import('./seniority-list'));
const StockList = lazy(() => import('./stock-list'));
const WmsDesk = lazy(() => import('./wms-desk'));
const LeadDesk = lazy(() => import('./lead-desk'));
const AbsenceCalendar = lazy(() => import('./absence-calendar'));
const ActiveUsers = lazy(() => import('./active-users'));
const RecipeDesk = lazy(() => import('./recipe-desk'));
const MeoDesk = lazy(() => import('./meo-desk'));
const MaintenanceBoard = lazy(() => import('./field-boards').then(m => ({ default: m.MaintenanceBoard })));
// Főmenü: területenként egy menüpont; a terület részei az oldal tetején, almenü-csempéken.
const tabs = [
  ['overview', 'Áttekintés', LayoutDashboard],
  ['users', 'Aktív felhasználók', MonitorSmartphone],
  ['planner', 'Öntéstervező', CalendarDays],
  ['shifts', 'Műszak és személyzet', UsersRound],
  ['lead', 'Műszakvezetés', ClipboardList],
  ['quality', 'Minőségügy', ShieldCheck],
  ['maintenance', 'Karbantartás', ToolCase],
  ['stock', 'Raktár', Package],
  ['tool-storage', 'Szerszámok', Warehouse],
  ['report', 'Kimutatások', ChartNoAxesCombined],
  ['tv-settings', 'Üzemi TV', MonitorPlay],
  ['import', 'Adatimport', FileInput],
  ['settings', 'Törzsadatok', Database],
] as const;
type TabKey = (typeof tabs)[number][0];
// Az oldalsáv csoportjai; a ritkán használt beállítások alapból össze vannak csukva.
// Bal menü: hat főmenü, alattuk az almenük. A minőségügy, a raktár és a karbantartás almenüi közvetlenül itt vannak
// (az oldalon nincs külön fülsoruk); a többi menüpont almenüi az oldal tetején, fülsávon.
type NavItem = { tab: TabKey; sub?: string; label: string; Icon: typeof LayoutDashboard };
const navGroups: { label: string; items: NavItem[]; collapsible?: boolean }[] = [
  {
    label: 'Termelés',
    items: [
      { tab: 'overview', label: 'Áttekintés', Icon: LayoutDashboard },
      { tab: 'users', label: 'Aktív felhasználók', Icon: MonitorSmartphone },
      { tab: 'planner', label: 'Öntéstervező', Icon: CalendarDays },
      { tab: 'shifts', label: 'Műszak és személyzet', Icon: UsersRound },
      { tab: 'lead', label: 'Műszakvezetés', Icon: ClipboardList },
    ],
  },
  {
    label: 'Minőségügy',
    items: [
      { tab: 'quality', sub: 'meo', label: 'MEO-ellenőrzés', Icon: ScanLine },
      { tab: 'quality', sub: 'recipe', label: 'Receptúra-ellenőrzés', Icon: Timer },
      { tab: 'quality', sub: 'tasks', label: 'Feladatok', Icon: ListChecks },
      { tab: 'quality', sub: 'log', label: 'Hibanapló', Icon: ShieldCheck },
    ],
  },
  {
    label: 'Raktár',
    items: [
      { tab: 'stock', sub: 'warehouse', label: 'Raktár (PDA)', Icon: Layers },
      { tab: 'stock', sub: 'products', label: 'Termékkészlet', Icon: Package },
      { tab: 'stock', sub: 'material', label: 'Alapanyag', Icon: PackageOpen },
      { tab: 'stock', sub: 'lookup', label: 'Terméklekérdezés', Icon: ScanSearch },
      { tab: 'tool-storage', label: 'Szerszámok', Icon: Warehouse },
    ],
  },
  {
    label: 'Karbantartás',
    items: [
      { tab: 'maintenance', sub: 'tasks', label: 'Feladatok', Icon: Siren },
      { tab: 'maintenance', sub: 'prep', label: 'Forma-előkészítés', Icon: ToolCase },
    ],
  },
  {
    label: 'Statisztikák',
    items: [
      { tab: 'report', label: 'Kimutatások', Icon: ChartNoAxesCombined },
      { tab: 'tv-settings', label: 'Üzemi TV', Icon: MonitorPlay },
    ],
  },
  {
    label: 'Beállítások',
    collapsible: true,
    items: [
      { tab: 'import', label: 'Adatimport', Icon: FileInput },
      { tab: 'settings', label: 'Törzsadatok', Icon: Database },
    ],
  },
];
/** Ezeknek a menüpontoknak az almenüje a bal menüben van, ezért az oldalon nem kell fülsáv. */
const sideSubs: TabKey[] = ['quality', 'maintenance', 'stock'];
const tabHelp: Record<TabKey, string> = {
  users: 'Ki van most belépve, melyik részt használja, mikor lépett be; a munkamenet itt meg is szüntethető.',
  overview: 'A hónap termelése egy helyen: leöntött termék, tervteljesítés, kemence, szerszámcsere és alapanyag.',
  planner: 'Heti öntésterv gépenként és öntőkaronként. Kiadás után a TV-n és PDF-ben is megjelenik.',
  shifts: 'Heti műszakbeosztás, a kollégák, a csapatok és a napi teljesítmény.',
  lead: 'A műszakvezető PDA-s rögzítései: műszakátadás, jelenlét, öntéstervi visszajelzés, munkalapkérés, szabadság.',
  quality: 'MEO-ellenőrzések a telefonról és a kézi hibanapló.',
  maintenance: 'Karbantartási feladatok és a kiadott öntéstervhez tartozó forma-előkészítés.',
  stock: 'Termékkészlet és alapanyagkészlet.',
  'tool-storage': 'Öntő-, forma- és kéziszerszámok: tárhelyek, adatlapok, összeállítás és mozgásnapló.',
  report: 'Kimutatások gépre, kollégákra, minőségre és piacra, választható időszakra; prezentáció.',
  'tv-settings': 'Mi jelenjen meg az üzemi TV-n, és milyen gyakran váltson.',
  import: 'Excel-adatok betöltése kézzel vagy figyelt mappából.',
  settings: 'Termékek, gépek, kiadási címzettek, adatmentés és módosítási napló.',
};
// Almenük alapértéke területenként.
const defaultSubs: Partial<Record<TabKey, string>> = {
  shifts: 'roster',
  quality: 'meo',
  maintenance: 'tasks',
  stock: 'products',
  'tool-storage': 'map',
  report: 'overview',
  settings: 'products',
};

const uid = () => crypto.randomUUID();
const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
const today = budapestToday;
const download = (name: string, body: string, type = 'application/json') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export default function Home() {
  const armCopyLock = useRef(false);
  const issuePlan = useRef<(() => void) | null>(null); // a terv feletti Kiadás gomb a ReleasePanel kiadását indítja
  // Automatikus import (asztali program): a figyelt mappába érkező fájlokat itt dolgozzuk fel.
  const dataRef = useRef<State | null>(null),
    busyRef = useRef(false),
    runImportRef = useRef<(kind: ImportKind, file: File) => Promise<string>>(async () => {
      throw Error('A program még töltődik.');
    });
  // bal menü: témánként összecsukható; a beállítás a böngészőben megmarad
  const [navCollapsed, setNavCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('hd-nav-collapsed') ?? '{}') as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  const toggleNav = (label: string, open: boolean) =>
    setNavCollapsed(c => {
      const next = { ...c, [label]: open };
      try {
        localStorage.setItem('hd-nav-collapsed', JSON.stringify(next));
      } catch {
        // privát ablak: csak erre a megnyitásra
      }
      return next;
    });
  // a bejelentkezett felhasználó neve (szerver-üzemmód)
  const [me, setMe] = useState<string | null>(null),
    [version, setVersion] = useState('');
  // a futó szerver verziója (csak a központi gépen van ilyen végpont)
  useEffect(() => {
    fetch('/_hd/verzio')
      .then(r => (r.ok ? (r.json() as Promise<{ version?: string }>) : null))
      .then(j => j?.version && setVersion(j.version))
      .catch(() => {});
  }, []);
  useEffect(() => {
    fetch('/api/me')
      .then(r => (r.ok ? (r.json() as Promise<{ name?: string | null }>) : null))
      .then(j => setMe(j?.name ?? null))
      .catch(() => {});
  }, []);
  // területenként a kiválasztott almenü (pl. Minőség → MEO-ellenőrzés / Hibanapló)
  const [subs, setSubs] = useState<Partial<Record<TabKey, string>>>(defaultSubs);
  const setSub = (key: TabKey, value: string) => setSubs(s => ({ ...s, [key]: value }));
  const [importKind, setImportKind] = useState<ImportKind | null>(null);
  const openImport = (kind: ImportKind) => {
    setImportKind(kind);
    setTab('import');
    window.scrollTo({ top: 0 });
  };
  const openTab = (key: TabKey, sub?: string) => {
    if (sub) setSub(key, sub);
    setTab(key);
    window.scrollTo({ top: 0 });
  };
  const productionFileInput = useRef<HTMLInputElement>(null);
  const productionImportLock = useRef(false);
  const [productionReading, setProductionReading] = useState(false);
  const [productionSuccess, setProductionSuccess] = useState('');
  const [productionSuccessTitle, setProductionSuccessTitle] = useState('Sikeres importálás');
  const [revokeProductionId, setRevokeProductionId] = useState<string | null>(null),
    [revokeProductionError, setRevokeProductionError] = useState('');
  const revokeProductionLock = useRef(false);
  function chooseProductionFile() {
    productionFileInput.current?.click();
  }

  const [demandDragKey, setDemandDragKey] = useState<string | null>(null),
    [planningDemandKey, setPlanningDemandKey] = useState<string | null>(null);
  const [prepSyncError, setPrepSyncError] = useState('');
  const [selectedPlanDays, setSelectedPlanDays] = useState<string[]>([]);
  const [deleteScope, setDeleteScope] = useState<PlanClearScope | null>(null);
  const [deleteWeek, setDeleteWeek] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null),
    [dropCell, setDropCell] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [photos, setPhotos] = useState<EmployeePhotos>({}),
    [employeeNames, setEmployeeNames] = useState<string[]>([]),
    [photoError, setPhotoError] = useState('');
  const [data, setData] = useState<State | null>(null),
    [rev, setRev] = useState(0),
    [tab, setTab] = useState<TabKey>('overview'),
    [week, setWeek] = useState(monday(today())),
    [machine, setMachine] = useState('Mind'),
    [month, setMonth] = useState('2026-11'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [modal, setModal] = useState<'plan' | null>(null),
    [plan, setPlan] = useState<Plan | null>(null),
    [importError, setImportError] = useState('');
  // Az utolsó, szerverrel egyező állapot és revíziója: ehhez képest küldjük mentéskor csak a megváltozott részeket.
  const baseRef = useRef<{ state: State; revision: number } | null>(null);
  usePresence(
    navGroups.flatMap(g => g.items).find(i => i.tab === tab && (!i.sub || i.sub === subs[tab]))?.label ??
      tabs.find(t => t[0] === tab)?.[1] ??
      tab,
  );
  async function load() {
    await reloadState();
  }
  async function reloadState(): Promise<State | null> {
    setError('');
    try {
      const r = await fetch('/api/state');
      const j = (await r.json()) as { state: State; revision: number; error?: string };
      if (!r.ok) throw Error(j.error || 'A művelet nem sikerült.');
      setData(j.state);
      setRev(j.revision);
      baseRef.current = { state: j.state, revision: j.revision };
      return j.state;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }
  // A történeti adat külön, a böngésző által ETag-gel gyorsítótárazott kérésben érkezik; nem lassítja az állapot betöltését.
  async function loadHistory() {
    try {
      const r = await fetch('/api/history');
      const j = (await r.json()) as { history?: HistoryData; error?: string };
      if (!r.ok || !j.history) throw Error(j.error || 'A történeti termelési adatok nem tölthetők be.');
      setHistory(j.history);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    load();
    loadHistory();
    fetch('/api/employees/photos')
      .then(async r => {
        const j = (await r.json()) as { photos: EmployeePhotos; employees: string[]; error?: string };
        if (!r.ok) throw Error(j.error || 'A képek listája nem tölthető be.');
        setPhotos(j.photos);
        setEmployeeNames(j.employees);
      })
      .catch(e => setPhotoError((e as Error).message));
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  dataRef.current = data;
  busyRef.current = busy;
  const loaded = !!data;
  useEffect(() => {
    const api = desktop()?.autoImport;
    if (!api || !loaded) return;
    return api.onFile(async job => {
      // ha éppen mentés fut, megvárjuk (legfeljebb 1 percig)
      for (let i = 0; i < 120 && busyRef.current; i++) await new Promise(r => setTimeout(r, 500));
      try {
        const message = await runImportRef.current(
          job.kind,
          new File([job.data], job.name, job.mtime ? { lastModified: job.mtime } : undefined),
        );
        api.report(job.id, { ok: true, message });
        setToast(`Automatikus import · ${importLabel(job.kind)} · ${message}`);
      } catch (e) {
        api.report(job.id, { ok: false, message: (e as Error).message });
        setError(`Automatikus import sikertelen (${job.name}): ${(e as Error).message}`);
      }
    });
  }, [loaded]);
  async function save(next: State, message: string, expectedRevision = rev, onFailure?: (message: string) => void) {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      // Részleges mentés: ha a kiinduló állapot revíziója egyezik, csak a megváltozott felső szintű részeket küldjük (pl. csak a terveket),
      // és a válaszban is csak a változott részek érkeznek vissza. Eltérő revíziónál a korábbi teljes mentés fut.
      const base = baseRef.current;
      const partial = !!base && base.revision === expectedRevision;
      let body: string;
      if (partial) {
        const diff: Record<string, unknown> = {};
        for (const k of Object.keys(next) as (keyof State)[])
          if (next[k] !== undefined && next[k] !== base!.state[k]) diff[k] = next[k];
        body = JSON.stringify({ patch: true, state: diff, revision: expectedRevision, message });
      } else body = JSON.stringify({ state: next, revision: expectedRevision, message });
      const r = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
      const j = (await r.json()) as {
        state?: State;
        patch?: Partial<State>;
        append?: { audit?: State['audit']; targetHistory?: NonNullable<State['targetHistory']> };
        revision: number;
        error?: string;
      };
      if (!r.ok) throw Error(j.error || 'A művelet nem sikerült.');
      const saved: State =
        j.patch && partial
          ? {
              ...base!.state,
              ...j.patch,
              audit: [...base!.state.audit, ...(j.append?.audit ?? [])].slice(-2000),
              targetHistory: [...(base!.state.targetHistory ?? []), ...(j.append?.targetHistory ?? [])].slice(-2000),
            }
          : j.state!;
      setData(saved);
      setRev(j.revision);
      baseRef.current = { state: saved, revision: j.revision };
      setToast('Mentve · ' + message);
      return true;
    } catch (e) {
      const message = (e as Error).message;
      if (onFailure) onFailure(message);
      else setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  // Változásfigyelés: 30 másodpercenként csak a kis revízióbélyeget kérjük le; a teljes állapot csak tényleges változáskor töltődik újra.
  const revRef = useRef(0),
    syncStamp = useRef<string | null>(null);
  useEffect(() => {
    revRef.current = rev;
  }, [rev]);
  useEffect(() => {
    // Tervező, Adatimport és Raktár: a szerver mappás importja (pl. új készletlista) újratöltés nélkül is megjelenik
    if (
      !['planner', 'import', 'stock'].includes(tab) ||
      busy ||
      modal ||
      deleteWeek ||
      deleteScope ||
      dragId ||
      demandDragKey
    )
      return;
    let cancelled = false,
      inFlight = false;
    let controller: AbortController | undefined;
    const blocked = () =>
      document.visibilityState !== 'visible' ||
      !!document.querySelector(
        '.tile-qty.editing,.release-body input:focus,.release-body textarea:focus,.casting-list input:focus,[data-casting-importing="true"],[data-casting-saving="true"]',
      );
    async function refreshPreparation() {
      if (inFlight || blocked()) return;
      inFlight = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 15000);
      try {
        const rr = await fetch('/api/state/revision', { cache: 'no-store', signal: controller.signal });
        const rj = (await rr.json()) as { revision: number; stamp: string; error?: string };
        if (!rr.ok) throw Error(rj.error);
        if (rj.stamp === syncStamp.current && rj.revision === revRef.current) {
          if (!cancelled) setPrepSyncError('');
          return;
        }
        const r = await fetch('/api/state', { cache: 'no-store', signal: controller.signal });
        const j = (await r.json()) as { state: State; revision: number; error?: string };
        if (!r.ok) throw Error(j.error);
        if (!cancelled && !blocked()) {
          setData(j.state);
          setRev(j.revision);
          baseRef.current = { state: j.state, revision: j.revision };
          syncStamp.current = j.revision === rj.revision ? rj.stamp : null;
          setPrepSyncError('');
        }
      } catch {
        if (!cancelled)
          setPrepSyncError(
            'Az előkészítési állapot automatikus frissítése nem sikerült. A korábban betöltött állapot látható.',
          );
      } finally {
        clearTimeout(timeout);
        inFlight = false;
      }
    }
    const timer = setInterval(refreshPreparation, 30000);
    document.addEventListener('visibilitychange', refreshPreparation);
    return () => {
      cancelled = true;
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshPreparation);
    };
  }, [tab, busy, modal, deleteWeek, deleteScope, dragId, demandDragKey]);
  const orderResults = useMemo(
    () => (data && castingListFor(data, week) ? castingDemandResults(data) : []),
    [data, week],
  );
  const [allowPlanOverwrite, setAllowPlanOverwrite] = useState(false);
  // foglalt szerszámhelyen: felülírás, vagy a meglévő mellé egymásra szerelve (két szerszám egy helyen)
  const [stackOnOccupied, setStackOnOccupied] = useState(false);
  const planSlotOptions = useMemo(
    () => (data && plan ? plannerSlotChoices(data, monday(plan.date), selectedPlanDays, plan.id) : []),
    [data, plan, selectedPlanDays],
  );
  const planDayPreview = useMemo(() => {
    if (!data || !plan || !selectedPlanDays.length) return null;
    try {
      return planDayTargets(data, plan, selectedPlanDays);
    } catch {
      return null;
    }
  }, [data, plan, selectedPlanDays]);
  const editorWeekDays =
    plan?.date && /^20\d\d-\d\d-\d\d$/.test(plan.date) && !Number.isNaN(Date.parse(plan.date))
      ? weekDays(monday(plan.date))
      : [];
  const days = weekDays(week);
  const weekend = weekendDays(data ?? {}, week);
  const plannerDays = plannerDates(week, weekend);
  const activeArms = arms.filter(a => machine === 'Mind' || a.machine === machine);
  const weekPlans =
    data?.plans.filter(
      p => days.includes(p.date) && (machine === 'Mind' || arms.find(a => a.id === p.arm)?.machine === machine),
    ) ?? [];
  const allActual = useMemo(() => mergeActuals(history?.records ?? [], data?.imports ?? []), [history, data?.imports]);
  // A teljes történeti idősoron (több tízezer rekord) futó számítások memoizálva: csak a hónap, a gép vagy az adat változásakor futnak újra, nem minden kattintásnál.
  const actual = useMemo(
    () =>
      allActual.filter(
        r => r.date.startsWith(month) && (machine === 'Mind' || arms.find(a => a.id === r.arm)?.machine === machine),
      ),
    [allActual, month, machine],
  );
  const sum = (kind: string) => actual.filter(r => r.kind === kind).reduce((n, r) => n + r.qty, 0);
  const total = sum('Termék');
  const monthTotals = useMemo(() => productionTotal(actual), [actual]);
  const management = useMemo(
    () =>
      managementTotal(
        allActual,
        data?.materialImports ?? [],
        month + '-01',
        new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0, 12)).toISOString().slice(0, 10),
        machine,
      ),
    [allActual, data?.materialImports, month, machine],
  );
  const managementDates = useMemo(
    () => [...allActual.map(r => r.date), ...(data?.materialImports ?? []).flatMap(b => [b.from, b.to])].sort(),
    [allActual, data?.materialImports],
  );
  const loadedDays = useMemo(() => [...new Set(actual.map(r => r.date))].sort(), [actual]);
  const monthlyPlans = useMemo(
    () =>
      data?.plans.filter(
        p => p.date.startsWith(month) && (machine === 'Mind' || arms.find(a => a.id === p.arm)?.machine === machine),
      ) ?? [],
    [data?.plans, month, machine],
  );
  // oldalsáv-jelvény: a folyó és a következő hét még nem előkészített szerszámcseréi (nem a nézett hét)
  const openPrepCount = useMemo(() => {
    if (!data) return 0;
    const thisWeek = monday(today());
    return [thisWeek, dateAdd(thisWeek, 7)].reduce(
      (n, w) => n + preparationTasks(data, w).filter(p => p.prep !== 'Előkészítve').length,
      0,
    );
  }, [data]);
  const planned = monthlyPlans.reduce((n, p) => n + (p.qty ?? 0), 0);
  const completePlan = monthlyPlans.length > 0 && monthlyPlans.every(p => p.qty !== null);
  // Tervteljesítés: kemencébe küldött kar a napi normához (délelőtti + délutáni műszaknorma) képest
  const normMonth = useMemo(() => (data ? normFulfilment(data, actual, machine) : null), [data, actual, machine]);
  function openPlan(date = days[0], arm = '', p?: Plan, row?: number) {
    setStackOnOccupied(false);
    setAllowPlanOverwrite(false);
    setPlanningDemandKey(null);
    setSelectedPlanDays([p?.date ?? date]);
    setError('');
    const layout = planRows(data?.plans ?? [], weekDays(monday(date)), arm);
    const next = row ?? 0;
    const draft: Plan = p
      ? { ...p, qty: p.qty ?? 7, row: layout.positions.get(p.id) ?? p.row }
      : {
          id: uid(),
          row: next,
          date,
          arm,
          side: '1. oldal',
          product: '',
          mold: '',
          qty: 7,
          change: false,
          note: '',
          prep: 'Előkészítendő',
          done: false,
        };
    setPlan(draft);
    setModal('plan');
    return draft;
  }
  function beginDemandPlan(row: DemandRow, date?: string, arm = '', slot?: number) {
    if (!data) return;
    const result = orderResults.find(r => r.row.key === row.key);
    if (!result) {
      setError('A tétel már nem szerepel a jóváhagyott gyártási listán.');
      return;
    }
    const from = data.orderData!.active!.planningFrom;
    if (date && date < from) {
      setError(
        `A tervszámítás ${from} napjától számol. Válassz későbbi napot, vagy importálj frissebb gyártási listát.`,
      );
      return;
    }
    let start = date ?? [days[0], today(), from].sort().at(-1)!;
    let available = plannerDates(monday(start), weekendDays(data, monday(start))).filter(d => d >= start);
    if (!available.length) {
      start = dateAdd(monday(start), 7);
      available = plannerDates(start, weekendDays(data, start));
    }
    const draft = openPlan(start, arm, undefined, slot);
    const product = result.product;
    const tool =
      product?.toolIds.length === 1
        ? data.catalog?.find(t => t.id === product.toolIds[0] && t.kind === 'tool')
        : undefined;
    setPlan({
      ...draft,
      demandDetached: false,
      demandKey: row.key,
      demandSkus: row.skus,
      product: product?.name ?? row.name,
      ...(product ? { productId: product.id, sku: product.sku } : row.skus.length === 1 ? { sku: row.skus[0] } : {}),
      mold: tool ? tool.sku + ' · ' + tool.name : '',
      qty: (() => {
        const daily = data.orderData?.dailyQty?.[row.key] ?? (arm ? defaultDailyQty(arm) : 7);
        return result.remaining && result.remaining > 0 ? Math.min(daily, result.remaining) : daily;
      })(),
    });
    setSelectedPlanDays([start]);
    setPlanningDemandKey(row.key);
    setWeek(monday(start));
    setTab('planner');
  }
  async function saveDailyQty(key: string, qty: number | null) {
    if (!data?.orderData || busy) return false;
    const dailyQty = { ...data.orderData.dailyQty };
    if (qty === null) delete dailyQty[key];
    else dailyQty[key] = qty;
    const name = orderResults.find(r => r.row.key === key)?.row.name ?? key;
    return save(
      { ...data, orderData: { ...data.orderData, dailyQty } },
      `Napi öntendő darab: ${name} → ${qty ?? 'alapérték (7 / RisingSun 3)'}`,
    );
  }
  const [syncing, setSyncing] = useState('');
  /** Öntéstábla frissítése a termelésből: a termelési mappa beolvasása (asztali programban), majd az aktuális hét
   * a mai napig a ténylegesen öntött termékekre és karokra igazítva. */
  async function syncFromProduction(onlyDate?: string) {
    if (!data || busy || syncing) return;
    setError('');
    let state: State | null = data;
    try {
      const api = desktop()?.autoImport;
      if (api?.importAll) {
        const status = await api.status();
        if (status.folders?.production?.exists) {
          // csak az aktuális hét új (még be nem olvasott vagy módosult) fájljai; a korábbiak már az adatbázisban vannak
          setSyncing('Az aktuális hét termelési fájljainak beolvasása…');
          const since = new Date(monday(today()) + 'T00:00:00').getTime();
          // ha a hét öntési soraiban még nincs időpont (a 2.6.5 előtti import), a hét fájljait újraolvassuk
          const wk = monday(today());
          const noTimes = (state.imports ?? []).some(b =>
            b.records.some(r => monday(r.date) === wk && isCastingRecord(r) && !r.start),
          );
          const started = await api.importAll('production', { since, onlyNew: !noTimes });
          if (started?.started) {
            const until = Date.now() + 90_000;
            for (;;) {
              await new Promise(r => setTimeout(r, 1000));
              const s = await api.status();
              if (!s.queued || Date.now() > until) break;
            }
            await new Promise(r => setTimeout(r, 1500));
          }
          state = await reloadState();
        }
      }
      if (!state) return;
      setSyncing('Öntéstábla frissítése…');
      const day = today();
      const s = syncPlansWithProduction(state, day, mergeActuals(history?.records ?? [], state.imports ?? []), {
        onlyDate,
      });
      // a frissen betöltött állapot revíziójával mentünk (a kattintáskori már elavult lehet)
      const revision = baseRef.current?.revision ?? rev;
      if (!s.days.length) {
        setToast(
          onlyDate
            ? `${onlyDate}: erre a napra még nincs beolvasott termelési adat.`
            : 'A héten (' + monday(day) + ') még nincs beolvasott termelési adat a mai napig.',
        );
        return;
      }
      const changes = s.moved.length + s.added.length + s.removed.length + s.carried.length + s.changes.length;
      function list<T>(items: T[], f: (x: T) => string) {
        return items.slice(0, 25).map(f).join('\n') + (items.length > 25 ? `\n… +${items.length - 25}` : '');
      }
      if (!changes) {
        setToast(`Az öntéstábla egyezik a termeléssel (${s.days.join(', ')}; ${s.kept} tervtétel a helyén).`);
        if (s.state !== state) await save(s.state, 'Öntéstábla darabszámai a termelés szerint frissítve', revision);
        return;
      }
      const text =
        `Öntéstábla frissítése a termelésből (${s.days.join(', ')}):\n` +
        `${s.kept} tervtétel a helyén, ${s.moved.length} áthelyezés, ${s.added.length} új, ${s.removed.length} törlés, ${s.carried.length} további nap áthelyezve.\n` +
        `${s.changes.length} napközbeni szerszámcsere (kettéosztott csempe, nincs új szerszámhely), ${s.lids.length} fedél a terméke csempéjén.\n` +
        (s.changes.length
          ? '\nSzerszámcsere:\n' + list(s.changes, m => `• ${m.date} ${m.arm}: ${m.from} → ${m.to}`) + '\n'
          : '') +
        (s.moved.length
          ? '\nÁthelyezés:\n' + list(s.moved, m => `• ${m.date} ${m.product}: ${m.from} → ${m.to}`)
          : '') +
        (s.added.length
          ? '\n\nÚj (tervben nem szerepelt):\n' + list(s.added, m => `• ${m.date} ${m.arm}: ${m.product} (${m.qty} db)`)
          : '') +
        (s.removed.length
          ? '\n\nTörlés (aznap nem öntötték):\n' + list(s.removed, m => `• ${m.date} ${m.arm}: ${m.product}`)
          : '') +
        (s.carried.length
          ? '\n\nKövetkező napok is átkerülnek:\n' +
            list(s.carried, m => `• ${m.date} ${m.product}: ${m.from} → ${m.to}`)
          : '') +
        '\n\nFelülírod az öntéstervet?';
      if (!window.confirm(text)) return;
      const wk = monday(day);
      if (
        await save(
          s.state,
          `Öntéstábla frissítve a termelésből (${s.days.join(', ')}): ${s.moved.length} áthelyezés, ${s.added.length} új, ${s.removed.length} törlés, ${s.carried.length} további nap` +
            (state.weeks[wk]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''),
          revision,
          msg => setError('Az öntéstábla frissítése nem mentődött: ' + msg + ' Próbáld újra.'),
        )
      ) {
        setWeek(wk);
        setToast(
          `Öntéstábla frissítve: ${s.moved.length} áthelyezés, ${s.added.length} új, ${s.removed.length} törlés.`,
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing('');
    }
  }
  async function autoCastingFill(keys: string[]): Promise<string | null> {
    if (!data || busy) return null;
    const active = castingListFor(data, week);
    if (!active) throw Error('Erre a hétre nincs jóváhagyott gyártási lista.');
    const { autoCastingPlan } = await import('../lib/arm-history');
    const from = [active.planningFrom, today()].sort().at(-1)!;
    const r = autoCastingPlan(data, week, plannerDates(week, weekendDays(data, week)), orderResults, {
      from,
      keys,
      dailyQty: data.orderData?.dailyQty,
    });
    const tail = [
      r.partial.length ? `Nem fért el teljesen: ${r.partial.map(p => `${p.name} (${p.missing} db)`).join(', ')}.` : '',
      r.skipped.length ? `Kimaradt: ${r.skipped.map(s => s.name + ' – ' + s.reason).join('; ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (!r.plans.length) return 'Nem került új tétel a tervbe (nincs szabad hely vagy tervezendő tétel). ' + tail;
    const changes = r.plans.filter(p => p.change).length;
    if (
      !window.confirm(
        `Pipálatlan tételek tervezése (${week} hét): ${r.placed.length} termék, ${r.plans.length} napi tervtétel. Előző heti karon folytatva, különben a karelőzmény szerint; szerszámcsere csak délelőtt. A meglévő tervtételek nem változnak.\n\n` +
          r.placed
            .map(
              p =>
                `• ${p.name} → ${p.arm} ${p.row + 1}. hely, ${p.dates[0]}-tól ${p.dates.length} nap × ${p.qty} db` +
                (p.continued ? ' (folytatás, nincs csere)' : ' (szerszámcsere délelőtt)'),
            )
            .join('\n') +
          (tail ? '\n\n' + tail : '') +
          '\n\nMented?',
      )
    )
      return null;
    let next: State = { ...data, plans: [...data.plans, ...r.plans] };
    for (const p of r.plans)
      if (p.demandKey && next.orderData?.mappings[p.demandKey]?.productId !== (p.productId ?? 'legacy:' + p.product))
        next = setDemandMapping(next, p.demandKey, { id: p.productId ?? 'legacy:' + p.product, name: p.product }, true);
    const issuedNote = data.weeks[week]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : '';
    if (
      !(await save(
        next,
        `Automatikus öntésbeosztás (${week}): ${r.placed.length} termék, ${r.plans.length} tervtétel${issuedNote}`,
      ))
    )
      throw Error('Az automatikus beosztás mentése nem sikerült.');
    return (
      `${r.placed.length} termék betervezve (${r.plans.length} napi tétel, ${changes} szerszámcsere – mind délelőtt; ` +
      `${r.placed.filter(p => p.continued).length} folytatás az előző tervből). ` +
      tail
    );
  }
  async function storePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !plan || busy) return;
    try {
      const result = savePlanDays(
        data,
        plan,
        selectedPlanDays,
        undefined,
        stackOnOccupied && !plan.stacked ? 'stack' : 'replace',
      );
      if (result.overwritten && !allowPlanOverwrite)
        throw Error('A kijelölt hely foglalt. A felülíráshoz kapcsold be a foglalt helyek felülírását.');
      if (plan.demandKey)
        result.state = setDemandMapping(
          result.state,
          plan.demandKey,
          { id: plan.productId ?? 'legacy:' + plan.product, name: plan.product },
          true,
        );
      const issuedWeeks = [
        ...new Set([
          monday(plan.date),
          ...(data.plans.some(p => p.id === plan.id) ? [monday(data.plans.find(p => p.id === plan.id)!.date)] : []),
        ]),
      ];
      if (
        await save(
          result.state,
          `${plan.arm} · ${(plan.row ?? 0) + 1}. szerszámhely · ${plan.product} tervezve: ${[...selectedPlanDays].sort().join(', ')} · ${plan.qty ?? 'nincs'} db/nap · ${result.stacked ? `${result.stacked} napon egymásra szerelve a meglévő szerszámmal` : `${result.overwritten} tétel felülírva`}${issuedWeeks.some(w => data.weeks[w]?.status === 'Kiadott') ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''}`,
        )
      ) {
        setWeek(monday(plan.date));
        setModal(null);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function savePlanQuantity(p: Plan, qty: number | null) {
    if (!data || busy) return false;
    return save(
      setPlanQuantity(data, p.id, qty),
      `${p.arm} · ${p.date} · ${p.product} napi cél: ${p.qty ?? 'nincs'} → ${qty ?? 'nincs'} db${data.weeks[monday(p.date)]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''}`,
    );
  }
  async function togglePlanChange(p: Plan, change: boolean) {
    if (!data || busy) return;
    await save(
      setPlanChange(data, p.id, change),
      `${p.arm} · ${p.date} · ${p.product} szerszámcsere ${change ? 'kijelölve · forma-előkészítési feladat létrehozva' : 'visszavonva'}${data.weeks[monday(p.date)]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''}`,
    );
  }
  async function dropPlan(id: string, date: string, arm: string, row: number) {
    setDragId(null);
    setDropCell(null);
    if (!data || busy) return;
    try {
      const p = data.plans.find(p => p.id === id);
      if (!p) return;
      const layout = planRows(data.plans, weekDays(monday(date)), arm);
      const other = data.plans.find(
        x => x.id !== id && x.date === date && x.arm === arm && layout.positions.get(x.id) === row,
      );
      const next = movePlan(data, id, { date, arm, row });
      if (next === data) return;
      const moved = next.plans.find(p => p.id === id)!;
      await save(
        next,
        `${other ? `${p.product} ↔ ${other.product} helycsere` : `${p.product} áthelyezve`}: ${p.date} ${p.arm} → ${date} ${arm} · ${moved.row! + 1}. sor${p.arm !== arm ? ' · szerszámcsere kijelölve' : ''}${data.weeks[monday(date)]?.status === 'Kiadott' || data.weeks[monday(p.date)]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''}`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  /** Második szerszám egymásra szerelve: a szerkesztő ugyanerre a helyre nyílik, „egymásra szerelve” módban. */
  function stackPlan(p: Plan, row: number) {
    if (!data || busy) return;
    const draft = openPlan(p.date, p.arm, undefined, row);
    setStackOnOccupied(true);
    setPlan({ ...draft, side: p.side, change: true });
  }
  /** Szerszámcsere napközben: a csempe kettéosztása; a meglévő termék a régi (a) fél, az új termék a (b) fél. */
  async function splitPlan(p: Plan, row: number) {
    if (!data || busy) return;
    const ok = await save(
      {
        ...data,
        plans: data.plans.map(x =>
          x.id === p.id ? { ...x, half: 'a' as const, row, updatedAt: new Date().toISOString() } : x,
        ),
      },
      `${p.arm} · ${p.date} · ${p.product}: szerszámcsere aznap – csempe kettéosztva`,
    );
    if (!ok) return;
    const draft = openPlan(p.date, p.arm, undefined, row);
    setPlan({ ...draft, half: 'b', change: true, side: p.side });
  }
  async function removePlan(p: Plan) {
    if (!data || busy) return;
    const dates = weekDays(monday(p.date));
    const key = rowKey(monday(p.date), p.arm);
    const layout = planRows(data.plans, dates, p.arm, data.plannerRows?.[key] ?? 1);
    const stable = stabilizeRows(data.plans, dates, p.arm);
    // fél csempe törlésekor a másik fél újra egész csempe lesz
    const row = layout.positions.get(p.id);
    const remaining = stable
      .filter(x => x.id !== p.id)
      .map(x =>
        p.half && x.half && x.arm === p.arm && x.date === p.date && x.row === row
          ? { ...x, half: undefined, stacked: undefined }
          : x,
      );
    return await save(
      { ...data, plannerRows: { ...data.plannerRows, [key]: layout.count }, plans: remaining },
      `${p.arm} · ${p.date} · ${p.product} tervtétel törölve${data.weeks[monday(p.date)]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''}`,
    );
  }
  async function addPlanRow(arm: string) {
    if (!data || busy) return;
    const layout = planRows(data.plans, days, arm, data.plannerRows?.[rowKey(week, arm)] ?? 1);
    if (layout.count >= 100) return;
    await save(
      { ...data, plannerRows: { ...data.plannerRows, [rowKey(week, arm)]: layout.count + 1 } },
      `${arm} · ${week} · új tervezési sor hozzáadva`,
    );
  }
  async function clearScope() {
    if (!data || busy || !deleteScope) return;
    const scope = deleteScope;
    const count = plansInClearScope(data.plans, scope).length;
    if (
      await save(
        clearPlanScope(data, scope),
        `${scope.kind === 'day' ? scope.date + ' teljes napi öntésterv' : scope.arm + ' · ' + scope.week + (scope.kind === 'row' ? ' · ' + (scope.row + 1) + '. szerszámhely heti terve' : ' heti öntésterv')} törölve · ${count} tétel`,
      )
    )
      setDeleteScope(null);
  }
  async function clearCurrentWeek() {
    if (!data || busy || !deleteWeek) return;
    const selected = deleteWeek,
      dates = weekDays(selected);
    const count = data.plans.filter(p => dates.includes(p.date)).length;
    if (
      await save(
        clearPlanWeek(data, selected),
        `${selected} – ${dates[6]} teljes heti öntésterv törölve · ${count} tétel · minden gép és kar`,
      )
    )
      setDeleteWeek(null);
  }
  async function copyPreviousArm(arm: string) {
    if (!data || busy || armCopyLock.current) return;
    armCopyLock.current = true;
    setError('');
    try {
      const next = copyPlanWeek(data, week, arm);
      await save(
        next,
        arm +
          ' teljes előző heti öntésterve átmásolva · ' +
          week +
          (data.weeks[week]?.status === 'Kiadott' ? ' · KIADÁS UTÁNI VÁLTOZÁS' : ''),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      armCopyLock.current = false;
    }
  }
  async function copyPrevious() {
    if (!data) return;
    try {
      await save(
        copyPlanWeek(data, week),
        'Előző heti öntésterv átmásolva, a jóváhagyott gyártási lista tervfedezete frissítve',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function importFile(file: File) {
    if (!data || busy || productionImportLock.current) return;
    productionImportLock.current = true;
    setProductionReading(true);
    setProductionSuccessTitle('Sikeres importálás');
    setProductionSuccess('');
    setImportError('');
    setError('');
    try {
      const { readProductionFile } = await import('../lib/production-preview');
      const message = await importProductionFile(file, data, readProductionFile, async (next, message) => {
        let failure = 'A mentés nem sikerült. Próbáld újra.';
        if (
          !(await save(next, message, rev, message => {
            failure = message;
          }))
        )
          throw Error(failure);
      });
      setProductionSuccess(message);
    } catch (e) {
      setImportError((e as Error).message);
    } finally {
      productionImportLock.current = false;
      setProductionReading(false);
    }
  }
  // Importálás fájlból típus szerint – a kézi feltöltés (Adatimport) és az automatikus, mappafigyelő import közös belépője.
  // Mindig a legfrissebb állapottal fut (ref), mert az automatikus import egy korábbi renderben feliratkozott eseményből hívja.
  async function runImport(kind: ImportKind, file: File): Promise<string> {
    const current = dataRef.current;
    if (!current) throw Error('Az adatok még nem töltődtek be.');
    if (kind === 'production') {
      const { readProductionFile } = await import('../lib/production-preview');
      return importProductionFile(file, current, readProductionFile, async (next, message) => {
        let failure = 'A mentés nem sikerült. Próbáld újra.';
        if (!(await save(next, message, rev, m => (failure = m)))) throw Error(failure);
      });
    }
    const r =
      kind === 'castingList'
        ? await castingListFromFile(file, current, today())
        : kind === 'catalog'
          ? await catalogFromFile(file, current)
          : kind === 'material'
            ? await materialFromFile(file, current)
            : await statisticsFromFile(kind, file, current, today());
    // nincs változás (pl. már betöltött vagy régebbi export): nem mentünk, csak jelezzük
    if (r.state === current) return r.message;
    let failure = 'A mentés nem sikerült. A korábbi adatok megmaradtak.';
    if (!(await save(r.state, r.log, rev, m => (failure = m)))) throw Error(failure);
    return r.message;
  }
  runImportRef.current = runImport;
  async function revokeProduction() {
    if (!data || !revokeProductionId || busy || productionReading || revokeProductionLock.current) return;
    revokeProductionLock.current = true;
    setRevokeProductionError('');
    setProductionSuccess('');
    setImportError('');
    try {
      const message = await revokeImportedFile(data, 'production', revokeProductionId, async (next, message) => {
        let failure = 'A visszavonás mentése nem sikerült. Próbáld újra.';
        if (
          !(await save(next, message, rev, message => {
            failure = message;
          }))
        )
          throw Error(failure);
      });
      setProductionSuccessTitle('Sikeres visszavonás');
      setProductionSuccess(message);
      setRevokeProductionId(null);
    } catch (e) {
      setRevokeProductionError((e as Error).message);
    } finally {
      revokeProductionLock.current = false;
    }
  }
  if (!data)
    return (
      <div className="loading">
        <Factory size={42} />
        <h1>Rotatech</h1>
        <p>{error || 'A termelési adatok betöltése…'}</p>
        {error && <button onClick={load}>Újrapróbálás</button>}
      </div>
    );
  const title = tabs.find(t => t[0] === tab)?.[1] ?? '';
  // Almenük: az oldal tetején csempékként jelennek meg (az oldalsávban nincs lenyíló menü).
  const subMenus: Partial<Record<TabKey, { label: string; items: SubTile[] }>> = {
    shifts: {
      label: 'Műszak és személyzet',
      items: [
        {
          key: 'roster',
          label: 'Beosztás',
          Icon: CalendarDays,
          hint: 'Heti műszakbeosztás gépenként, kiadás a TV-re.',
        },
        {
          key: 'absence',
          label: 'Szabadság és betegállomány',
          Icon: CalendarDays,
          hint: 'Havi naptár, évekre előre: szabadság és betegállomány kollégánként, kerettel; a beosztás csempéi is átváltanak.',
        },
        {
          key: 'staff',
          label: 'Teljesítmény',
          Icon: TrendingUp,
          hint: 'Létszám, a gépkezelő csapatok teljesítménye, napi célok és munkaórák a kiválasztott hónapra.',
        },
        {
          key: 'people',
          label: 'Kollégák',
          Icon: UserRound,
          hint: 'Kollégák fényképe, munkaköre és műszakrendje; a munkakörök listája.',
        },
        { key: 'groups', label: 'Műszakcsoportok', Icon: Repeat, hint: 'Az A, B, C és D műszak összeállítása.' },
        {
          key: 'teams',
          label: 'Csapatok és normák',
          Icon: Users,
          hint: 'Gépkezelő párosok, normák és a csapatok mért anyagfelhasználása.',
        },
        { key: 'org', label: 'Szervezeti ábra', Icon: Network, hint: 'Ki kinek a vezetője; PDF-ben is letölthető.' },
        {
          key: 'seniority',
          label: 'Ki mióta',
          Icon: UserRound,
          hint: 'Minden aktív kolléga belépésének napja és a Rotatechnél töltött idő, a legrégebbi elöl.',
        },
      ],
    },
    quality: {
      label: 'Minőség',
      items: [
        {
          key: 'meo',
          label: 'MEO-ellenőrzés',
          Icon: ScanLine,
          hint: 'A telefonos ellenőrzések: raktári, utómunka- és selejtgyűjtő, hibastatisztika, üzenetváltás.',
        },
        {
          key: 'tasks',
          label: 'Feladatok',
          Icon: ListChecks,
          hint: 'Kiosztott, prioritásos minőségügyi feladatok (PDA: Napi feladataim) és a szerszámcserék első darabja.',
        },
        {
          key: 'log',
          label: 'Hibanapló',
          Icon: ShieldCheck,
          hint: 'Hibás termék kézi rögzítése csapatra és napra. A kimutatások és a TV minőségi diái ebből számolnak.',
        },
      ],
    },
    maintenance: {
      label: 'Karbantartás',
      items: [
        {
          key: 'tasks',
          label: 'Feladatok',
          Icon: Siren,
          hint: 'Hibabejelentések és az öntéstervből jövő szerszámcsere-feladatok, prioritással és visszajelzéssel.',
        },
        {
          key: 'prep',
          label: 'Forma-előkészítés',
          Icon: ToolCase,
          hint: 'A kiadott öntésterv szerszámcseréinek előkészítése, hetente.',
        },
      ],
    },
    stock: {
      label: 'Készlet',
      items: [
        {
          key: 'products',
          label: 'Termékkészlet',
          Icon: Package,
          hint: 'A legutóbb betöltött készletlista, szűrhetően.',
        },
        { key: 'material', label: 'Alapanyag', Icon: PackageOpen, hint: 'Alapanyagkészlet, -import és -felhasználás.' },
        {
          key: 'lookup',
          label: 'Terméklekérdezés',
          Icon: ScanSearch,
          hint: 'Egy termék egy lapon: kép, leöntött darab havonta és évente, alapanyag kg, öntőkarok, szerkesztés.',
        },
        {
          key: 'warehouse',
          label: 'Raktár (PDA)',
          Icon: Layers,
          hint: 'A PDA-s raktár: készlet raktár, tárhely és tétel szerint, feladatok, mozgásnapló, leltár, szerepkörök.',
        },
      ],
    },
    'tool-storage': {
      label: 'Szerszámok',
      items: [
        {
          key: 'map',
          label: 'Tárhelyek',
          Icon: LayoutGrid,
          hint: 'Raktárak és tárhelyek térképe. Betárolás, kivétel, új tárhelyek felvétele.',
        },
        {
          key: 'tools',
          label: 'Szerszámlista',
          Icon: ListChecks,
          hint: 'Öntő-, forma- és kéziszerszámok aktuális helye. Itt vehetsz fel formaszerszámot és kéziszerszámot.',
        },
        {
          key: 'casting',
          label: 'Öntőszerszám-adatok',
          Icon: Hammer,
          hint: 'Öntőszerszámok sorozatszámmal, képekkel és rajzokkal; Excel-import.',
        },
        {
          key: 'assemblies',
          label: 'Összeállítás',
          Icon: Puzzle,
          hint: 'Mely formaszerszám-darabokból rakható össze egy öntőszerszám. Egy darab több öntőszerszámhoz is tartozhat.',
        },
        { key: 'moves', label: 'Napló', Icon: History, hint: 'Minden áthelyezés: honnan, hová, mikor és ki mozgatta.' },
      ],
    },
    report: {
      label: 'Kimutatások',
      items: reportViews.map(v => ({ ...v, Icon: reportIcons[v.key] })),
    },
    settings: {
      label: 'Törzsadatok',
      items: [
        {
          key: 'products',
          label: 'Termékek',
          Icon: Package,
          hint: 'Termékek cikkszámmal, súllyal, töltettel és szerszámokkal; ERP- és Excel-import.',
        },
        { key: 'machines', label: 'Gépek és öntőkarok', Icon: Factory, hint: 'A jóváhagyott üzemi felépítés.' },
        {
          key: 'recipients',
          label: 'Kiadási címzettek',
          Icon: Mail,
          hint: 'Kinek menjen e-mail az öntésterv vagy a műszakbeosztás kiadásakor.',
        },
        {
          key: 'backup',
          label: 'Adatmentés',
          Icon: DatabaseBackup,
          hint: 'Teljes adatmentés letöltése és visszatöltése.',
        },
        { key: 'audit', label: 'Módosítási napló', Icon: History, hint: 'Ki mit mentett és mikor.' },
      ],
    },
  };
  const sub = subs[tab] ?? '';
  const subTitle = subMenus[tab]?.items.find(i => i.key === sub)?.label;
  // aktív kollégák: a betöltött adatok és a fényképek nevei együtt
  const extraNames = [...employeeNames, ...Object.values(photos).map(p => p.name)];
  const periodFilters = (
    <div className="filters">
      <div className="filter-label">
        <CalendarDays size={17} />
        Időszak
      </div>
      <input aria-label="Hónap" type="month" value={month} onChange={e => setMonth(e.target.value)} />
      <Choice label="Gép" value={machine} options={machineOptions} onChange={setMachine} />

      <span className="filter-info">
        {loadedDays.length
          ? `${loadedDays.length} betöltött nap · ${hu(loadedDays[0])} – ${hu(loadedDays.at(-1)!)}`
          : 'Erre az időszakra nincs betöltött tényadat'}
      </span>
    </div>
  );
  return (
    <div className="shell">
      <HeaderHints />
      <aside className="sidebar">
        <div className="brand">
          <img src="/rotatech-logo.png" alt="HD-Rotatech" />
          <span>Termelés és tervezés</span>
        </div>
        <div className="site-label">
          <span className="dot" /> Dabasi üzem
        </div>
        <nav aria-label="Főmenü">
          {navGroups.map(group => {
            const saved = navCollapsed[group.label];
            const open = saved === undefined ? !group.collapsible || group.items.some(i => i.tab === tab) : !saved;
            return (
              <div className="nav-group" key={group.label}>
                <button
                  type="button"
                  className="nav-group-label nav-group-toggle"
                  aria-expanded={open}
                  onClick={() => toggleNav(group.label, open)}
                >
                  {group.label} <span aria-hidden="true">{open ? '▾' : '▸'}</span>
                </button>
                {open &&
                  group.items.map(({ tab: key, sub: itemSub, label, Icon }) => {
                    const active = tab === key && (!itemSub || sub === itemSub);
                    return (
                      <button
                        key={key + (itemSub ?? '')}
                        className={active ? 'nav active' : 'nav'}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          if (key === 'planner' || key === 'shifts' || key === 'maintenance') setWeek(monday(today()));
                          if (key === 'import') setImportKind(null);
                          if (itemSub) setSub(key, itemSub);
                          setTab(key);
                          setError('');
                        }}
                      >
                        <span className="nav-icon">
                          <Icon size={17} />
                        </span>
                        <span className="nav-label">{label}</span>
                        {itemSub === 'prep' && openPrepCount > 0 && (
                          <b title="Még nem előkészített szerszámcsere a folyó és a következő héten">{openPrepCount}</b>
                        )}
                      </button>
                    );
                  })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="avatar">
            {me
              ? me
                  .split(/\s+/)
                  .map(w => w[0])
                  .slice(0, 2)
                  .join('')
                  .toLocaleUpperCase('hu')
              : 'RT'}
          </div>
          <div className="sidebar-user">
            <strong>{me ?? 'Termelésirányítás'}</strong>
            {me ? (
              <small>
                <a href="/_hd/kilepes" className="sidebar-logout">
                  Kilépés
                </a>
              </small>
            ) : (
              <small>Dabasi üzem</small>
            )}
          </div>
        </div>
        <div className="sidebar-version" title="A futó programverzió">
          HD-Termelés {version ? 'v' + version : ''}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="crumb">
            <strong>{title}</strong>
            {subTitle && (
              <>
                <span>/</span> <strong>{subTitle}</strong>
              </>
            )}
          </div>
          <div className="top-right">
            <a
              className="topbar-link"
              href="/tv"
              target="_blank"
              rel="noreferrer"
              title="Az üzemi TV megnyitása új lapon"
            >
              <MonitorPlay size={15} />
              Üzemi TV
            </a>
            <ThemePicker />
            <span className="save-indicator">
              <span className="dot" />
              {busy ? 'Mentés…' : 'Adatbázishoz kapcsolódva'}
            </span>
            <span className="date-label">{new Date(today() + 'T12:00:00').toLocaleDateString('hu-HU')}</span>
          </div>
        </header>
        <main className={tab === 'overview' ? 'overview-compact' : undefined}>
          <div className="heading">
            <h1 className="heading-title">
              {title}
              <InfoDot text={tabHelp[tab]} />
            </h1>
            <div className="heading-actions">
              {tab === 'overview' && (
                <button
                  type="button"
                  className="button primary"
                  disabled={busy || productionReading}
                  onClick={chooseProductionFile}
                >
                  <Upload size={17} />
                  Termelési Excel importálása
                </button>
              )}
              {(tab === 'overview' || (tab === 'report' && sub !== 'presentation')) && (
                <button className="button" onClick={() => window.print()}>
                  <Printer size={16} />
                  Nyomtatás / PDF
                </button>
              )}
              {tab === 'planner' && (
                <button className="button primary" onClick={() => openPlan()}>
                  <Plus size={17} />
                  Új tervtétel
                </button>
              )}
            </div>
          </div>
          {subMenus[tab] && !sideSubs.includes(tab) && (
            <SubTiles
              label={subMenus[tab].label}
              items={subMenus[tab].items}
              value={sub}
              onSelect={k => setSub(tab, k)}
            />
          )}
          <input
            ref={productionFileInput}
            type="file"
            hidden
            aria-label="Termelési Excel-fájl kiválasztása"
            accept=".xls,.xlsx"
            disabled={busy || productionReading}
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) importFile(file);
            }}
          />
          {tab === 'overview' && (
            <>
              {productionReading && (
                <p className="notice" role="status">
                  Termelési fájl importálása…
                </p>
              )}
              {productionSuccess && (
                <ImportSuccess
                  title={productionSuccessTitle}
                  message={productionSuccess}
                  onDismiss={() => setProductionSuccess('')}
                />
              )}
              {importError && (
                <p className="error" role="alert">
                  {importError}
                </p>
              )}
            </>
          )}{' '}
          {error && (
            <div role="alert" className="error">
              <AlertTriangle size={18} />
              {error}
              <button onClick={() => setError('')} aria-label="Hiba bezárása">
                <X size={16} />
              </button>
            </div>
          )}
          <Suspense
            fallback={
              <div className="notice" role="status">
                Nézet betöltése…
              </div>
            }
          >
            {tab === 'report' && (
              <MonthlyReport
                records={allActual}
                history={history}
                dataVersion={String(rev)}
                data={data}
                view={sub as ReportView}
              />
            )}
            {tab === 'overview' && (
              <>
                {periodFilters}
                <OverviewSection
                  id="overview-production-kpis"
                  title="Termelési összesítő"
                  description="Leöntött termékek, tervteljesítés, karszám és alapanyag"
                  defaultOpen
                >
                  <div className="stats">
                    <Stat
                      label="Leöntött termék"
                      value={monthTotals.hasProducts ? fmt(total) : '—'}
                      unit="db"
                      sub={
                        monthTotals.hasProducts
                          ? 'Szerszám szerelés munkafázis alapján'
                          : 'Nincs rögzített Szerszám szerelés fázis'
                      }
                      icon={<Factory />}
                      onClick={() => openImport('production')}
                      target="Termelés importja"
                    />
                    <Stat
                      label="Tervteljesítés (napi norma)"
                      value={
                        normMonth?.percent != null
                          ? (normMonth.diff > 0 ? '+' : normMonth.diff < 0 ? '−' : '') + fmt(Math.abs(normMonth.diff))
                          : '—'
                      }
                      unit={normMonth?.percent != null ? 'kar · ' + fmt(normMonth.percent) + '%' : undefined}
                      sub={
                        normMonth?.percent != null
                          ? `${fmt(normMonth.loads)} / ${fmt(normMonth.expected)} kar · ${normMonth.days} nap, DE + DU norma`
                          : 'Nincs érvényes műszaknorma a hónap termelési napjaira'
                      }
                      icon={<FileCheck2 />}
                      onClick={() => openTab('shifts', 'teams')}
                      target="Csapatok és normák"
                    />
                    <Stat
                      label="Kemencébe küldött kar"
                      value={monthTotals.hasLoads ? fmt(sum('Kemencébe küldés')) : '—'}
                      unit="alkalom"
                      sub="Az importált időszakban"
                      icon={<ArrowUpRight />}
                      onClick={() => openImport('production')}
                      target="Termelés importja"
                    />
                    <Stat
                      label="Szerszámcsere"
                      value={fmt(sum('Szerszámcsere'))}
                      unit="alkalom"
                      sub="NormaX-ban rögzített tényadat"
                      icon={<Wrench />}
                      onClick={() => openTab('report', 'production')}
                      target="Kimutatások · Termelés"
                    />
                    <Stat
                      label="Utómunka"
                      value={management.hasAfterwork ? fmt(management.afterwork) : '—'}
                      unit="műveleti db"
                      sub="Utómunka-1 · teljes üzem"
                      icon={<Wrench />}
                      onClick={() => openImport('production')}
                      target="Termelés importja"
                    />
                    <Stat
                      label="Alapanyag-felhasználás"
                      value={management.hasKg ? fmt(management.kg) : '—'}
                      unit="kg"
                      sub={'Teljes üzem · alapanyag' + (management.materialPartial ? ' · részleges időszak' : '')}
                      icon={<Factory />}
                      onClick={() => openImport('material')}
                      target="Alapanyag importja"
                    />
                    <MaterialStockCard
                      data={data}
                      month={month}
                      onManage={() => openTab('stock', 'material')}
                      onOpenImport={() => openTab('stock', 'material')}
                    />
                  </div>
                </OverviewSection>
                <OverviewSection
                  id="overview-operations"
                  title="Üzem ma"
                  description="Létszám (beosztva, szabadságon, beteg), MEO, karbantartás és raktár – percenként frissül"
                  defaultOpen
                >
                  <OperationsOverview data={data} extra={extraNames} onOpen={(t, s) => openTab(t, s)} />
                </OverviewSection>
                <OverviewSection
                  id="overview-today-staff"
                  title="Ki dolgozik ma"
                  description="Fényképes csempék gépenként és munkaterületenként; szabadság, betegállomány és a PDA-n „nem jött be” külön"
                  defaultOpen
                >
                  <TodayStaffView data={data} />
                </OverviewSection>
                <OverviewSection
                  id="overview-team-norm"
                  title="Csapatteljesítmény"
                  description="Csapatonként a napi normához képest: utolsó nap és a hónap, lemaradás karban"
                  defaultOpen
                >
                  <TeamNormOverview onOpen={() => openTab('shifts', 'teams')} />
                </OverviewSection>
                <OverviewSection
                  id="overview-finishing"
                  title="Utómunka · Készremunkálás"
                  description="Utómunkás kollégák készremunkálása a termelési importból: darab és termék"
                  defaultOpen
                >
                  <FinishingOverview onOpen={() => openTab('report', 'people')} />
                </OverviewSection>
                {tab === 'overview' && (
                  <div className="next-week">
                    <div className="next-icon">
                      <CalendarDays size={25} />
                    </div>
                    <div>
                      <span className="eyebrow">KÖVETKEZŐ LÉPÉS</span>
                      <h3>Készítsd elő a következő hetet</h3>
                      <p>Öntéstervezés, műszakbeosztás és előkészítési feladatok egy helyen.</p>
                    </div>
                    <button
                      className="button primary"
                      onClick={() => {
                        setWeek(dateAdd(monday(today()), 7));
                        setTab('planner');
                      }}
                    >
                      Következő hét megtervezése <ArrowRight size={16} />
                    </button>
                  </div>
                )}
                <p className="footnote">
                  Adatforrás: NormaX napi export. A 2025-től elérhető gyűjtő és az új napi importok adatai, napok
                  közötti duplázás nélkül. A darabszám munkafázis-alapú mutató, nem minősített jótermék. Eltérő
                  termékösszetétel mellett a gépek darabszáma nem közvetlen hatékonysági rangsor.
                </p>
              </>
            )}
            {tab === 'shifts' && sub === 'roster' && (
              <ShiftPlanner
                data={data}
                save={save}
                busy={busy}
                week={week}
                setWeek={setWeek}
                revision={rev}
                onIssued={load}
                employees={employeeNames}
                photos={photos}
              />
            )}
            {tab === 'shifts' && sub === 'staff' && (
              <>
                {periodFilters}
                <OverviewSection
                  id="overview-staff-kpis"
                  title="Személyzeti létszám"
                  description="Aktív kollégák munkakör és műszakcsoport szerint"
                  defaultOpen
                >
                  <WorkforceCards
                    data={data}
                    extra={[...employeeNames, ...Object.values(photos).map(p => p.name)]}
                    onOpen={page => openTab('shifts', page)}
                  />
                </OverviewSection>
                <OverviewSection
                  id="overview-teams"
                  defaultOpen
                  title="Gépkezelő csapatok teljesítménye"
                  description="Közös napi karszám, normateljesítés és havi legjobb páros"
                >
                  <TeamPerformance version={String(rev)} />
                </OverviewSection>
                <OverviewSection
                  id="overview-workers"
                  title="Napi dolgozók, beosztás és célok"
                  description="Automatikus géphozzárendelés, személyi kimutatás és napi célok"
                >
                  <EmployeeOverview
                    records={allActual}
                    month={month}
                    machine={machine}
                    photos={photos}
                    onManagePhotos={() => openTab('shifts', 'people')}
                    onOpenRoster={(date: string) => {
                      setWeek(monday(date));
                      openTab('shifts', 'roster');
                    }}
                    employees={[
                      ...new Map(
                        [...data.employees, ...employeeNames, ...data.shifts.map(s => s.name)]
                          .filter(Boolean)
                          .map(n => [employeeKey(n), n]),
                      ).values(),
                    ]}
                    shifts={data.shifts}
                    targets={data.employeeTargets ?? []}
                    targetHistory={data.targetHistory ?? []}
                    saving={busy}
                    dataVersion={data.imports.map(b => b.id + ':' + b.at + ':' + b.rows).join('|')}
                    onSaveTarget={(target: EmployeeTarget) =>
                      save(
                        {
                          ...data,
                          employeeTargets: [...(data.employeeTargets ?? []).filter(t => t.id !== target.id), target],
                        },
                        `${target.employee} · ${target.date} · ${target.machine} napi karszámcél: ${target.expected}`,
                      )
                    }
                  />
                </OverviewSection>
                <OverviewSection
                  id="overview-hours"
                  title="Létszám és munkaidő"
                  description="Tervezett és tényleges munkaórák"
                >
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Létszám és munkaidő</h2>
                        <p>A betöltött termelési napokra és a kiválasztott gépekre.</p>
                      </div>
                      <Users size={19} />
                    </div>
                    <div className="workforce-summary">
                      {(() => {
                        const ss = data.shifts.filter(
                          s =>
                            loadedDays.includes(s.date) &&
                            (machine === 'Mind'
                              ? ['Ferry', 'Orex', 'RisingSun'].includes(s.area)
                              : s.area === machine) &&
                            ['Beosztva', 'Próbanap'].includes(s.status),
                        );
                        const hours = ss.reduce((n, s) => n + (s.actual ?? 0), 0);
                        const confirmed = ss.length > 0 && ss.every(s => s.actual !== null);
                        return (
                          <>
                            <div>
                              <strong>{ss.length}</strong>
                              <span>Beosztott műszakok</span>
                            </div>
                            <div>
                              <strong>{fmt(ss.reduce((n, s) => n + s.hours, 0))} óra</strong>
                              <span>Tervezett munkaidő</span>
                            </div>
                            <div>
                              <strong>{confirmed ? fmt(hours) + ' óra' : '—'}</strong>
                              <span>{confirmed ? 'Tényleges munkaidő' : 'A tényleges jelenlét hiányos'}</span>
                            </div>
                            <div>
                              <strong>{confirmed && hours > 0 ? fmt(total / hours) : '—'}</strong>
                              <span>Darab / tényleges munkaóra</span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </section>
                </OverviewSection>
              </>
            )}
            {(tab === 'planner' || (tab === 'maintenance' && sub === 'prep')) && (
              <>
                <div className="week-toolbar">
                  <div className="week-nav">
                    <button className="icon-button" aria-label="Előző hét" onClick={() => setWeek(dateAdd(week, -7))}>
                      <ChevronLeft size={18} />
                    </button>
                    <div>
                      <strong>
                        {hu(week)} – {hu(days[6])}
                      </strong>
                      <small>{week.slice(0, 4)} · heti terv</small>
                    </div>
                    <button
                      className="icon-button"
                      aria-label="Következő hét"
                      onClick={() => setWeek(dateAdd(week, 7))}
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                  <button className="button" onClick={() => setWeek(monday(today()))}>
                    Aktuális hét
                  </button>
                  {tab === 'planner' && (
                    <Choice label="Gépszűrő" size="sm" value={machine} options={machineOptions} onChange={setMachine} />
                  )}
                  {tab === 'planner' && (
                    <button
                      className="button"
                      disabled={busy || !!syncing}
                      title="A termelési import után az öntéstábla magától frissül. Ezzel a gombbal kézzel is újra lehet futtatni: az aktuális hetet a mai napig a ténylegesen öntött termékekre és karokra írja át – megerősítés után"
                      onClick={() => void syncFromProduction()}
                    >
                      {syncing || 'Frissítés a termelésből'}
                    </button>
                  )}
                </div>
                {tab === 'planner' && (
                  <>
                    <ReleasePanel
                      kind="plan"
                      weekend={weekend}
                      week={week}
                      revision={rev}
                      disabled={busy}
                      onIssued={load}
                      current={data.plans.filter(p => days.includes(p.date))}
                      issueRef={issuePlan}
                    />
                    <ApprovedCastingList
                      week={week}
                      results={orderResults}
                      data={data}
                      save={save}
                      busy={busy}
                      today={today()}
                      onPlan={row => beginDemandPlan(row)}
                      onDrag={setDemandDragKey}
                      onAuto={autoCastingFill}
                      onDailyQty={saveDailyQty}
                      onChecksSaved={marks =>
                        setData(current =>
                          current?.orderData
                            ? {
                                ...current,
                                orderData: {
                                  ...current.orderData,
                                  checked: { ...current.orderData.checked, ...marks },
                                },
                              }
                            : current,
                        )
                      }
                    />
                    {prepSyncError && (
                      <div className="notice" role="status">
                        {prepSyncError}
                      </div>
                    )}
                    <div className="section-tools">
                      {(
                        [
                          ['saturday', 'Szombat'],
                          ['sunday', 'Vasárnap'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="check-field planner-weekend-toggle">
                          <input
                            type="checkbox"
                            checked={weekend[key]}
                            disabled={busy}
                            onChange={e =>
                              save(
                                {
                                  ...data,
                                  plannerWorkdays: {
                                    ...data.plannerWorkdays,
                                    [week]: { ...weekend, [key]: e.target.checked },
                                  },
                                },
                                `${week} ${label.toLocaleLowerCase('hu')} ${e.target.checked ? 'engedélyezve' : 'elrejtve'}`,
                              )
                            }
                          />
                          {label}
                        </label>
                      ))}
                      <span className="legend" title="A karbantartási állapot 30 másodpercenként frissül.">
                        <i className="yellow" />
                        Előkészítendő csere <i className="green-prep" />
                        Előkészítve <span className="muted">· Napi összeállítás, mindkét műszakra</span>
                      </span>
                      <div>
                        <button
                          className="button primary"
                          onClick={() => issuePlan.current?.()}
                          disabled={busy || !weekPlans.length}
                          title="A heti öntésterv kiadása a TV-re (ugyanaz, mint a fenti kiadás)"
                        >
                          <Send size={15} />
                          Kiadás
                        </button>
                        <button className="button" onClick={copyPrevious} disabled={busy}>
                          <Copy size={15} />
                          Előző hét másolása
                        </button>
                        <button
                          className="button danger"
                          disabled={busy}
                          onClick={() => {
                            setError('');
                            setDeleteWeek(week);
                          }}
                        >
                          <Trash2 size={15} />
                          Hét törlése
                        </button>
                      </div>
                    </div>
                    {weekPlans.some(p => !plannerDays.includes(p.date)) && (
                      <div className="notice">
                        Az elrejtett szombaton vagy vasárnapon is vannak tervtételek. Ezek megmaradnak; a megfelelő nap
                        engedélyezésével láthatók az öntéstervben és a PDF-ben.
                      </div>
                    )}
                    <div className="planner-wrap">
                      <div
                        className="planner-grid"
                        style={{
                          gridTemplateColumns: `140px repeat(${plannerDays.length},minmax(140px,1fr))`,
                          minWidth: 140 + plannerDays.length * 140,
                        }}
                      >
                        <div className="corner">GÉP / ÖNTŐKAR</div>
                        {plannerDays.map((d, i) => (
                          <div key={d} className={'day-header ' + (weekdayIndex(d) > 4 ? 'weekend' : '')}>
                            <span>{dayLabel(d, true)}</span>
                            <strong>{hu(d)}</strong>
                            {d <= today() && week === monday(today()) && (
                              <button
                                type="button"
                                className="day-refresh"
                                disabled={busy || !!syncing}
                                aria-label={`${d} öntéstervének frissítése a termelésből`}
                                title="Csak ennek a napnak a frissítése a termelésből (a többi nap érintetlen marad)"
                                onClick={() => void syncFromProduction(d)}
                              >
                                <RefreshCw size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="scope-clear"
                              disabled={busy}
                              aria-label={`${d} teljes napi öntéstervének törlése`}
                              title="A nap teljes tervének törlése · minden gép és kar"
                              onClick={() => {
                                setError('');
                                setDeleteScope({ kind: 'day', week, date: d });
                              }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                        {activeArms.map(a => {
                          const layout = planRows(
                            data.plans,
                            plannerDays,
                            a.id,
                            data.plannerRows?.[rowKey(week, a.id)] ?? 1,
                          );
                          return (
                            <React.Fragment key={a.id}>
                              {Array.from({ length: layout.count }, (_, row) => (
                                <React.Fragment key={row}>
                                  <div className={'arm-label arm-label-modern ' + (row ? 'arm-extra-row' : '')}>
                                    {row === 0 ? (
                                      <div className="arm-label-head">
                                        <span className="arm-label-title">
                                          <strong>{a.id}</strong>
                                          <small>{a.shape}</small>
                                        </span>
                                        <span className="arm-label-actions">
                                          <button
                                            type="button"
                                            className="arm-action"
                                            disabled={busy}
                                            title={a.id + ' · teljes előző heti terv másolása, minden szerszámhellyel'}
                                            aria-label={a.id + ' teljes előző heti tervének másolása'}
                                            onClick={() => void copyPreviousArm(a.id)}
                                          >
                                            <Copy size={14} />
                                          </button>
                                          <button
                                            type="button"
                                            className="arm-action danger"
                                            disabled={busy}
                                            aria-label={`${a.id} teljes heti tervének törlése`}
                                            title="Az öntőkar teljes heti tervének törlése"
                                            onClick={() => {
                                              setError('');
                                              setDeleteScope({ kind: 'arm', week, arm: a.id });
                                            }}
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="arm-label-title muted">
                                        <strong>{a.id}</strong>
                                      </span>
                                    )}
                                    <span className="arm-slot-chip">
                                      {row + 1}. szerszámhely
                                      <button
                                        type="button"
                                        disabled={busy}
                                        aria-label={`${a.id} ${row + 1}. szerszámhely heti tételeinek törlése`}
                                        title={
                                          row === 0
                                            ? 'Csak az első szerszámhely heti tételeit törli, a kart megtartja'
                                            : layout.count <= minimumPlanRows(a.id)
                                              ? 'Csak a heti tételek törlődnek; a kar alap szerszámhelyei megmaradnak'
                                              : 'Csak ennek a szerszámhelynek a heti sora és tételei törlődnek'
                                        }
                                        onClick={() => {
                                          setError('');
                                          setDeleteScope({ kind: 'row', week, arm: a.id, row });
                                        }}
                                      >
                                        <X size={12} />
                                      </button>
                                    </span>
                                  </div>
                                  {plannerDays.map((d, i) => {
                                    // egy szerszámhelyen egy nap: egy csempe, vagy szerszámcserénél két fél (a: régi, b: új termék)
                                    const cellPlans = data.plans
                                      .filter(p => p.date === d && p.arm === a.id && layout.positions.get(p.id) === row)
                                      .sort((x, y) => (x.half ?? '').localeCompare(y.half ?? ''));
                                    return (
                                      <div
                                        key={d}
                                        className={
                                          'plan-cell ' +
                                          (weekdayIndex(d) > 4 ? 'weekend' : '') +
                                          (dropCell === `${a.id}:${d}:${row}` ? ' plan-drop-target' : '')
                                        }
                                        onDragOver={e => {
                                          if ((dragId || demandDragKey) && !busy) {
                                            e.preventDefault();
                                            e.dataTransfer.dropEffect = demandDragKey ? 'copy' : 'move';
                                            setDropCell(`${a.id}:${d}:${row}`);
                                          }
                                        }}
                                        onDragLeave={e => {
                                          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropCell(null);
                                        }}
                                        onDrop={e => {
                                          e.preventDefault();
                                          const demand = e.dataTransfer.getData('application/x-rotatech-demand');
                                          if (demand && demand === demandDragKey) {
                                            const order = orderResults.find(r => r.row.key === demand)?.row;
                                            setDemandDragKey(null);
                                            setDropCell(null);
                                            if (order) beginDemandPlan(order, d, a.id, row);
                                            return;
                                          }
                                          const id = e.dataTransfer.getData('application/x-rotatech-plan');
                                          if (id && id === dragId) dropPlan(id, d, a.id, row);
                                        }}
                                      >
                                        {cellPlans.length ? (
                                          <div className={cellPlans.length > 1 ? 'plan-split' : 'plan-single'}>
                                            {cellPlans.map(p => (
                                              <div
                                                key={p.id}
                                                draggable={!busy}
                                                onDragStart={e => {
                                                  if (
                                                    (e.target as HTMLElement).closest(
                                                      'input,label,.plan-remove,.tile-qty',
                                                    )
                                                  ) {
                                                    e.preventDefault();
                                                    return;
                                                  }
                                                  e.dataTransfer.setData('application/x-rotatech-plan', p.id);
                                                  e.dataTransfer.effectAllowed = 'move';
                                                  setDragId(p.id);
                                                }}
                                                onDragEnd={() => {
                                                  setDragId(null);
                                                  setDropCell(null);
                                                }}
                                                className={
                                                  'plan-tile-wrap ' +
                                                  (p.change
                                                    ? p.prep === 'Előkészítve'
                                                      ? 'change prepared'
                                                      : 'change'
                                                    : '') +
                                                  (dragId === p.id ? ' plan-dragging' : '')
                                                }
                                              >
                                                <PlanHoverCard plan={p} catalog={data.catalog ?? []}>
                                                  <button
                                                    type="button"
                                                    className={
                                                      'plan-tile ' +
                                                      (p.change
                                                        ? p.prep === 'Előkészítve'
                                                          ? 'change prepared'
                                                          : 'change'
                                                        : '')
                                                    }
                                                    disabled={busy}
                                                    onClick={() => openPlan(d, a.id, p, row)}
                                                  >
                                                    {p.half && (
                                                      <span
                                                        className={
                                                          'tile-half tile-half-' +
                                                          p.half +
                                                          (p.stacked ? ' tile-stacked' : '')
                                                        }
                                                      >
                                                        {p.stacked
                                                          ? p.half === 'a'
                                                            ? '1. szerszám'
                                                            : '2. szerszám (egymáson)'
                                                          : p.half === 'a'
                                                            ? 'Csere előtt'
                                                            : 'Csere után'}
                                                      </span>
                                                    )}
                                                    <span className="tile-side" title="A szerszám helye az öntőkaron">
                                                      <span>
                                                        Karoldal:{' '}
                                                        {p.side === 'Nincs megadva' ? 'nincs megadva' : p.side}
                                                      </span>
                                                      {p.change && <Wrench size={12} />}
                                                    </span>
                                                    {p.updatedAt &&
                                                      data.weeks[monday(p.date)]?.at &&
                                                      p.updatedAt > data.weeks[monday(p.date)].at && (
                                                        <span className="changed-label">Kiadás után módosult</span>
                                                      )}
                                                    <span className="tile-main">
                                                      <span className="tile-text">
                                                        <strong>{p.product}</strong>
                                                        {p.mold && <small className="tile-mold">{p.mold}</small>}
                                                        {p.lids?.map(l => (
                                                          <small key={l.product} className="tile-lid">
                                                            + {l.product.replace(/^\s*test\s+/i, '')} ({l.qty} db)
                                                          </small>
                                                        ))}
                                                        {p.change && (
                                                          <span className="tile-status">
                                                            {p.prep === 'Előkészítve'
                                                              ? '✓ Karbantartás: előkészítve'
                                                              : p.prep === 'Folyamatban'
                                                                ? 'Előkészítés folyamatban'
                                                                : 'Szerszámcsere délelőtt · előkészítendő'}
                                                          </span>
                                                        )}
                                                      </span>
                                                      <PlanThumb plan={p} catalog={data.catalog ?? []} />
                                                    </span>
                                                  </button>
                                                  <PlanQuantity
                                                    qty={p.qty}
                                                    disabled={busy}
                                                    label={`${p.arm} ${p.date} ${p.product}`}
                                                    onSave={qty => savePlanQuantity(p, qty)}
                                                  />
                                                  <button
                                                    type="button"
                                                    className="plan-remove"
                                                    title="Termék eltávolítása a tervből"
                                                    aria-label={`${p.arm} ${p.date} ${p.product} eltávolítása a tervből`}
                                                    disabled={busy}
                                                    onClick={() => removePlan(p)}
                                                  >
                                                    <X size={14} />
                                                  </button>
                                                  {!p.half && (
                                                    <button
                                                      type="button"
                                                      className="plan-stack-btn"
                                                      title="Második szerszám egymásra szerelve ugyanezen a szerszámhelyen (egész nap együtt öntve)"
                                                      aria-label={`${p.arm} ${p.date}: második szerszám egymásra szerelve`}
                                                      disabled={busy}
                                                      onClick={() => stackPlan(p, row)}
                                                    >
                                                      <Layers size={13} />
                                                    </button>
                                                  )}
                                                  {!p.half && (
                                                    <button
                                                      type="button"
                                                      className="plan-split-btn"
                                                      title="Szerszámcsere aznap: a csempe kettéosztása (régi termék / új termék)"
                                                      aria-label={`${p.arm} ${p.date} ${p.product} szerszámcsere aznap`}
                                                      disabled={busy}
                                                      onClick={() => void splitPlan(p, row)}
                                                    >
                                                      <Repeat size={13} />
                                                    </button>
                                                  )}
                                                  <label
                                                    className="tile-change-check"
                                                    title="Szerszámcsere és forma-előkészítés kijelölése"
                                                    onClick={e => e.stopPropagation()}
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={p.change}
                                                      disabled={busy}
                                                      onChange={e => togglePlanChange(p, e.target.checked)}
                                                      aria-label={`${p.arm} ${p.date} ${p.product} szerszámcsere`}
                                                    />
                                                    <span>Szerszámcsere</span>
                                                  </label>
                                                </PlanHoverCard>
                                              </div>
                                            ))}
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={busy}
                                            className="add-cell"
                                            aria-label={`${a.id} ${d} ${row + 1}. sor tervezése`}
                                            onClick={() => openPlan(d, a.id, undefined, row)}
                                          >
                                            <Plus size={14} />
                                            <span>Tervezés</span>
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </React.Fragment>
                              ))}
                              <div className="arm-add-label">
                                <button
                                  type="button"
                                  className="add-arm-row"
                                  disabled={busy || layout.count >= 100}
                                  onClick={() => addPlanRow(a.id)}
                                >
                                  <Plus size={14} />
                                  Új sor
                                </button>
                              </div>
                              <div className="arm-add-hint" style={{ gridColumn: `span ${plannerDays.length}` }}>
                                {a.id} · Több szerszámhoz adj hozzá új sort. Az oldal minden tervtételnél külön
                                állítható.
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                    <p className="footnote">
                      A termékcsempék egérrel áthúzhatók másik cellába. Foglalt célhely esetén a két csempe helyet
                      cserél. Másik karra helyezéskor a szerszámcsere automatikusan kijelölődik. Az Excelből átvett
                      tételek karoldala és célmennyisége nincs megadva. A szerszámok kompatibilitását, a ciklusidőt és a
                      közös kemence kapacitását ez a változat még nem ellenőrzi automatikusan.
                    </p>
                  </>
                )}
                {tab === 'maintenance' && (
                  <PreparationPanel
                    data={data}
                    week={week}
                    busy={busy}
                    save={save}
                    onOpenPlan={() => setTab('planner')}
                  />
                )}
              </>
            )}
            {tab === 'import' && (
              <ImportHub
                key={importKind ?? 'none'}
                initial={importKind}
                data={data}
                busy={busy}
                runImport={(kind, file) => runImportRef.current(kind, file)}
                manual={{
                  material: <MaterialImport data={data} save={save} busy={busy} onSuccess={setToast} />,
                  stock: <StockImport data={data} save={save} busy={busy} today={today()} />,
                }}
                details={{
                  production: (
                    <>
                      <div className="ih-sub-head">
                        <h3 className="ih-sub">Betöltött termelési fájlok</h3>
                        <button
                          type="button"
                          className="text-button"
                          onClick={async () => {
                            const [{ downloadExcel }, { normaxTemplateRows }] = await Promise.all([
                              import('../lib/excel'),
                              import('../lib/export-rows'),
                            ]);
                            downloadExcel(normaxTemplateRows(), 'normax-import-minta.xlsx');
                          }}
                        >
                          <Download size={15} />
                          NormaX Excel-minta
                        </button>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Forrásfájl</th>
                              <th>Adatnapok</th>
                              <th className="num">Betöltéskori sorok</th>
                              <th>Betöltve</th>
                              <th></th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.imports.map(b => (
                              <tr key={b.id}>
                                <td>
                                  <strong>{b.name}</strong>
                                </td>
                                <td>{b.dates.join(', ')}</td>
                                <td className="num">{b.rows}</td>
                                <td>{new Date(b.at).toLocaleDateString('hu-HU')}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="text-button danger"
                                    disabled={busy || productionReading}
                                    onClick={() => {
                                      setRevokeProductionError('');
                                      setRevokeProductionId(b.id);
                                    }}
                                  >
                                    Visszavonás
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ),
                  orders: (
                    <details>
                      <summary title="A tagolt Beérkezett megrendelések export határidős, kiszállított és hátralévő mennyiségekkel">
                        Részletes, tagolt megrendelésállomány importálása
                      </summary>
                      <BacklogImport
                        data={data}
                        save={save}
                        busy={busy}
                        today={today()}
                        onSaved={() => setToast('Részletes megrendelésállomány mentve a kimutatásokhoz.')}
                      />
                    </details>
                  ),
                }}
              />
            )}
            {tab === 'stock' && sub === 'products' && <StockList data={data} onImport={() => openImport('stock')} />}
            {tab === 'stock' && sub === 'material' && (
              <MaterialStockManager data={data} today={today()} busy={busy} save={save} />
            )}
            {tab === 'stock' && sub === 'warehouse' && <WmsDesk data={data} />}
            {tab === 'stock' && sub === 'lookup' && <ProductLookup data={data} save={save} busy={busy} />}
            {tab === 'lead' && <LeadDesk shifts={data.shifts} />}
            {tab === 'users' && <ActiveUsers />}
            {tab === 'quality' && sub === 'meo' && <MeoDesk data={data} />}
            {tab === 'quality' && sub === 'recipe' && <RecipeDesk />}
            {tab === 'quality' && sub === 'tasks' && (
              <QualityTasksDesk data={data} today={today()} busy={busy} save={save} me={me ?? 'Gép'} />
            )}
            {tab === 'quality' && sub === 'log' && (
              <QualityManager data={data} today={today()} busy={busy} save={save} />
            )}
            {tab === 'maintenance' && sub === 'tasks' && <MaintenanceBoard />}
            {tab === 'tv-settings' && <TvSettingsPanel data={data} busy={busy} save={save} />}
            {tab === 'tool-storage' && sub === 'casting' && (
              <CatalogManager key="tool" kind="tool" data={data} save={save} busy={busy} />
            )}
            {tab === 'tool-storage' && sub !== 'casting' && (
              <ToolStorageManager view={sub as ToolStorageView} data={data} save={save} busy={busy} />
            )}
            {tab === 'shifts' && sub === 'absence' && (
              <AbsenceCalendar data={data} onChanged={() => void reloadState()} />
            )}
            {tab === 'shifts' && sub === 'people' && (
              <>
                <EmployeePhotosManager
                  roles={jobRoles(data)}
                  employees={activeEmployees(data, extraNames)}
                  photos={photos}
                  profiles={data.employeeProfiles}
                  onProfileChange={async (name, profile) =>
                    save(
                      setEmployeeProfile(data, name, profile, extraNames),
                      name + ' · munkakör és műszakrend módosítva',
                    )
                  }
                  onChange={setPhotos}
                  loadError={photoError}
                  saving={busy}
                  onAdd={async (name, profile) => {
                    const next = addEmployee(data, name, extraNames);
                    return save(
                      profile ? setEmployeeProfile(next, name, profile, extraNames) : next,
                      name + ' · új aktív kolléga felvéve',
                    );
                  }}
                  onRemove={async name =>
                    save(archiveEmployee(data, name), name + ' · eltávolítva az aktív dolgozói listából')
                  }
                />
                <JobRoles data={data} save={save} busy={busy} />
              </>
            )}
            {tab === 'shifts' && sub === 'groups' && (
              <ShiftGroupManager
                photos={photos}
                data={data}
                employees={activeEmployees(data, extraNames)}
                busy={busy}
                save={save}
              />
            )}
            {tab === 'shifts' && sub === 'teams' && (
              <TeamManager
                data={data}
                employees={activeEmployees(data, extraNames)}
                today={today()}
                busy={busy}
                save={save}
              />
            )}
            {tab === 'shifts' && sub === 'seniority' && (
              <SeniorityList data={data} today={today()} extra={extraNames} photos={photos} />
            )}
            {tab === 'shifts' && sub === 'org' && (
              <OrganizationChart photos={photos} busy={busy} save={save} data={data} extra={extraNames} />
            )}
            {tab === 'settings' && sub === 'products' && (
              <CatalogManager key="product" kind="product" data={data} save={save} busy={busy} />
            )}
            {tab === 'settings' && sub === 'machines' && (
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Gépek és öntőkarok</h2>
                    <p>A jóváhagyott üzemi felépítés.</p>
                  </div>
                  <Factory size={20} />
                </div>
                {['Ferry', 'Orex', 'RisingSun'].map(m => (
                  <div className="machine-setting" key={m}>
                    <h3>{m}</h3>
                    <div>
                      {arms
                        .filter(a => a.machine === m)
                        .map(a => (
                          <span key={a.id} className="arm-chip">
                            {a.id}
                            <small>{a.shape}</small>
                          </span>
                        ))}
                    </div>
                  </div>
                ))}
              </section>
            )}
            {tab === 'settings' && sub === 'recipients' && <ReleaseSettings />}
            {tab === 'settings' && sub === 'backup' && (
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Adatmentés</h2>
                    <p>
                      Az üzemi adatok és importok hordozható mentése. A képek, rajzok és a kiadott PDF-ek külön
                      tárolódnak, a mentés ezeket nem tartalmazza.
                    </p>
                  </div>
                  <DatabaseBackup size={20} />
                </div>
                <p>
                  {data.products.length} termékmegnevezés · {data.employees.length} kolléga · {data.plans.length}{' '}
                  tervtétel
                </p>
                <div className="photo-actions">
                  <button
                    className="button primary"
                    onClick={() =>
                      download(
                        'rotatech-mentes-' + today() + '.json',
                        JSON.stringify(
                          { format: 'rotatech-v1', exportedAt: new Date().toISOString(), state: data, history },
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    <Download size={16} />
                    Adatmentés letöltése
                  </button>
                  <label className="button file-button">
                    Mentés visszatöltése
                    <input
                      type="file"
                      accept=".json"
                      onChange={async e => {
                        try {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const j = JSON.parse(await f.text());
                          if (j.format !== 'rotatech-v1' || !j.state) throw Error('Nem megfelelő mentési formátum.');
                          if (
                            confirm(
                              'A visszatöltés minden jelenlegi üzemi adatot lecserél. Előbb tölts le egy mentést. Folytatod?',
                            )
                          )
                            await save(j.state, 'Teljes adatmentés visszatöltve');
                        } catch (x) {
                          setError((x as Error).message);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </section>
            )}
            {tab === 'settings' && sub === 'audit' && (
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Módosítási napló</h2>
                    <p>A legutóbbi 40 mentés időpontja és végrehajtója.</p>
                  </div>
                  <History size={20} />
                </div>
                <div className="audit-list">
                  {[...data.audit]
                    .reverse()
                    .slice(0, 40)
                    .map((a, i) => (
                      <div key={i}>
                        <span className="audit-dot" />
                        <div>
                          <strong>{a.text}</strong>
                          <small>
                            {new Date(a.at).toLocaleString('hu-HU')} · {a.actor}
                          </small>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            )}
          </Suspense>
        </main>
        <footer>
          HD-ROTATECH KFT. <span>Rotációs öntés · Dabas</span>
          <span>Tervezésből eredmény.</span>
        </footer>
      </div>
      {toast && (
        <div role="status" className="toast">
          <Check size={18} />
          {toast}
        </div>
      )}
      {revokeProductionId && (
        <ImportRevokeDialog
          name={data.imports.find(b => b.id === revokeProductionId)?.name ?? 'Korábbi termelési import'}
          period={data.imports.find(b => b.id === revokeProductionId)?.dates.join(', ') ?? '—'}
          busy={busy || productionReading}
          error={revokeProductionError}
          onCancel={() => setRevokeProductionId(null)}
          onConfirm={revokeProduction}
        />
      )}
      {deleteScope && (
        <ClearWeekDialog
          scope={deleteScope}
          week={deleteScope.week}
          count={plansInClearScope(data.plans, deleteScope).length}
          busy={busy}
          error={error}
          issued={data.weeks[deleteScope.week]?.status === 'Kiadott'}
          onCancel={() => setDeleteScope(null)}
          onConfirm={clearScope}
        />
      )}
      {deleteWeek && (
        <ClearWeekDialog
          week={deleteWeek}
          count={data.plans.filter(p => weekDays(deleteWeek).includes(p.date)).length}
          busy={busy}
          error={error}
          issued={data.weeks[deleteWeek]?.status === 'Kiadott'}
          onCancel={() => setDeleteWeek(null)}
          onConfirm={clearCurrentWeek}
        />
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="modal-title" className="modal">
            <div className="modal-heading">
              <h2 id="modal-title">Öntésterv szerkesztése</h2>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Bezárás">
                <X />
              </button>
            </div>
            {modal === 'plan' && plan && (
              <form onSubmit={storePlan}>
                <div className="form-grid">
                  <Field label="Kiinduló nap / hét">
                    <input
                      required
                      type="date"
                      value={plan.date}
                      onChange={e => {
                        setPlan({ ...plan, date: e.target.value });
                        setSelectedPlanDays(e.target.value ? [e.target.value] : []);
                      }}
                    />
                  </Field>
                  <Field label="Öntőkar és szerszámhely">
                    <select
                      required
                      value={plan.arm ? plan.arm + '|' + (plan.row ?? 0) : ''}
                      onChange={e => {
                        const slot = planSlotOptions.find(s => s.key === e.target.value);
                        setPlan({ ...plan, arm: slot?.arm ?? '', row: slot?.row ?? 0 });
                      }}
                    >
                      <option value="">Válassz szabad helyet…</option>
                      <optgroup label="Szabad helyek a kijelölt napokon">
                        {planSlotOptions
                          .filter(s => s.free)
                          .map(s => (
                            <option key={s.key} value={s.key}>
                              {s.arm} · {s.row + 1}. szerszámhely · Szabad
                            </option>
                          ))}
                      </optgroup>
                      {(allowPlanOverwrite ||
                        stackOnOccupied ||
                        planSlotOptions.some(s => s.key === plan.arm + '|' + (plan.row ?? 0) && !s.free)) && (
                        <optgroup label="Foglalt helyek · felülírás">
                          <>
                            {planSlotOptions
                              .filter(
                                s =>
                                  !s.free &&
                                  (allowPlanOverwrite || stackOnOccupied || s.key === plan.arm + '|' + (plan.row ?? 0)),
                              )
                              .map(s => (
                                <option
                                  key={s.key}
                                  value={s.key}
                                  disabled={!allowPlanOverwrite && !stackOnOccupied}
                                  title={s.occupied.map(p => p.date + ' · ' + p.product).join('; ')}
                                >
                                  {s.arm} · {s.row + 1}. szerszámhely · FOGLALT:{' '}
                                  {s.occupied.map(p => p.date.slice(5) + ' ' + p.product).join(', ')}
                                </option>
                              ))}
                          </>
                        </optgroup>
                      )}
                    </select>
                  </Field>
                  <div className="field">
                    <span>Karoldal</span>
                    <Choice
                      label="Karoldal"
                      size="sm"
                      value={plan.side}
                      options={['1. oldal', '2. oldal', 'Nincs megadva']}
                      onChange={side => setPlan({ ...plan, side })}
                    />
                  </div>
                  <Field label="Elvárt napi darabszám">
                    <input
                      min="0"
                      step="1"
                      type="number"
                      placeholder="Még nincs megadva"
                      value={plan.qty ?? ''}
                      onChange={e => setPlan({ ...plan, qty: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                  </Field>
                </div>
                {data.orderData?.active?.mode === 'munka1' && (
                  <Field label="Kapcsolódó jóváhagyott gyártási sor">
                    <select
                      value={plan.demandKey ?? ''}
                      onChange={e => {
                        setPlan({
                          ...plan,
                          demandKey: e.target.value || undefined,
                          demandDetached: e.target.value ? false : plan.demandDetached,
                        });
                        setPlanningDemandKey(e.target.value || null);
                      }}
                    >
                      <option value="">Nincs külön rendelési igényhez rendelve</option>
                      {orderResults.map(({ row: r }) => (
                        <option key={r.key} value={r.key}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <label className="check-field plan-overwrite-toggle">
                  <input
                    type="checkbox"
                    checked={allowPlanOverwrite}
                    disabled={busy}
                    onChange={e => setAllowPlanOverwrite(e.target.checked)}
                  />
                  Foglalt helyek megjelenítése (felülírás vagy egymásra szerelés)
                </label>
                {!plan.stacked && (
                  <div className="segmented plan-occupied-mode" role="radiogroup" aria-label="Foglalt szerszámhelyen">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!stackOnOccupied}
                      className={!stackOnOccupied ? 'selected' : ''}
                      onClick={() => setStackOnOccupied(false)}
                    >
                      Foglalt helyen: felülírás
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={stackOnOccupied}
                      className={stackOnOccupied ? 'selected' : ''}
                      onClick={() => setStackOnOccupied(true)}
                    >
                      Egymásra szerelve (2 szerszám egy helyen)
                    </button>
                  </div>
                )}
                {!!planDayPreview?.targets.some(t => t.existing && t.existing.id !== plan.id) && (
                  <div className="notice">
                    A kijelölt hely {planDayPreview.targets.filter(t => t.existing && t.existing.id !== plan.id).length}{' '}
                    napon foglalt.{' '}
                    {stackOnOccupied && !plan.stacked
                      ? 'Mentéskor az új termék a meglévő mellé kerül, egymásra szerelve: a csempe kettéoszlik, mindkettő egész nap öntődik.'
                      : 'Mentéskor az ott lévő tételeket felülírja.' +
                        (!allowPlanOverwrite ? ' Ehhez előbb engedélyezd a felülírást.' : '')}
                  </div>
                )}
                <div className="plan-batch-summary">
                  {plan.demandKey && (
                    <p>
                      Rendelési igény:{' '}
                      <strong>
                        {orderResults.find(r => r.row.key === plan.demandKey)?.row.name ?? 'Korábbi rendelési tétel'}
                      </strong>
                    </p>
                  )}
                  <strong>
                    {plan.qty === null
                      ? 'Napi célmennyiség nincs megadva'
                      : `${selectedPlanDays.length} nap × ${fmt(plan.qty)} db/nap = ${fmt(selectedPlanDays.length * plan.qty)} db tervezett gyártás`}
                  </strong>
                  {plan.demandKey && (
                    <p>Mentés után ennyivel változik a tervfedezet; a tényleges készlet ettől még nem nő.</p>
                  )}
                </div>
                <PlanDayPicker
                  dates={editorWeekDays}
                  selected={selectedPlanDays}
                  onChange={setSelectedPlanDays}
                  disabled={busy}
                  row={plan.row ?? 0}
                  overwritten={
                    stackOnOccupied && !plan.stacked
                      ? 0
                      : (planDayPreview?.targets.filter(t => t.existing && t.existing.id !== plan.id).length ?? 0)
                  }
                />
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <ProductPicker
                  key={plan.id}
                  items={catalogItems(data.catalog, data.products)}
                  value={plan}
                  onSelect={p => {
                    const tool = data.catalog?.find(t => p.toolIds.includes(t.id));
                    setPlan({
                      ...plan,
                      product: p.name,
                      productId: p.id,
                      sku: p.sku,
                      qty: plan.qty ?? 7,
                      demandKey: planningDemandKey ? plan.demandKey : undefined,
                      demandSkus: planningDemandKey ? plan.demandSkus : undefined,
                      mold: tool ? tool.sku + ' · ' + tool.name : '',
                    });
                  }}
                />
                <Field label="Szerszámazonosító / név">
                  <input value={plan.mold} onChange={e => setPlan({ ...plan, mold: e.target.value })} />
                </Field>
                {(data.catalog ?? []).some(t => t.kind === 'tool') && (
                  <Field label="Választás az öntőszerszámtörzsből">
                    <select
                      value=""
                      onChange={e => {
                        const t = data.catalog?.find(t => t.id === e.target.value);
                        if (t) setPlan({ ...plan, mold: t.sku + ' · ' + t.name });
                      }}
                    >
                      <option value="">Válassz öntőszerszámot…</option>
                      {(data.catalog ?? [])
                        .filter(t => t.kind === 'tool')
                        .map(t => (
                          <option key={t.id} value={t.id}>
                            {t.sku} · {t.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                )}
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={plan.change}
                    onChange={e => setPlan({ ...plan, change: e.target.checked, prep: 'Előkészítendő', done: false })}
                  />
                  <Wrench size={16} />
                  Szerszámcsere szükséges ezen a napon
                </label>
                <Field label="Előkészítési / gyártási megjegyzés">
                  <textarea rows={3} value={plan.note} onChange={e => setPlan({ ...plan, note: e.target.value })} />
                </Field>
                <div className="modal-actions">
                  {data.plans.some(p => p.id === plan.id) && (
                    <button
                      type="button"
                      className="button danger"
                      disabled={busy}
                      onClick={async () => {
                        if (confirm('Törlöd ezt a tervtételt?') && (await removePlan(plan))) setModal(null);
                      }}
                    >
                      <Trash2 size={16} />
                      Törlés
                    </button>
                  )}
                  <button type="button" className="button" onClick={() => setModal(null)}>
                    Mégse
                  </button>
                  <button
                    className="button primary"
                    disabled={
                      busy ||
                      !plan.arm ||
                      selectedPlanDays.length === 0 ||
                      (!allowPlanOverwrite &&
                        !(stackOnOccupied && !plan.stacked) &&
                        !!planDayPreview?.targets.some(t => t.existing && t.existing.id !== plan.id))
                    }
                  >
                    Mentés{selectedPlanDays.length > 1 ? ` · ${selectedPlanDays.length} nap` : ''}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function Stat({
  label,
  value,
  unit,
  sub,
  icon,
  onClick,
  target,
}: {
  label: string;
  value: string;
  unit?: string;
  sub: string;
  icon: React.ReactNode;
  /** A csempére kattintva a hozzá tartozó beállításhoz / importhoz visz. */
  onClick?: () => void;
  /** Hová visz a kattintás (a súgóhoz és az akadálymentes címkéhez). */
  target?: string;
}) {
  const body = (
    <>
      <span className="stat-top">
        <span>{label}</span>
        <span className="stat-icon">{icon}</span>
      </span>
      <span className="stat-value">
        {value}
        <small>{unit}</small>
      </span>
      <span className="stat-sub">{sub}</span>
      {target && <span className="stat-goto">{target} →</span>}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className="stat stat-link"
      onClick={onClick}
      title={target}
      aria-label={label + (target ? ' · ' + target : '')}
    >
      {body}
    </button>
  ) : (
    <section className="stat">{body}</section>
  );
}
