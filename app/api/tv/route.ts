import { readWorkspace } from '../../../lib/server-workspace';
import { defaultTvSettings } from '../../../lib/production-teams';
import { serverTeamReport } from '../../../lib/team-report-server';
import { env } from 'cloudflare:workers';
import { siteUser } from '../../../lib/server-workspace';
import { releaseColumns, releaseSnapshot } from '../../../lib/release-store';
import { snapshotFor, validWeek, type ReleaseMeta } from '../../../lib/releases';
import { budapestToday, weekDays } from '../../../lib/model';
import { preparationFinished } from '../../../lib/preparation';
import { activeTvItems } from '../../../lib/tv-content';
import { lastFullMonth, serverActuals, serverExecutive } from '../../../lib/executive-server';
import type { ExecutiveReport } from '../../../lib/executive-report';
import type { State } from '../../../lib/model';
import { tvTeamReport, orgSlides, type TvMachineExec } from '../../../lib/tv-data';
import { planCardData } from '../../../lib/plan-card';
import { listFieldItems } from '../../../lib/field-store';
import { freshen, spAfterwork, spQuality } from '../../../lib/sp-meo';
import { afterworkSummary } from '../../../lib/sp-meo-map';
import { makerFinder, meoBoard as buildMeoBoard, type MeoBoard } from '../../../lib/meo-board';
import { mergeActuals } from '../../../lib/report';
import history from '../../../lib/history.json';
import employeeHistory from '../../../lib/employee-history.json';
import type { CompactEmployeeRow } from '../../../lib/employees';
import { meoSummary, tvCelebrations, tvMaintItems, tvMeoItems, tvMeoStats, tvSafety } from '../../../lib/tv-field';
import { activeEmployees } from '../../../lib/employee-directory';
import { employeeKey } from '../../../lib/employees';
import type { FieldItem, MaintenanceTicket } from '../../../lib/field';

// A vezetői összefoglaló a TV percenkénti frissítéséhez képest ritkán változik: 10 percig tároljuk.
let executiveCache: { key: string; at: number; report: ExecutiveReport; machines: TvMachineExec[] } | null = null;
function tvExecutive(state: State) {
  const month = lastFullMonth(serverActuals(state));
  if (!month) return null;
  const key = `${month.from}|${state.imports.length}|${state.materialImports?.length ?? 0}|${state.productionTeams?.length ?? 0}`;
  if (executiveCache && executiveCache.key === key && Date.now() - executiveCache.at < 600_000) return executiveCache;
  const report = serverExecutive(state, month.from, month.to);
  const machines = ['Ferry', 'Orex', 'RisingSun'].map(machine => {
    const r = serverExecutive(state, month.from, month.to, machine);
    return { machine, ratios: r.ratios, people: r.people.slice(0, 16), forecast: r.forecast, kpis: r.kpis };
  });
  executiveCache = { key, at: Date.now(), report, machines };
  return executiveCache;
}
const today = budapestToday;

export async function GET(req: Request) {
  try {
    if (!(await siteUser()))
      return Response.json({ error: 'A TV-n is be kell jelentkezni az alkalmazáshoz.' }, { status: 401 });
    const week = new URL(req.url).searchParams.get('week') ?? '';
    if (!validWeek(week)) return Response.json({ error: 'Érvénytelen hét.' }, { status: 400 });
    const releases = await env
      .DB!.prepare(
        `SELECT ${releaseColumns} FROM plan_releases p WHERE week=? AND version=(SELECT MAX(version) FROM plan_releases WHERE week=p.week AND kind=p.kind) ORDER BY kind`,
      )
      .bind(week)
      .all<ReleaseMeta>();
    const state = await readWorkspace(),
      settings = { ...defaultTvSettings, ...state.tvSettings };
    const shown = (kind: string) => (kind === 'plan' ? settings.castingPlan !== false : settings.shiftPlan !== false),
      shownNext = (kind: string) =>
        kind === 'plan' ? settings.castingPlanNext !== false : settings.shiftPlanNext !== false;
    const snapshots = await Promise.all(
      releases.results.filter(r => shown(r.kind)).map(async r => ({ id: r.id, snapshot: await releaseSnapshot(r) })),
    );
    // Kiadott változat hiányában (ha engedélyezett) a szerkesztés alatti öntésterv, „nem kiadott” jelöléssel.
    // A műszakbeosztás csak kiadás (jóváhagyás) után kerül a TV-re.
    if (settings.unreleased)
      for (const kind of ['plan'] as const)
        if (shown(kind) && !releases.results.some(r => r.kind === kind)) {
          const snapshot = { ...snapshotFor(state, kind, week, 0, '', new Date().toISOString()), preview: true };
          if ((kind === 'plan' ? snapshot.plans : snapshot.shifts).length)
            snapshots.push({ id: 'draft-' + kind + '-' + week, snapshot });
        }
    // a következő hét: csak a már kiadott (nem piszkozat) terv és beosztás kerül a forgóba
    const nextWeek = new Date(Date.parse(week + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
    const nextReleases = await env
      .DB!.prepare(
        `SELECT ${releaseColumns} FROM plan_releases p WHERE week=? AND version=(SELECT MAX(version) FROM plan_releases WHERE week=p.week AND kind=p.kind) ORDER BY kind`,
      )
      .bind(nextWeek)
      .all<ReleaseMeta>();
    const nextSnapshots = await Promise.all(
      nextReleases.results
        .filter(r => shownNext(r.kind))
        .map(async r => ({ id: r.id, snapshot: await releaseSnapshot(r) })),
    );
    // az adatlapon „TV-n ne jelenjen meg” jelölésű kollégák (tulajdonosok, vezetők) a TV-s műszakbeosztásban sem szerepelnek
    const tvHidden = new Set(
      Object.entries(state.employeeProfiles ?? {})
        .filter(([, p]) => p.tvHidden)
        .map(([k]) => k),
    );
    if (tvHidden.size)
      for (const s of [...snapshots, ...nextSnapshots])
        if (s.snapshot.shifts)
          s.snapshot = {
            ...s.snapshot,
            shifts: s.snapshot.shifts.filter(p => !tvHidden.has(employeeKey(p.name))),
          };
    // termékképek a nagy csempékhez (tervtétel → a törzsadat képe)
    const planImages: Record<string, string> = {};
    for (const { snapshot } of [...snapshots, ...nextSnapshots])
      for (const p of snapshot.plans ?? []) {
        const key = planCardData(p, state.catalog ?? []).image?.key;
        if (key) planImages[p.id] = key;
      }
    const days = weekDays(week),
      toolChanges =
        settings.toolChanges !== false
          ? state.plans
              // lezárt (előkészítve + cserélve) és a listáról levett cserék nem kerülnek a TV-re
              .filter(p => p.change && !p.prepHidden && !preparationFinished(p) && days.includes(p.date))
              .sort((a, b) => a.date.localeCompare(b.date) || a.arm.localeCompare(b.arm, 'hu'))
              .map(p => ({
                id: p.id,
                date: p.date,
                arm: p.arm,
                product: p.product,
                mold: p.mold,
                side: p.side,
                prep: p.prep,
                done: p.done,
                note: p.note,
              }))
          : [];
    let executive: ExecutiveReport | null = null,
      executiveMachines: TvMachineExec[] = [];
    if (settings.executive)
      try {
        const cached = tvExecutive(state);
        executive = cached?.report ?? null;
        executiveMachines = cached?.machines ?? [];
      } catch (e) {
        console.error(e);
      }
    // MEO (selejt, javítandó, havi összesítő) és karbantartás (bent lévő hibabejelentések)
    const month = today().slice(0, 7);
    let meoItems: ReturnType<typeof tvMeoItems> = [],
      meoStats: ReturnType<typeof tvMeoStats> | null = null,
      maintenance: ReturnType<typeof tvMaintItems> = [],
      meoDaily: ReturnType<typeof meoSummary> | null = null,
      meoBoard: MeoBoard | null = null;
    try {
      if (
        settings.meoItems !== false ||
        settings.meoStats !== false ||
        settings.meoDaily !== false ||
        settings.meoBoard !== false
      ) {
        // a hónap elején (még nincs hibás tétel) az előző hónap összesítője látszik
        const prev = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 2, 1))
          .toISOString()
          .slice(0, 7);
        // MEO a SharePoint-listákból (JavSelAzonosito, UtomunkaEsJavitas); a TV 30 mp-enként kérdez, a szerver 20 mp-nél régebbi adatnál frissít
        await freshen();
        const quality = await spQuality(prev + '-01T00:00:00Z'),
          afterwork = await spAfterwork(prev + '-01T00:00:00Z');
        const recent = new Date(Date.now() - 3 * 864e5).toISOString();
        if (settings.meoItems !== false)
          meoItems = tvMeoItems(
            quality.filter(i => i.createdAt >= recent),
            state.catalog ?? [],
            12,
          );
        if (settings.meoDaily !== false)
          meoDaily = {
            ...meoSummary(quality, state.catalog ?? [], today(), today()),
            afterwork: afterworkSummary(afterwork, today(), today()),
          };
        if (settings.meoStats !== false) {
          const teams = (state.productionTeams ?? []).map(t => ({ name: t.name, members: t.members }));
          const stats = (m: string) => ({
            ...tvMeoStats(quality, state.catalog ?? [], m, teams),
            afterwork: afterworkSummary(afterwork, m + '-01', m + '-31'),
          });
          meoStats = stats(month);
          if (!meoStats.scrap && !meoStats.repair) meoStats = stats(prev);
        }
        if (settings.meoBoard !== false) {
          const find = makerFinder(
            mergeActuals(history.records, state.imports),
            employeeHistory.records as CompactEmployeeRow[],
          );
          meoBoard = buildMeoBoard(quality, state.catalog ?? [], find, month + '-01', today());
          // a hónap elején (még nincs hiba) az előző hónap
          if (!meoBoard.scrap && !meoBoard.repair)
            meoBoard = buildMeoBoard(quality, state.catalog ?? [], find, prev + '-01', prev + '-31');
        }
      }
      if (settings.maintenance !== false)
        maintenance = tvMaintItems(
          (await listFieldItems(
            'maintenance',
            new Date(Date.now() - 3 * 864e5).toISOString(),
          )) as FieldItem<MaintenanceTicket>[],
          new Date(),
        );
    } catch (e) {
      console.error('TV · MEO / karbantartás:', e);
    }
    const safety = settings.safety !== false ? tvSafety(settings, today()) : null;
    const celebrations =
      settings.celebrations !== false
        ? tvCelebrations(
            activeEmployees(state).filter(n => !tvHidden.has(employeeKey(n))),
            (state.employeeProfiles ?? {}) as Record<string, { birthday?: string; joined?: string; role?: string }>,
            state.shifts,
            today(),
            employeeKey,
          )
        : null;
    return Response.json(
      {
        safety,
        celebrations,
        meoDaily,
        meoBoard,
        meoItems,
        meoStats,
        maintenance,
        snapshots,
        nextSnapshots,
        planImages,
        toolChanges,
        settings,
        report: tvTeamReport(state, serverTeamReport(state)),
        org: settings.workforce ? orgSlides(state) : [],
        executiveMachines,
        items: activeTvItems(state.tvItems, today()),
        executive,
        refreshedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch {
    return Response.json(
      { error: 'A frissítés nem sikerült. A legutóbb betöltött terv marad látható.' },
      { status: 500 },
    );
  }
}
