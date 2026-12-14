'use client';
// Üzemi TV – teljesítménydiák. Minden dia egy képernyőre fér (a hosszú listák több diára bomlanak), a csapatoknál nagy
// fényképekkel; csak a gépkezelő csapatok szerepelnek (a szerver szűri: lib/tv-data.ts).
import type { TvSettings } from '../../lib/production-teams';
import type { TeamScore } from '../../lib/production-teams';
import type { TvTeamReport, OrgSlide } from '../../lib/tv-data';
import type { EmployeePhotos } from '../../lib/employees';
import EmployeeAvatar from '../employee-avatar';

export type PerformanceSlide = {
  key: string;
  kind:
    | 'machines'
    | 'teams'
    | 'team-year'
    | 'norms'
    | 'monthly'
    | 'monthly-podium'
    | 'monthly-rest'
    | 'quality'
    | 'monthly-machines'
    | 'workforce'
    | 'org'
    | 'materials';
  title: string;
  page: number;
  /** gépenkénti diáknál a gép */
  machine?: string;
  /** a dia tételei (csapatok) */
  teams?: TeamScore[];
  org?: OrgSlide;
};
const MACHINES = ['Ferry', 'Orex', 'RisingSun'];
const chunk = <T,>(rows: T[], size: number) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, i * size + size));
/** A csapat fő gépe (több gépen dolgozó csapatnál az, ahol a legtöbb kart öntötte). */
const mainMachine = (t: TeamScore) =>
  [...(t.machines ?? [])].sort((a, b) => b.loads - a.loads)[0]?.machine ?? t.machine.split(' / ')[0];

export function performanceSlides(report: TvTeamReport | null, settings: TvSettings, org: OrgSlide[] = []) {
  if (!report) return [];
  const out: PerformanceSlide[] = [];
  const push = (s: Omit<PerformanceSlide, 'key'>) =>
    out.push({ ...s, key: s.kind + ':' + (s.machine ?? '') + ':' + s.page });
  const daily = report.daily.teams;
  if (settings.machines) push({ kind: 'machines', title: 'Napi teljesítmény · gépenként', page: 0 });
  if (settings.teams)
    for (const m of MACHINES) {
      const rows = daily
        .filter(t => mainMachine(t) === m)
        .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || b.loads - a.loads);
      chunk(rows, 3).forEach((teams, page) =>
        push({ kind: 'teams', title: `Napi teljesítmény · ${m}`, page, machine: m, teams }),
      );
    }
  if (settings.teams && report.yearly.teams.length)
    chunk(report.yearly.teams, 5).forEach((teams, page) =>
      push({ kind: 'team-year', title: `Csapatteljesítmény · ${report.yearFrom.slice(0, 4)}`, page, teams }),
    );
  if (settings.norms && daily.length)
    chunk(daily, 6).forEach((teams, page) => push({ kind: 'norms', title: 'Napi normateljesítés', page, teams }));
  if (settings.monthly && report.leader) {
    push({ kind: 'monthly', title: 'Havi legjobb csapat', page: 0 });
    if (report.ranking.length > 1)
      push({ kind: 'monthly-podium', title: 'Havi 2. és 3. helyezett', page: 0, teams: report.ranking.slice(1, 3) });
    chunk(report.ranking.slice(3), 5).forEach((teams, page) =>
      push({ kind: 'monthly-rest', title: 'Havi csapatrangsor', page, teams }),
    );
  }
  if (settings.quality && report.quality.length)
    chunk(report.quality, 4).forEach((_, page) =>
      push({ kind: 'quality', title: 'Minőségügy · havi hibabejegyzések', page }),
    );
  if (settings.monthlyMachines) push({ kind: 'monthly-machines', title: 'Havi gépteljesítmény', page: 0 });
  // a munkakörök helyett a szervezeti felépítés: vezetőnként egy dia
  if (settings.workforce)
    org.forEach((o, page) => push({ kind: 'org', title: 'Szervezeti felépítés · ' + o.manager.role, page, org: o }));
  if (settings.materials && report.materialTrend.some(p => p.kg !== null))
    push({ kind: 'materials', title: 'Alapanyag-felhasználás · 6 hónap', page: 0 });
  return out;
}

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
const pct = (n: number | null) => (n === null ? '—' : fmt(Math.round(n * 10) / 10) + '%');

function Faces({ names, photos, size }: { names: string[]; photos: EmployeePhotos; size: 'm' | 'l' | 'xl' }) {
  return (
    <span className={'tv-faces tv-faces-' + size}>
      {names.map(n => (
        <EmployeeAvatar key={n} name={n} photos={photos} size="large" />
      ))}
    </span>
  );
}

export default function PerformanceSlideView({
  slide,
  report,
  photos,
}: {
  slide: PerformanceSlide;
  report: TvTeamReport;
  photos: EmployeePhotos;
}) {
  const machineRows = slide.kind === 'monthly-machines' ? report.monthlyMachines : report.machines;
  const subtitle =
    slide.kind === 'org'
      ? 'KI KINEK VAN BEOSZTVA'
      : slide.kind === 'team-year'
        ? `${report.yearFrom} – ${report.date} · ÉVES ÖSSZESÍTÉS`
        : slide.kind === 'quality'
          ? `${report.qualityFrom} – ${report.qualityTo} · MINŐSÉGÜGYI NAPLÓ`
          : (['monthly', 'monthly-podium', 'monthly-rest', 'monthly-machines'].includes(slide.kind)
              ? report.month + ' – '
              : '') +
            report.date +
            ' · TERMELÉSI ADATNAP';
  return (
    <main className={'tv-performance tv-perf-' + slide.kind}>
      <div className="tv-section-title">
        <span>{subtitle}</span>
      </div>
      {slide.kind === 'machines' || slide.kind === 'monthly-machines' ? (
        <div className="tv-machine-scores">
          {machineRows.map(m => (
            <section key={m.machine}>
              <h2>{m.machine}</h2>
              <div className="tv-machine-metrics">
                <div>
                  <span>Karszám</span>
                  <strong>{m.hasLoads ? fmt(m.loads) : '—'}</strong>
                </div>
                <div>
                  <span>Darab</span>
                  <strong>{m.hasProducts ? fmt(m.products) : '—'}</strong>
                </div>
              </div>
              {(['loads', 'products'] as const).map(key => (
                <div className="tv-machine-bar" key={key}>
                  <label>{key === 'loads' ? 'Kemencébe küldött kar' : 'Leöntött darab'}</label>
                  <div>
                    <i style={{ width: (m[key] / Math.max(1, ...machineRows.map(x => x[key]))) * 100 + '%' }} />
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : slide.kind === 'teams' || slide.kind === 'team-year' || slide.kind === 'monthly-rest' ? (
        <div className={'tv-team-rows' + (slide.kind === 'teams' ? ' big' : '')}>
          {(slide.teams ?? []).map((t, i) => (
            <div key={t.id} className="tv-team-row">
              <b className="tv-rank">
                {slide.kind === 'teams' ? '' : slide.page * 5 + i + (slide.kind === 'monthly-rest' ? 4 : 1) + '.'}
              </b>
              <Faces names={t.members} photos={photos} size={slide.kind === 'teams' ? 'l' : 'm'} />
              <div className="tv-team-name">
                <strong>{t.members.join(' + ')}</strong>
                <span>
                  {slide.kind === 'teams' ? '' : mainMachine(t) + ' · '}
                  {fmt(t.loads)} kar · {fmt(t.products)} db
                  {slide.kind !== 'teams' ? ` · ${t.days} nap` : ''}
                </span>
              </div>
              <div className="tv-team-track">
                <i
                  className={t.percent !== null && t.percent >= 100 ? 'met' : ''}
                  style={{ width: Math.min(100, (t.percent ?? 0) / 1.5) + '%' }}
                />
                <em style={{ left: 100 / 1.5 + '%' }} />
              </div>
              <strong className={'tv-team-pct' + (t.percent !== null && t.percent >= 100 ? ' met' : '')}>
                {pct(t.percent)}
              </strong>
            </div>
          ))}
          {!slide.teams?.length && <p className="tv-empty-note">Ezen a gépen még nincs csapatadat erre a napra.</p>}
        </div>
      ) : slide.kind === 'norms' ? (
        <div className="tv-norm-cards">
          {(slide.teams ?? []).map(t => {
            const met = t.percent !== null && t.percent >= 100;
            return (
              <div key={t.id} className={met ? 'met' : t.percent === null ? 'none' : 'pending'}>
                <Faces names={t.members} photos={photos} size="m" />
                <strong>{t.members.join(' + ')}</strong>
                <span>
                  {t.percent === null ? 'Nincs teljes napi norma' : met ? '✓ Elérte a normát' : 'Még nem érte el'}
                </span>
                <small>
                  {mainMachine(t)} · {fmt(t.loads)} / {fmt(t.expected)} kar
                </small>
              </div>
            );
          })}
        </div>
      ) : slide.kind === 'monthly' ? (
        report.leader ? (
          <section className="tv-champion-big">
            <span className="tv-star">★ HAVI ELSŐ</span>
            <Faces names={report.leader.members} photos={photos} size="xl" />
            <h2>{report.leader.members.join(' + ')}</h2>
            <p>
              <strong>{pct(report.leader.percent)}</strong> normateljesítés · {fmt(report.leader.loads)} kar ·{' '}
              {fmt(report.leader.products)} db · {mainMachine(report.leader)}
            </p>
          </section>
        ) : null
      ) : slide.kind === 'monthly-podium' ? (
        <div className="tv-podium">
          {(slide.teams ?? []).map((t, i) => (
            <section key={t.id}>
              <span className="tv-star">{i + 2}. HELY</span>
              <Faces names={t.members} photos={photos} size="l" />
              <h2>{t.members.join(' + ')}</h2>
              <p>
                <strong>{pct(t.percent)}</strong> · {fmt(t.loads)} kar · {mainMachine(t)}
              </p>
            </section>
          ))}
        </div>
      ) : slide.kind === 'org' && slide.org ? (
        <section className="tv-org">
          <div className="tv-org-manager">
            <Faces names={[slide.org.manager.name]} photos={photos} size="l" />
            <div>
              <strong>{slide.org.manager.name}</strong>
              <span>{slide.org.manager.role}</span>
            </div>
          </div>
          <div className="tv-org-arrow" aria-hidden="true">
            ↓
          </div>
          <div
            className="tv-org-reports"
            style={{
              gridTemplateColumns: `repeat(${Math.min(5, Math.max(1, slide.org.reports.length))}, minmax(0,1fr))`,
            }}
          >
            {slide.org.reports.map(r => (
              <div key={r.name + r.role} className="tv-org-person">
                <Faces names={[r.name]} photos={photos} size={slide.org!.reports.length > 10 ? 'm' : 'l'} />
                <strong>{r.name}</strong>
                <span>
                  {r.role || 'Munkakör nincs megadva'}
                  {r.group ? ' · ' + r.group : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : slide.kind === 'materials' ? (
        <div className="tv-material-trend">
          {report.materialTrend.map(p => (
            <section key={p.month}>
              <strong>{fmt(p.kg)} kg</strong>
              <div>
                <i
                  style={{
                    height:
                      p.kg === null
                        ? '0%'
                        : Math.max(1, (p.kg / Math.max(1, ...report.materialTrend.map(p => p.kg ?? 0))) * 100) + '%',
                  }}
                />
              </div>
              <span>
                {p.month}
                {p.partial ? ' · részleges' : ''}
              </span>
            </section>
          ))}
        </div>
      ) : (
        <div className="tv-quality-grid">
          {report.quality.slice(slide.page * 4, slide.page * 4 + 4).map(q => (
            <article key={q.id}>
              <strong>
                {q.qty} db hibás · {q.product}
              </strong>
              <p>{q.defect}</p>
              <span>
                {q.date} · {q.team} · {q.machine}
              </span>
              <small>{q.members.join(' + ')}</small>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
