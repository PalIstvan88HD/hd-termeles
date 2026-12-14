'use client';
// Üzemi TV · MEO és karbantartás diák: selejt (piros) és javítandó (sárga) tétel egyenként nagy fotóval és a gyártó
// csapat/kolléga képével; havi MEO-összesítő; hibabejelentés egyenként nagy fotóval és állapottal.
import type { EmployeePhotos } from '../../lib/employees';
import type { TvCelebrations, TvMaintItem, TvMeoItem, TvMeoStats, TvSafety } from '../../lib/tv-field';
import type { MeoBoard } from '../../lib/meo-board';
import EmployeeAvatar from '../employee-avatar';
import { MONTHS, num as nf } from '../../lib/format';

const ft = (n: number | null) => (n === null ? '—' : nf(Math.round(n)) + ' Ft');
const photoUrl = (key: string) => '/api/field/photo?key=' + encodeURIComponent(key);
const when = (iso: string) =>
  new Date(iso).toLocaleString('hu-HU', {
    timeZone: 'Europe/Budapest',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function BigPhoto({ k, alt, image }: { k: string | null; alt: string; image?: string }) {
  return (
    <figure className="tvf-photo">
      {k ? (
        <img src={photoUrl(k)} alt={alt} />
      ) : image ? (
        <img src={'/api/catalog/file?key=' + encodeURIComponent(image)} alt={alt} />
      ) : (
        <span>Nincs fotó</span>
      )}
    </figure>
  );
}

export function MeoItemSlide({ item, photos }: { item: TvMeoItem; photos: EmployeePhotos }) {
  const who = item.people.length ? item.people : item.team ? [item.team] : [];
  return (
    <section className={'tvf tvf-meo tvf-' + item.kind}>
      <BigPhoto k={item.photo} alt={item.product} image={item.image} />
      <div className="tvf-info">
        <span className="tvf-badge">{item.kind === 'scrap' ? 'SELEJT' : 'JAVÍTANDÓ'}</span>
        <h2>{item.product}</h2>
        <div className="tvf-qty">
          <strong>{nf(item.qty)}</strong> db
        </div>
        <p className="tvf-defect">{item.defect || 'Hiba megadása nélkül'}</p>
        {item.note && <p className="tvf-note">{item.note}</p>}
        {who.length > 0 && (
          <div className="tvf-who">
            <div className="tvf-faces">
              {who.slice(0, 4).map(n => (
                <EmployeeAvatar key={n} name={n} photos={photos} size="large" />
              ))}
            </div>
            <div>
              <small>Gyártotta</small>
              <b>{item.team || item.people.join(' + ') || 'nincs megadva'}</b>
              {item.team && item.people.length > 0 && <small>{item.people.join(' + ')}</small>}
            </div>
          </div>
        )}
        <small className="tvf-meta">
          {item.code} · {when(item.at)}
          {item.sku ? ' · ' + item.sku : ''}
          {item.serial ? ' · ' + item.serial : ''}
          {item.by ? ' · ellenőrizte: ' + item.by : ''}
        </small>
      </div>
    </section>
  );
}

export function MeoStatsSlide({ s, photos }: { s: TvMeoStats; photos: EmployeePhotos }) {
  const maxTeam = Math.max(1, ...s.teams.map(t => t.scrap + t.repair));
  const maxDefect = Math.max(1, ...s.defects.map(d => d.qty));
  const noTeams = s.teams.every(t => t.name === '—');
  return (
    <section className="tvf-stats">
      <div className="tvf-kpis">
        <div className="tvf-kpi red">
          <span>Selejt</span>
          <strong>{nf(s.scrap)}</strong>
          <small>db · {ft(s.scrapValue)}</small>
        </div>
        <div className="tvf-kpi amber">
          <span>Javítandó</span>
          <strong>{nf(s.repair)}</strong>
          <small>db · {ft(s.repairValue)}</small>
        </div>
        <div className="tvf-kpi green">
          <span>Megfelelt</span>
          <strong>{s.okRate === null ? '—' : nf(s.okRate, 1) + '%'}</strong>
          <small>
            {nf(s.ok)} / {nf(s.checked)} db ellenőrizve
          </small>
        </div>
      </div>
      <div className="tvf-cols">
        {noTeams ? (
          <div className="tvf-panel">
            <h3>Legtöbb hibás termék</h3>
            {!s.products.length && <p className="tvf-empty">Nincs hibás darab.</p>}
            {s.products.slice(0, 6).map(p => (
              <div key={p.name} className="tvf-defrow">
                <b>{p.name}</b>
                <span>
                  <i style={{ width: (p.qty / Math.max(1, s.products[0].qty)) * 100 + '%' }} />
                </span>
                <strong>
                  {nf(p.qty)} db{p.value !== null ? ' · ' + ft(p.value) : ''}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <div className="tvf-panel">
            <h3>Hibás darab csapatonként</h3>
            {!s.teams.length && <p className="tvf-empty">Nincs hibás darab.</p>}
            {s.teams.slice(0, 5).map((t, i) => (
              <div key={t.name} className={'tvf-team' + (i === 0 && t.scrap + t.repair > 0 ? ' top' : '')}>
                <div className="tvf-faces small">
                  {t.people.slice(0, 2).map(n => (
                    <EmployeeAvatar key={n} name={n} photos={photos} size="medium" />
                  ))}
                </div>
                <div className="tvf-bar">
                  <b>{t.name}</b>
                  <span>
                    <i className="scrap" style={{ width: (t.scrap / maxTeam) * 100 + '%' }} />
                    <i className="repair" style={{ width: (t.repair / maxTeam) * 100 + '%' }} />
                  </span>
                </div>
                <strong>
                  {nf(t.scrap)} <em>selejt</em> · {nf(t.repair)} <em>jav.</em>
                  {t.value !== null && <small>{ft(t.value)}</small>}
                </strong>
              </div>
            ))}
          </div>
        )}
        <div className="tvf-panel">
          <h3>Leggyakoribb hibák</h3>
          {!s.defects.length && <p className="tvf-empty">Nincs hibás darab.</p>}
          {s.defects.slice(0, 5).map(d => (
            <div key={d.name} className="tvf-defrow">
              <b>{d.name}</b>
              <span>
                <i style={{ width: (d.qty / maxDefect) * 100 + '%' }} />
              </span>
              <strong>{nf(d.qty)} db</strong>
            </div>
          ))}
          {s.products[0] && (
            <p className="tvf-top">
              Legtöbb hibás termék: <b>{s.products[0].name}</b> · {nf(s.products[0].qty)} db
              {s.products[0].value !== null ? ' · ' + ft(s.products[0].value) : ''}
            </p>
          )}
          {s.unpriced > 0 && (
            <p className="tvf-empty">{nf(s.unpriced)} db-nak nincs ára a cikktörzsben (az értékben nem szerepel).</p>
          )}
        </div>
      </div>
      <AfterworkLine a={s.afterwork} label="A hónapban" />
    </section>
  );
}

export function MaintSlide({ m }: { m: TvMaintItem }) {
  return (
    <section className={'tvf tvf-maint st-' + m.status + (m.priority === 'urgent' ? ' urgent' : '')}>
      <BigPhoto k={m.photo} alt={m.asset} />
      <div className="tvf-info">
        <span className="tvf-badge">{m.statusLabel}</span>
        <h2>{m.asset || m.category}</h2>
        <p className="tvf-defect">
          {m.category}
          {m.fault ? ' · ' + m.fault : ''}
        </p>
        <p className="tvf-note">{m.description}</p>
        <div className="tvf-maint-meta">
          {m.priority === 'urgent' && <span className="tvf-urgent">SÜRGŐS</span>}
          <span>
            Felelős: <b>{m.assignee || 'még nincs'}</b>
          </span>
          <span>Bejelentve: {when(m.at)}</span>
          {m.doneAt && <span>Javítva: {when(m.doneAt)}</span>}
        </div>
        <small className="tvf-meta">{m.code}</small>
      </div>
    </section>
  );
}

const mmdd = (d: string) => `${MONTHS[Number(d.slice(0, 2)) - 1]} ${Number(d.slice(3, 5))}.`;

/** Biztonság: napok baleset nélkül (nagy szám, zöld). */
export function SafetySlide({ s }: { s: TvSafety }) {
  const record = s.record > 0 && s.days > s.record;
  return (
    <section className="tvf-safety">
      <span className="tvf-safety-kicker">Biztonságos munkavégzés</span>
      <strong className="tvf-safety-days">{nf(s.days)}</strong>
      <span className="tvf-safety-label">nap baleset nélkül</span>
      <p>
        Az utolsó baleset: {s.since.replaceAll('-', '. ')}.{' '}
        {record ? <b>Ez az eddigi rekord!</b> : s.record > s.days ? <>Rekord: {nf(s.record)} nap.</> : null}
      </p>
      <p className="tvf-safety-hint">Vigyázzunk egymásra – védőeszköz, rend, figyelem.</p>
    </section>
  );
}

const greet = (b: { name: string; age: number | null }) =>
  `Boldog ${b.age !== null ? b.age + '. ' : ''}születésnapot, ${b.name}!`;

/** Születésnapok (a héten, vagy a legközelebbi), új kollégák (az elmúlt 30 nap) és a legrégebbi kollégák. */
export function CelebrationSlide({ c, photos }: { c: TvCelebrations; photos: EmployeePhotos }) {
  const todays = c.birthdays.filter(b => b.today),
    next = c.next ?? [],
    seniority = c.seniority ?? [],
    panels = [c.birthdays.length || next.length, c.newcomers.length, seniority.length].filter(Boolean).length;
  return (
    <section
      className="tvf-celebrate"
      style={{ gridTemplateColumns: `repeat(${Math.max(1, panels)}, minmax(0, 1fr))` }}
    >
      {c.birthdays.length > 0 && (
        <div className="tvf-panel tvf-cel">
          <h3>🎂 {todays.length === 1 ? greet(todays[0]) : 'Születésnapok a héten'}</h3>
          <div className="tvf-people">
            {c.birthdays.map(b => (
              <div key={b.name} className={'tvf-person' + (b.today ? ' today' : '')}>
                <div className="tvf-faces">
                  <EmployeeAvatar name={b.name} photos={photos} size="large" />
                </div>
                <b>{b.name}</b>
                <small>
                  {b.today ? (todays.length > 1 ? greet(b) : 'ma') : mmdd(b.date)}
                  {!b.today && b.age !== null && <> · {b.age} éves lesz</>}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
      {!c.birthdays.length && next.length > 0 && (
        <div className="tvf-panel tvf-cel">
          <h3>🎂 Legközelebbi születésnap</h3>
          <div className="tvf-people">
            {next.map(b => (
              <div key={b.name} className="tvf-person">
                <div className="tvf-faces">
                  <EmployeeAvatar name={b.name} photos={photos} size="large" />
                </div>
                <b>{b.name}</b>
                <small>
                  {mmdd(b.date)} · {b.days} nap múlva
                  {b.age !== null && <> · {b.age} éves lesz</>}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
      {seniority.length > 0 && (
        <div className="tvf-panel tvf-cel">
          <h3>🏅 Legrégebbi kollégáink</h3>
          <ol className="tvf-seniority">
            {seniority.map(s => (
              <li key={s.name}>
                <EmployeeAvatar name={s.name} photos={photos} />
                <b>{s.name}</b>
                <span>
                  {s.years} év {s.days} nap
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {c.newcomers.length > 0 && (
        <div className="tvf-panel tvf-cel">
          <h3>👋 Üdvözöljük új kollégáinkat!</h3>
          <div className="tvf-people">
            {c.newcomers.map(n => (
              <div key={n.name} className="tvf-person">
                <div className="tvf-faces">
                  <EmployeeAvatar name={n.name} photos={photos} size="large" />
                </div>
                <b>{n.name}</b>
                <small>{n.role || 'új kolléga'}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** Napi MEO-mérleg: ma ellenőrzött, megfelelt %, selejt, javítandó. */
export function MeoDailySlide({ s }: { s: TvMeoStats }) {
  return (
    <section className="tvf-stats">
      <div className="tvf-kpis four">
        <div className="tvf-kpi">
          <span>Ma ellenőrzött</span>
          <strong>{nf(s.checked)}</strong>
          <small>db</small>
        </div>
        <div className="tvf-kpi green">
          <span>Megfelelt</span>
          <strong>{s.okRate === null ? '—' : nf(s.okRate, 1) + '%'}</strong>
          <small>{nf(s.ok)} db</small>
        </div>
        <div className="tvf-kpi red">
          <span>Selejt</span>
          <strong>{nf(s.scrap)}</strong>
          <small>db</small>
        </div>
        <div className="tvf-kpi amber">
          <span>Javítandó</span>
          <strong>{nf(s.repair)}</strong>
          <small>db</small>
        </div>
      </div>
      <div className="tvf-panel">
        <h3>Mai hibák</h3>
        {!s.defects.length && <p className="tvf-empty big">Ma még nem volt hibás darab. 👍</p>}
        {s.defects.slice(0, 5).map(d => (
          <div key={d.name} className="tvf-defrow">
            <b>{d.name}</b>
            <span>
              <i style={{ width: (d.qty / Math.max(1, s.defects[0].qty)) * 100 + '%' }} />
            </span>
            <strong>{nf(d.qty)} db</strong>
          </div>
        ))}
      </div>
      <AfterworkLine a={s.afterwork} label="Ma" />
    </section>
  );
}

/** Utómunka-lista (UtomunkaEsJavitas) összesítője egy sorban. */
function AfterworkLine({ a, label }: { a?: TvMeoStats['afterwork']; label: string }) {
  if (!a || !(a.afterwork + a.repair)) return null;
  const h = a.minutes / 60;
  return (
    <p className="tvf-top tvf-afterwork">
      {label} utómunka: <b>{nf(a.afterwork)} db</b> · javítás: <b>{nf(a.repair)} db</b>
      {a.minutes > 0 && <> · {h >= 1 ? nf(h, 1) + ' óra' : nf(a.minutes) + ' perc'}</>} · megfelelt {nf(a.ok)}, újra
      javításra {nf(a.again)}, selejt {nf(a.scrap)}
    </p>
  );
}

const kgf = (n: number) => (n ? nf(n, n < 10 ? 1 : 0) + ' kg' : '—');
const short = (iso: string) =>
  new Date(iso).toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' });

/** MEO-hibatábla: az időszak hibás darabjai (db, kg, Ft), a legutóbbi hibák képpel és gyártóval, személyes rangsor. */
export function MeoBoardSlide({ b, photos }: { b: MeoBoard; photos: EmployeePhotos }) {
  const maxP = Math.max(1, ...b.people.map(p => p.count));
  return (
    <section className="tvf-stats">
      <div className="tvf-kpis four">
        <div className="tvf-kpi red">
          <span>Hibás darab</span>
          <strong>{nf(b.scrap + b.repair)}</strong>
          <small>
            {nf(b.scrap)} selejt · {nf(b.repair)} javításra
          </small>
        </div>
        <div className="tvf-kpi amber">
          <span>Selejt súlya</span>
          <strong>{nf(b.kg, b.kg < 10 ? 1 : 0)}</strong>
          <small>kg</small>
        </div>
        <div className="tvf-kpi red">
          <span>Érték</span>
          <strong>{b.value === null ? '—' : nf(Math.round(b.value / 1000)) + ' e'}</strong>
          <small>{ft(b.value)}</small>
        </div>
        <div className="tvf-kpi green">
          <span>Megfelelt</span>
          <strong>{b.okRate === null ? '—' : nf(b.okRate, 1) + '%'}</strong>
          <small>
            {nf(b.ok)} / {nf(b.checked)} db ellenőrizve
          </small>
        </div>
      </div>
      <div className="tvf-cols">
        <div className="tvf-panel">
          <h3>Legutóbbi hibák</h3>
          {!b.items.length && <p className="tvf-empty big">Nincs hibás darab. 👍</p>}
          {b.items.map(d => (
            <div key={d.id} className={'tvf-mb ' + d.result}>
              <figure>
                {d.image ? <img src={'/api/catalog/file?key=' + encodeURIComponent(d.image)} alt="" /> : <span>—</span>}
              </figure>
              <div>
                <b>{d.product}</b>
                <small>
                  <em>{d.label}</em> · {d.defect || 'hiba megadása nélkül'}
                  {d.note ? ' · ' + d.note : ''}
                </small>
                <small className="tvf-mb-who">
                  {d.people.length ? (
                    <>
                      <span className="tvf-faces small">
                        {d.people.slice(0, 3).map(n => (
                          <EmployeeAvatar key={n} name={n} photos={photos} size="small" />
                        ))}
                      </span>
                      {d.people.join(', ')}
                      {d.made ? ' · gyártva ' + short(d.made + 'T12:00:00Z') : ''}
                    </>
                  ) : (
                    'Gyártó: nincs gyártási adat'
                  )}
                </small>
              </div>
              <strong>
                {kgf(d.kg ?? 0)}
                <small>{ft(d.value)}</small>
                <small>{short(d.at)}</small>
              </strong>
            </div>
          ))}
        </div>
        <div className="tvf-panel">
          <h3>Személyes rangsor · hibás darab</h3>
          {!b.people.length && <p className="tvf-empty">Nincs gyártóhoz köthető hiba.</p>}
          {b.people.slice(0, 7).map((p, i) => (
            <div key={p.name} className={'tvf-team' + (i === 0 ? ' top' : '')}>
              <div className="tvf-faces small">
                <EmployeeAvatar name={p.name} photos={photos} size="medium" />
              </div>
              <div className="tvf-bar">
                <b>{p.name}</b>
                <span>
                  <i className="scrap" style={{ width: (p.scrap / maxP) * 100 + '%' }} />
                  <i className="repair" style={{ width: ((p.count - p.scrap) / maxP) * 100 + '%' }} />
                </span>
              </div>
              <strong>
                {nf(p.count)} <em>db</em>
                <small>
                  {kgf(p.kg)} · {ft(p.value)}
                </small>
              </strong>
            </div>
          ))}
          {b.defects[0] && (
            <p className="tvf-top">
              Leggyakoribb hiba: <b>{b.defects[0].name}</b> · {nf(b.defects[0].count)} db
            </p>
          )}
          <p className="tvf-empty">
            A gyártó a gyártási adatokból: a termék utolsó öntése az ellenőrzés előtti 7 napban.
            {b.unknownMaker > 0 && ` ${nf(b.unknownMaker)} hibás darabhoz nincs gyártási adat.`}
          </p>
        </div>
      </div>
    </section>
  );
}
