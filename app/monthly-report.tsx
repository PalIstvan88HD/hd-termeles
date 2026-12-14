'use client';
// Havi kimutatás egy oldalon: a kategóriát az oldal tetején lévő csempék választják (page.tsx → almenü).
// Minden kimutatás egyszer szerepel; a vezetői diák a saját kategóriájukban jelennek meg, a Prezentáció csempe
// pedig a bemutatóba vett diákat vetíti / nyomtatja.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  ChartColumn,
  ChevronRight,
  Download,
  Medal,
  Factory,
  Layers,
  ListOrdered,
  Store,
  Target,
  Users,
  Wrench,
  ShieldCheck,
} from 'lucide-react';
import { budapestToday, arms, type Actual, type State } from '../lib/model';
import { productionTotal, filterProduction, periodRows, validReportRange, type HistoryData } from '../lib/report';
import { managementMonths } from '../lib/management-report';
import AfterworkReport from './afterwork-report';
import ManagementCharts from './management-charts';
import YearCompareChart from './year-compare-chart';
import ToolChangesPanel from './tool-changes-panel';
import ReportTrends from './report-trends';
import SalesReportPanel from './sales-report-panel';
import ReportToplists from './report-toplists';
import TeamPerformance from './team-performance';
import ReportBlock from './report-block';
import MeoReport from './meo-report';
import InfoDot from './info-dot';
import { monthlyExportRows } from '../lib/export-rows';
import { PlanActualPanel, QualityPanel } from './report-analytics';
import PeriodPicker, { quickPeriods } from './period-picker';
import Choice, { machineOptions } from './choice';
import type { SlideId } from './executive-report';
const ExecutiveReport = lazy(() => import('./executive-report'));
const number = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
const display = (n: number, available: boolean) => (available ? number(n) : '—');

import { reportViews, type ReportView } from '../lib/report-views';

export default function MonthlyReport({
  records,
  history,
  dataVersion,
  data,
  view = 'overview',
}: {
  records: Actual[];
  history: HistoryData | null;
  dataVersion: string;
  data: State;
  /** A kategóriát az oldal tetején lévő almenü-csempék választják. */
  view?: ReportView;
}) {
  const materials = data.materialImports ?? [];
  const allDates = useMemo(
    () => [...records.map(r => r.date), ...materials.flatMap(b => [b.from, b.to])].sort(),
    [records, data.materialImports],
  );
  const first = allDates[0] ?? budapestToday(),
    latest = allDates.at(-1) ?? first;
  // A kiválasztott gyors időszak (pl. „Előző hónap”) új adat érkezésekor is az aktuális hónapra áll.
  const initial = quickPeriods(first, latest).find(p => p.key === 'last-month') ?? { from: first, to: latest };
  const [from, setFrom] = useState(initial.from),
    [to, setTo] = useState(initial.to),
    [preset, setPreset] = useState<string | null>('last-month'),
    [machine, setMachine] = useState('Mind'),
    [arm, setArm] = useState('Mind'),
    [error, setError] = useState('');
  useEffect(() => {
    const p = preset && quickPeriods(first, latest).find(x => x.key === preset);
    if (p) {
      setFrom(p.from);
      setTo(p.to);
    }
  }, [first, latest, preset]);
  const valid = validReportRange(from, to),
    availableArms = arms.filter(a => machine === 'Mind' || a.machine === machine),
    scope = arm !== 'Mind' ? arm : machine === 'Mind' ? 'Összes öntőgép' : machine,
    execScope = machine === 'Mind' ? 'Összes öntőgép' : machine,
    armFilter = view === 'production' || view === 'quality';
  const monthly = useMemo(
    () => managementMonths(records, materials, from, to, machine, arm),
    [records, data.materialImports, from, to, machine, arm],
  );
  // Piac nézetben a gyártási előrejelzés (teljes történeti idősor), máshol az időszak havi adatai kerülnek Excelbe.
  async function exportReport() {
    try {
      const { downloadExcel } = await import('../lib/excel');
      if (view === 'market') {
        const { productionForecast, forecastExportRows } = await import('../lib/production-forecast');
        const asOf = budapestToday();
        downloadExcel(
          forecastExportRows(productionForecast(records, asOf, machine, 'Mind'), execScope, asOf),
          'rotatech-gyartasi-elorejelzes.xlsx',
        );
      } else downloadExcel(monthlyExportRows(monthly, scope), `rotatech-havi-kimutatas-${from}-${to}.xlsx`);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const exec = (only: SlideId[] | undefined, mode: 'slides' | 'picker' = 'slides', collapsed: SlideId[] = []) =>
    valid && (
      <Suspense fallback={<div className="notice">Betöltés…</div>}>
        <ExecutiveReport
          from={from}
          to={to}
          machine={machine}
          scope={execScope}
          only={only}
          mode={mode}
          collapsed={collapsed}
        />
      </Suspense>
    );
  const a = armFilter ? arm : 'Mind';
  return (
    <div className="monthly-report">
      <div className="report-titlebar">
        <img src="/rotatech-logo.png" alt="HD-Rotatech" />
        <div>
          <span>
            KIMUTATÁS · {reportViews.find(v => v.key === view)?.label.toLocaleUpperCase('hu')}
            <InfoDot
              text={`Forrás: ${history?.source ?? 'NormaX-gyűjtő'} és a napi importok; alapanyag: külön költségexport. A „—” hiányzó adat. Részidőszakot nem vetítünk teljes hónapra.`}
            />
          </span>
          <h2>
            {from} – {to}
          </h2>
          <p>{armFilter ? scope : execScope}</p>
        </div>
      </div>
      <div className="filter-bar">
        <PeriodPicker
          from={from}
          to={to}
          first={first}
          latest={latest}
          onChange={(f, t, preset) => {
            setPreset(preset);
            setFrom(f);
            setTo(t);
          }}
        />
        <div className="filter-bar-row">
          <Choice
            label="Gép"
            value={machine}
            options={machineOptions}
            onChange={m => {
              setMachine(m);
              setArm('Mind');
            }}
          />
          {machine !== 'Mind' && armFilter && (
            <Choice
              label="Öntőkar"
              size="sm"
              value={arm}
              options={[
                { value: 'Mind', label: 'Minden kar' },
                ...availableArms.map(x => ({ value: x.id, label: x.id })),
              ]}
              onChange={setArm}
            />
          )}
          <button
            className="button filter-bar-action"
            disabled={!valid}
            onClick={exportReport}
            title={
              view === 'market'
                ? 'Gyártási előrejelzés Excelben, a teljes történeti időszakra'
                : 'Az időszak havi adatai Excelben'
            }
          >
            <Download size={15} />
            Excel
          </button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {!valid && <div className="error">Érvényes dátumtól–dátumig időszak szükséges.</div>}
      {valid && (
        <div className={'report-view report-view-' + view}>
          {view === 'overview' && <>{exec(['summary', 'trend'])}</>}
          {view === 'presentation' && exec(undefined, 'picker')}
          {view === 'overview' && (
            <ReportBlock
              Icon={Medal}
              title="Toplisták"
              info="Minden rangsor egy helyen a kiválasztott időszakra és gépre. Kollégáknál csak az aktív kollégák szerepelnek; a csapatoknál a két tag számai összeadva (a később létrehozott csapatok visszamenőleg is érvényesek)."
            >
              <ReportToplists
                titled
                only={[
                  'products',
                  'employee-loads',
                  'afterwork-products',
                  'arms',
                  'employees',
                  'team-products',
                  'team-loads',
                  'tool-arms',
                  'tool-employees',
                  'team-tools',
                  'afterwork-employees',
                ]}
                from={from}
                to={to}
                machine={machine}
                arm="Mind"
                dataVersion={dataVersion}
              />
            </ReportBlock>
          )}
          {view === 'production' && (
            <>
              <ReportBlock
                Icon={ChartColumn}
                title="Havi termelés"
                info="Karszám, leöntött darab, alapanyag kg és utómunka havonta. A karszám és a darab a választott gépre/karra vonatkozik; az alapanyag és az utómunka teljes üzemi érték. Hiányzó adat: „—”, nem nulla."
              >
                <ManagementCharts
                  records={records}
                  materials={materials}
                  from={from}
                  to={to}
                  machine={machine}
                  arm={arm}
                />
              </ReportBlock>
              <ReportBlock
                Icon={CalendarRange}
                title="Hónapok évenként"
                defaultOpen={false}
                info="Karszám és leöntött darab havonta, minden hónapban egymás mellett az elmúlt évek oszlopaival – így látszik a változás az előző évek azonos hónapjához képest. A gép- és karszűrést követi."
              >
                <YearCompareChart records={records} materials={materials} to={to} machine={machine} arm={arm} />
              </ReportBlock>
              {arm === 'Mind' && exec(['efficiency'], 'slides', ['efficiency'])}
              <div>
                <ReportBlock
                  Icon={Factory}
                  title="Gépek és öntőkarok"
                  defaultOpen={false}
                  info="Gépenként lenyitható havi karszám, darabszám és szerszámcsere; a hónapra kattintva öntőkaronként."
                >
                  {['Ferry', 'Orex', 'RisingSun']
                    .filter(m => machine === 'Mind' || machine === m)
                    .map(m => (
                      <MachineHistory key={m} machine={m} records={records} from={from} to={to} arm={arm} />
                    ))}
                </ReportBlock>
              </div>
              <ReportBlock
                Icon={Wrench}
                title="Szerszámcserék (tény, NormaX)"
                defaultOpen={false}
                info="A NormaX „Szerszámcsere” fázisa: összesen, gépenként, naponta, valamint a leggyakrabban cserélt öntőkarok és termékek."
              >
                <ToolChangesPanel records={records} from={from} to={to} machine={machine} />
              </ReportBlock>
              <ReportBlock
                Icon={Target}
                title="Terv–tény"
                defaultOpen={false}
                info="Az öntésterv napi céljai a NormaX szerint leöntött darabszámhoz mérve, öntőkaronként és hetente."
              >
                <PlanActualPanel data={data} records={records} from={from} to={to} machine={machine} arm={arm} />
              </ReportBlock>
            </>
          )}
          {view === 'quality' && (
            <ReportBlock
              Icon={ShieldCheck}
              title="Minőség és selejt"
              info="Havi selejtarány a NormaX-ból és a Minőségügyben rögzített hibaokok Pareto-sorrendben."
            >
              <QualityPanel data={data} records={records} from={from} to={to} machine={machine} arm={a} />
            </ReportBlock>
          )}
          {view === 'quality' && (
            <ReportBlock
              Icon={ShieldCheck}
              title="MEO-ellenőrzés: selejt és javítandó"
              info="A PDA-s MEO-ellenőrzések a választott időszakban: selejt és javítandó darabban és értékben, csapatonként, kollégánként, hibánként, termékenként."
            >
              <MeoReport data={data} from={from} to={to} />
            </ReportBlock>
          )}
          {view === 'people' && (
            <>
              {exec(['people', 'teams'])}
              <ReportBlock
                Icon={Wrench}
                title="Utómunka dolgozónként"
                defaultOpen={false}
                info="Utómunka-1, teljes üzem: dolgozó, nap és munkafázis szerint. Műveleti darab: ugyanaz a termék több műveletben is szerepelhet."
              >
                <AfterworkReport from={from} to={to} dataVersion={dataVersion} defaultGroup="employee" />
              </ReportBlock>
              <div>
                <ReportBlock
                  Icon={Users}
                  title="Csapatok napi bontásban"
                  defaultOpen={false}
                  info="Gépkezelő csapatok napi és havi normateljesítése a kiválasztott időszak utolsó napjáig."
                >
                  <TeamPerformance
                    date={to}
                    version={JSON.stringify([
                      data.productionTeams,
                      data.machineTeamNorms,
                      data.imports.map(b => b.id),
                      data.teamMaterials,
                    ])}
                  />
                </ReportBlock>
              </div>
            </>
          )}
          {view === 'production' && (
            <>
              {exec(['products'])}
              <div>
                <ReportBlock
                  Icon={Layers}
                  title="Fedelek"
                  defaultOpen={false}
                  info="Fedélöntés (gép- és karszűréssel) és fedél-utómunka (teljes üzem), fedéltípusonként."
                >
                  <ReportToplists mode="lids" from={from} to={to} machine={machine} arm={a} dataVersion={dataVersion} />
                </ReportBlock>
              </div>
            </>
          )}
          {view === 'market' && (
            <>
              {exec(['forecast'])}
              <ReportBlock
                Icon={Store}
                title="Rendelések és termékkilátások"
                defaultOpen={false}
                info="Rendelések, gyártás, terv és predikció termékenként, közös grafikonnal."
              >
                <SalesReportPanel
                  from={from}
                  to={to}
                  asOf={budapestToday()}
                  dataVersion={dataVersion}
                />
              </ReportBlock>
              <ReportBlock
                Icon={ListOrdered}
                title="Rendelésállomány"
                info="Az Adatimport → Rendelések listái alapján, a termelési dátumszűréstől függetlenül."
              >
                <ReportTrends data={data} />
              </ReportBlock>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MachineHistory({
  machine,
  records,
  from,
  to,
  arm,
}: {
  machine: string;
  records: Actual[];
  from: string;
  to: string;
  arm: string;
}) {
  const [open, setOpen] = useState<string[]>([]);
  const monthly = useMemo(
    () => periodRows(records, from, to, 'month', machine, arm),
    [records, from, to, machine, arm],
  );
  const selected = filterProduction(records, from, to, machine, arm),
    total = productionTotal(selected),
    ids = arms.filter(a => a.machine === machine && (arm === 'Mind' || a.id === arm));
  return (
    <details className="machine-history">
      <summary>
        <strong>{machine}</strong>
        <span>
          {display(total.loads, total.hasLoads)} kar · {display(total.products, total.hasProducts)} termék
        </span>
      </summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Hónap / öntőkar</th>
              <th className="num">Karszám</th>
              <th className="num">Termékdarabszám</th>
              <th className="num">Szerszámcsere</th>
            </tr>
          </thead>
          <tbody>
            {monthly.flatMap(p => {
              const rows = [
                <tr key={p.key} className="machine-month">
                  <td>
                    <button
                      className="button"
                      aria-expanded={open.includes(p.key)}
                      onClick={() => setOpen(open.includes(p.key) ? open.filter(k => k !== p.key) : [...open, p.key])}
                    >
                      <ChevronRight size={14} />
                      {p.key} · karok
                    </button>
                  </td>
                  <td className="num">{display(p.loads, p.hasLoads)}</td>
                  <td className="num">{display(p.products, p.hasProducts)}</td>
                  <td className="num">{display(p.changes, p.hasChanges)}</td>
                </tr>,
              ];
              if (open.includes(p.key))
                for (const a of ids) {
                  const t = productionTotal(selected.filter(r => r.date.startsWith(p.key) && r.arm === a.id));
                  rows.push(
                    <tr key={p.key + a.id}>
                      <td className="arm-indent">{a.id}</td>
                      <td className="num">{display(t.loads, t.hasLoads)}</td>
                      <td className="num">{display(t.products, t.hasProducts)}</td>
                      <td className="num">{display(t.changes, t.hasChanges)}</td>
                    </tr>,
                  );
                }
              return rows;
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
