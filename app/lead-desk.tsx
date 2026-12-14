'use client';
// Gép · Termelés · Műszakvezetés: a PDA-ról jövő műszakátadások, jelenlét (késés, hiányzás, beteg, védőeszköz),
// öntéstervi visszajelzések és munkalapkérések nyugtázása, szabadságkeret kollégánként, a PDA-csempe PIN-kódja.
import { budapestToday, dateAdd } from '../lib/model';
import { useCallback, useEffect, useState } from 'react';
import {
  approvalLabels,
  approvalOf,
  leadDates,
  type LeaveApproval,
  attendanceLabels,
  changeLabels,
  handoverItems,
  leadAreaOf,
  leadAreas,
  leadShifts,
  type Attendance,
  type Handover,
  type LeadArea,
  type LeadRecord,
  type Leave,
  type PlanChange,
  type Worksheet,
  type leadSummary,
  type DutyRow,
} from '../lib/lead';

type Balance = { name: string; allowance: number | null; used: number; planned: number; pending: number; left: number | null };
type Desk = { records: LeadRecord[]; summary: ReturnType<typeof leadSummary>; pinSet: boolean; hrEmail?: string; year: string; leave: Balance[]; leaves: LeadRecord<Leave>[]; compliance: DutyRow[] };
const today = budapestToday;
const huDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short' });
async function post(body: object) {
  const r = await fetch('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw Error(j.error ?? 'A művelet nem sikerült.');
  return j;
}
const sections = [
  ['day', 'Napi áttekintés'],
  ['duty', 'Teljesítés'],
  ['requests', 'Visszajelzések'],
  ['attendance', 'Jelenlét'],
  ['handover', 'Műszakátadás'],
  ['leave', 'Szabadság'],
  ['setup', 'Beállítások'],
] as const;

export default function LeadDesk({ shifts = [] }: { shifts?: { date: string; shift: string; area: string; name: string; status: string }[] }) {
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01'),
    [to, setTo] = useState(today),
    [section, setSection] = useState<(typeof sections)[number][0]>('day'),
    [data, setData] = useState<Desk | null>(null),
    [error, setError] = useState(''),
    [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/lead?view=desk&from=${from}&to=${to}`, { cache: 'no-store' });
      const j = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(j.error);
      setData(j as Desk);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Nem tölthető be.');
    }
  }, [from, to]);
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  const run = async (body: object, ok: string) => {
    try {
      await post(body);
      setMsg(ok);
      setError('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const s = data?.summary;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Műszakvezetés</h2>
          <p>
            A műszakvezető a PDA-n rögzíti (<b>/m</b> → Műszakvezetés). A betegszabadság és a szabadság a műszakbeosztásba is
            átkerül.
          </p>
        </div>
        <div className="segmented" role="tablist">
          {sections.map(([k, label]) => (
            <button key={k} type="button" className={section === k ? 'selected' : ''} onClick={() => setSection(k)}>
              {label}
              {k === 'duty' && data && data.compliance.some(c => c.state === 'missing')
                ? ` (${data.compliance.filter(c => c.state === 'missing').length} hiányos)`
                : ''}
              {k === 'requests' && s && s.openChanges + s.openWorksheets ? ` (${s.openChanges + s.openWorksheets})` : ''}
              {k === 'leave' && data && data.leaves.some(l => approvalOf(l.data) === 'pending')
                ? ` (${data.leaves.filter(l => approvalOf(l.data) === 'pending').length})`
                : ''}
            </button>
          ))}
        </div>
      </div>
      {section === 'day' && <DayOverview shifts={shifts} />}
      {section !== 'day' && (
      <div className="filters">
        <label className="field">
          <span>Időszak eleje</span>
          <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Vége</span>
          <input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} />
        </label>
        <button type="button" className="button" onClick={() => (setFrom(today()), setTo(today()))}>
          Ma
        </button>
        <button type="button" className="button" onClick={() => (setFrom(today().slice(0, 8) + '01'), setTo(today()))}>
          E hónap
        </button>
        <MonthPdf hrEmail={data?.hrEmail ?? ''} />
      </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          {msg}
        </div>
      )}
      {s && section !== 'day' && (
        <div className="stats ops-stats">
          {(
            [
              ['Ellenőrzött jelenlét', s.checked, 'fő·műszak'],
              ['Késés', s.late, s.lateMin + ' perc összesen'],
              ['Nem jött be', s.absent, 'alkalom'],
              ['Betegszabadság', s.sick, 'fő·nap (PDA)'],
              ['Védőeszköz hiányzott', s.ppeMissing, 'alkalom'],
              ['Lezárt műszakátadás', s.handovers, s.handoverIssues + ' hiányosság'],
            ] as const
          ).map(([k, v, u]) => (
            <div key={k} className="stat">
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
      )}
      {data && section === 'duty' && <DutySection rows={data.compliance} />}
      {data && section === 'requests' && <Requests records={data.records} run={run} />}
      {data && section === 'attendance' && <AttendanceSection data={data} />}
      {data && section === 'handover' && <HandoverSection records={data.records} />}
      {data && section === 'leave' && <LeaveSection data={data} run={run} />}
      {data && section === 'setup' && (
        <>
          <PinSection pinSet={data.pinSet} run={run} />
          <HrEmailSection key={data.hrEmail ?? ''} email={data.hrEmail ?? ''} run={run} />
        </>
      )}
    </section>
  );
}

function Requests({ records, run }: { records: LeadRecord[]; run: (b: object, ok: string) => Promise<void> }) {
  const items = records.filter(r => r.kind === 'change' || r.kind === 'worksheet');
  const [reply, setReply] = useState<Record<string, string>>({});
  if (!items.length) return <p className="footnote ld-wrap">Nincs öntéstervi visszajelzés vagy munkalapkérés az időszakban.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Nap / műszak</th>
            <th>Típus</th>
            <th>Kar</th>
            <th>Termék</th>
            <th>Megjegyzés</th>
            <th>Küldte</th>
            <th>Állapot</th>
          </tr>
        </thead>
        <tbody>
          {items.map(r => {
            const d = r.data as Partial<PlanChange & Worksheet>;
            const done = r.status === 'done';
            return (
              <tr key={r.id}>
                <td>
                  {huDate(r.date)} · {r.shift}
                </td>
                <td>
                  <b>{r.kind === 'worksheet' ? 'Munkalapkérés' : changeLabels[d.type!]}</b>
                </td>
                <td>
                  {d.arm || r.area}
                  {d.toArm ? ' → ' + d.toArm : ''}
                </td>
                <td>
                  {d.product}
                  {d.sku ? ` (${d.sku})` : ''}
                  {d.qty ? ` · ${d.qty} db` : ''}
                </td>
                <td>{d.note}</td>
                <td>{r.by}</td>
                <td>
                  {done ? (
                    <>
                      <span className="badge neutral">{r.kind === 'worksheet' ? 'Kiadva' : 'Átvezetve'}</span> {r.reply}{' '}
                      <button type="button" className="text-button" onClick={() => void run({ op: 'status', id: r.id, status: 'open', reply: '' }, 'Visszanyitva.')}>
                        Visszanyit
                      </button>
                    </>
                  ) : (
                    <span className="wms-qtycell">
                      <input
                        placeholder="Válasz (nem kötelező)"
                        maxLength={500}
                        value={reply[r.id] ?? ''}
                        onChange={e => setReply(x => ({ ...x, [r.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => void run({ op: 'status', id: r.id, status: 'done', reply: reply[r.id] ?? '' }, 'Nyugtázva; a PDA-n is látszik.')}
                      >
                        {r.kind === 'worksheet' ? 'Kiadva' : 'Átvezetve'}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AttendanceSection({ data }: { data: Desk }) {
  const rows = data.records.filter(r => r.kind === 'attendance') as LeadRecord<Attendance>[];
  return (
    <>
      {!!data.summary.people.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kolléga</th>
                <th className="num">Késés</th>
                <th className="num">Perc</th>
                <th className="num">Nem jött be</th>
                <th className="num">Beteg</th>
                <th className="num">Védőeszköz hiány</th>
                <th className="num">Gépindító</th>
              </tr>
            </thead>
            <tbody>
              {data.summary.people.map(p => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="num">{p.late || ''}</td>
                  <td className="num">{p.lateMin || ''}</td>
                  <td className="num">{p.absent || ''}</td>
                  <td className="num">{p.sick || ''}</td>
                  <td className="num">{p.ppeMissing || ''}</td>
                  <td className="num">{p.starter || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>Napi rögzítések</h3>
      {!rows.length && <p className="footnote ld-wrap">Nincs rögzített jelenlét az időszakban.</p>}
      {!!rows.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nap / műszak</th>
                <th>Terület</th>
                <th>Kolléga</th>
                <th>Jelenlét</th>
                <th>Gépindító</th>
                <th>Védőeszköz</th>
                <th>Megjegyzés</th>
                <th>Rögzítette</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>
                    {huDate(r.date)} · {r.shift}
                  </td>
                  <td>{r.area}</td>
                  <td>{r.ref}</td>
                  <td>
                    {r.data.status ? attendanceLabels[r.data.status] : '—'}
                    {r.data.status === 'late' ? ` (${r.data.lateMin} p)` : ''}
                  </td>
                  <td>{r.data.starter ? 'Igen' : ''}</td>
                  <td>{r.data.ppe === 'ok' ? 'Rendben' : r.data.ppe === 'bad' ? 'Hiányzott' : ''}</td>
                  <td>{r.data.note}</td>
                  <td>{r.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function HandoverSection({ records }: { records: LeadRecord[] }) {
  const rows = records.filter(r => r.kind === 'handover') as LeadRecord<Handover>[];
  if (!rows.length) return <p className="footnote ld-wrap">Nincs rögzített műszakátadás az időszakban.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Nap / műszak</th>
            <th>Terület</th>
            <th>Állapot</th>
            <th>Hiányosság</th>
            <th>Megjegyzés</th>
            <th>Rögzítette</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const items = handoverItems[r.area as LeadArea] ?? [];
            const bad = Object.entries(r.data.checks).filter(([, v]) => v === 'bad').map(([k]) => k);
            const missing = items.filter(i => !r.data.checks[i]).length;
            return (
              <tr key={r.id}>
                <td>
                  {huDate(r.date)} · {r.shift}
                </td>
                <td>{r.area}</td>
                <td>{r.data.done ? 'Lezárva' : 'Folyamatban'}{missing ? ` · ${missing} nincs ellenőrizve` : ''}</td>
                <td>{bad.join('; ')}</td>
                <td>{r.data.note}</td>
                <td>{r.by}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LeaveSection({ data, run }: { data: Desk; run: (b: object, ok: string) => Promise<void> }) {
  const [q, setQ] = useState(''),
    [all, setAll] = useState(false);
  const match = (n: string) => !q || n.toLowerCase().includes(q.toLowerCase());
  const order: Record<LeaveApproval, number> = { pending: 0, approved: 1, rejected: 2 };
  const leaves = data.leaves
    .filter(l => match(l.ref) && (all || approvalOf(l.data) === 'pending' || l.data.to >= today()))
    .sort((a, b) => order[approvalOf(a.data)] - order[approvalOf(b.data)] || a.date.localeCompare(b.date));
  const list = data.leave.filter(b => match(b.name));
  const pending = data.leaves.filter(l => approvalOf(l.data) === 'pending').length;
  return (
    <>
      <input className="search" placeholder="Keresés név szerint" value={q} onChange={e => setQ(e.target.value)} />
      <h3>
        Szabadságkérelmek {data.year}
        {pending ? ` · ${pending} jóváhagyásra vár` : ''}
      </h3>
      <p className="footnote ld-wrap">
        Minden mező szerkeszthető; a sor „Mentés” gombjával mentődik. Jóváhagyáskor a beosztásban az érintett napok „Szabadság”
        lesznek és a keretből levonódnak; elutasításkor / törléskor visszaállnak. A döntést a műszakvezető a PDA-n látja.{' '}
        <label className="check-field" style={{ display: 'inline-flex' }}>
          <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> a lejárt szabadságok is
        </label>
      </p>
      <datalist id="ld-desk-names">
        {data.leave.map(b => (
          <option key={b.name} value={b.name} />
        ))}
      </datalist>
      {!leaves.length && <p className="footnote ld-wrap">Nincs megjeleníthető kérelem.</p>}
      {!!leaves.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kolléga</th>
                <th>Első nap</th>
                <th>Utolsó nap</th>
                <th className="num">Munkanap</th>
                <th>Megjegyzés</th>
                <th>Állapot</th>
                <th>Rögzítette / döntött</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {leaves.map(l => (
                <LeaveRow key={l.id + l.updatedAt} l={l} run={run} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>Éves keret</h3>
      <p className="footnote ld-wrap">
        Írd be a napok számát, Enterrel vagy kilépéssel mentődik. Kivett/tervezett = a beosztás „Szabadság” napjai és a jóváhagyott
        kérelmek munkanapjai (egy nap egyszer számít).
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Kolléga</th>
              <th className="num">Éves keret</th>
              <th className="num">Kivett</th>
              <th className="num">Tervezett</th>
              <th className="num">Jóváhagyásra vár</th>
              <th className="num">Maradt</th>
            </tr>
          </thead>
          <tbody>
            {list.map(b => (
              <tr key={b.name}>
                <td>{b.name}</td>
                <td className="num">
                  <input
                    key={String(b.allowance)}
                    className="wms-qtycell"
                    type="number"
                    min={0}
                    max={366}
                    step={0.5}
                    style={{ width: 80 }}
                    defaultValue={b.allowance ?? ''}
                    aria-label={b.name + ' éves szabadságkerete'}
                    onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    onBlur={e => {
                      const v = e.target.value.trim(),
                        days = v === '' ? null : Number(v);
                      if (days === b.allowance || (days !== null && !Number.isFinite(days))) return;
                      void run({ op: 'allowance', year: data.year, name: b.name, days }, `${b.name}: keret mentve.`);
                    }}
                  />
                </td>
                <td className="num">{b.used}</td>
                <td className="num">{b.planned || ''}</td>
                <td className="num">{b.pending || ''}</td>
                <td className="num" style={b.left !== null && b.left < 0 ? { color: '#c43d3d', fontWeight: 700 } : undefined}>
                  {b.left ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LeaveRow({ l, run }: { l: LeadRecord<Leave>; run: (b: object, ok: string) => Promise<void> }) {
  const init = { ref: l.ref, date: l.date, to: l.data.to, note: l.data.note, approval: approvalOf(l.data) };
  const [v, setV] = useState(init),
    [busy, setBusy] = useState(false);
  const dirty = (Object.keys(init) as (keyof typeof init)[]).some(k => init[k] !== v[k]);
  const set = (p: Partial<typeof v>) => setV(x => ({ ...x, ...p }));
  const days = v.to >= v.date ? leadDates(v.date, v.to).length : 0;
  const save = async (p: Partial<typeof v> = {}) => {
    setBusy(true);
    const next = { ...v, ...p };
    await run({ op: 'leave-edit', id: l.id, ...next }, `${next.ref}: ${approvalLabels[next.approval].toLowerCase()}, mentve.`);
    setBusy(false);
  };
  return (
    <tr className={'fb-edit' + (init.approval === 'pending' ? ' ld-pending' : init.approval === 'rejected' ? ' ld-rejected' : '')}>
      <td>
        <input className="fb-cell" list="ld-desk-names" value={v.ref} onChange={e => set({ ref: e.target.value })} aria-label="Kolléga" />
      </td>
      <td>
        <input className="fb-cell" type="date" value={v.date} onChange={e => e.target.value && set({ date: e.target.value })} aria-label="Első nap" />
      </td>
      <td>
        <input className="fb-cell" type="date" value={v.to} min={v.date} onChange={e => e.target.value && set({ to: e.target.value })} aria-label="Utolsó nap" />
      </td>
      <td className="num">{days}</td>
      <td>
        <input className="fb-cell" value={v.note} maxLength={1000} onChange={e => set({ note: e.target.value })} aria-label="Megjegyzés" />
      </td>
      <td>
        <select className="fb-cell" value={v.approval} onChange={e => set({ approval: e.target.value as LeaveApproval })} aria-label="Állapot">
          {(Object.keys(approvalLabels) as LeaveApproval[]).map(k => (
            <option key={k} value={k}>
              {approvalLabels[k]}
            </option>
          ))}
        </select>
      </td>
      <td>
        {l.by}
        {l.data.decidedBy ? ` · ${l.data.decidedBy}` : ''}
      </td>
      <td>
        {init.approval === 'pending' && !dirty ? (
          <>
            <button type="button" className="button primary" disabled={busy} onClick={() => void save({ approval: 'approved' })}>
              Jóváhagyás
            </button>{' '}
            <button type="button" className="button" disabled={busy} onClick={() => void save({ approval: 'rejected' })}>
              Elutasítás
            </button>
          </>
        ) : (
          <button
            type="button"
            className="button primary"
            disabled={!dirty || busy || !v.ref.trim() || v.to < v.date}
            onClick={() => void save()}
          >
            Mentés
          </button>
        )}{' '}
        <button
          type="button"
          className="fb-mini fb-del"
          aria-label="Kérelem törlése"
          onClick={() =>
            confirm(`${l.ref} szabadságkérelmét törlöd?${init.approval === 'approved' ? ' A beosztásban újra „Beosztva” lesz.' : ''}`) &&
            void run({ op: 'delete', id: l.id }, 'Szabadságkérelem törölve.')
          }
        >
          🗑
        </button>
      </td>
    </tr>
  );
}

function PinSection({ pinSet, run }: { pinSet: boolean; run: (b: object, ok: string) => Promise<void> }) {
  const [pin, setPin] = useState(''),
    [oldPin, setOldPin] = useState('');
  const done = () => {
    setPin('');
    setOldPin('');
  };
  return (
    <div className="form-grid">
      <p className="footnote ld-wrap">
        A PDA Műszakvezetés csempéi {pinSet ? <b>PIN-kóddal védettek</b> : <b>jelenleg védelem nélküliek</b>}. A PIN 4–8 számjegy; a
        PDA-n megadás után a PIN megváltoztatásáig érvényes azon a készüléken (vagy amíg ott a zárolás gombot meg nem nyomják). Új PIN beállításakor minden készüléken újra meg kell adni. 5 hibás
        próbálkozás után 5 perc szünet.
      </p>
      {pinSet && (
        <label className="field">
          <span>Jelenlegi PIN-kód</span>
          <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={8} value={oldPin} onChange={e => setOldPin(e.target.value.replace(/D/g, ''))} />
        </label>
      )}
      <label className="field">
        <span>Új PIN-kód</span>
        <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
      </label>
      <div>
        <button type="button" className="button primary" disabled={pin.length < 4 || (pinSet && oldPin.length < 4)} onClick={() => void run({ op: 'pin', pin, oldPin }, 'PIN-kód beállítva.').then(done)}>
          PIN beállítása
        </button>{' '}
        {pinSet && (
          <button type="button" className="button danger" disabled={oldPin.length < 4} onClick={() => confirm('Kikapcsolod a PIN-védelmet?') && void run({ op: 'pin', pin: null, oldPin }, 'PIN-védelem kikapcsolva.').then(done)}>
            Védelem kikapcsolása
          </button>
        )}
      </div>
    </div>
  );
}

/** Havi jelenléti összesítő PDF a pénzügynek (alapból az előző hónap, ha a hónap első hetében vagyunk). */
function HrEmailSection({ email, run }: { email: string; run: (b: object, ok: string) => Promise<void> }) {
  const [v, setV] = useState(email);
  return (
    <div className="form-grid">
      <h3>Havi összesítő a HR-nek</h3>
      <label className="field">
        <span>HR kolléga e-mail címe</span>
        <input type="email" value={v} maxLength={200} onChange={e => setV(e.target.value)} placeholder="nev@hd-rotatech.hu" />
      </label>
      <div>
        <button type="button" className="button primary" disabled={v.trim() === email} onClick={() => void run({ op: 'hr-email', email: v }, 'HR e-mail cím mentve.')}>
          Mentés
        </button>
      </div>
      <p className="footnote ld-wrap">
        A „Küldés HR-nek (Outlook)” gomb letölti a havi PDF-et, és új Outlook-levelet nyit erre a címre. A PDF-et a Letöltések
        mappából kell a levélhez csatolni (a böngésző magától nem tud mellékletet tenni).
      </p>
    </div>
  );
}
function MonthPdf({ hrEmail }: { hrEmail: string }) {
  const [month, setMonth] = useState(() => {
    const t = today();
    if (Number(t.slice(8)) > 7) return t.slice(0, 7);
    const d = new Date(t.slice(0, 7) + '-01T12:00:00Z');
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  });
  return (
    <>
      <label className="field">
        <span>Havi összesítő</span>
        <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
      </label>
      <a className="button primary" href={'/api/lead/report?month=' + month} target="_blank" rel="noreferrer">
        PDF (pénzügy)
      </a>
      <button
        type="button"
        className="button"
        disabled={!hrEmail}
        title={hrEmail ? 'Letölti a PDF-et és új levelet nyit: ' + hrEmail : 'Előbb add meg a HR e-mail címét a Beállítások fülön.'}
        onClick={() => {
          const file = `jelenleti-osszesito-${month}.pdf`;
          const a = document.createElement('a');
          a.href = '/api/lead/report?download=1&month=' + month;
          a.download = file;
          a.click();
          const title = new Date(month + '-15T12:00:00Z').toLocaleDateString('hu-HU', { year: 'numeric', month: 'long' });
          const body = `Szia!\n\nCsatolva küldöm a(z) ${title} havi jelenléti összesítőt (${file}).\nKollégánként: munkanapok, órák, szabadság, betegszabadság, hiányzás, késés, maradék szabadság- és betegkeret.\n\nÜdv`;
          // a levél a letöltés elindulása után nyílik, hogy a mailto ne szakítsa meg
          setTimeout(() => {
            window.location.href = `mailto:${encodeURIComponent(hrEmail)}?subject=${encodeURIComponent('Havi jelenléti összesítő · ' + title)}&body=${encodeURIComponent(body)}`;
          }, 600);
        }}
      >
        Küldés HR-nek (Outlook)
      </button>
    </>
  );
}

/** Napi teljesítés: elvégezte-e a műszakvezető a műszakátadást és a jelenlét rögzítését minden beosztott területen. */
function DutySection({ rows }: { rows: DutyRow[] }) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const shown = onlyMissing ? rows.filter(r => r.state === 'missing') : rows;
  const days = [...new Set(rows.map(r => r.date))];
  const badDays = days.filter(d => rows.some(r => r.date === d && r.state === 'missing'));
  const todayRows = rows.filter(r => r.date === today());
  return (
    <>
      {!!todayRows.length && (
        <div className={'notice' + (todayRows.some(r => r.state === 'missing') ? ' ld-duty-bad' : '')} role="status">
          Ma:{' '}
          {todayRows
            .map(r => r.shift + ' – ' + (r.state === 'ok' ? 'elvégezve' : r.state === 'running' ? 'folyamatban' : 'NINCS KÉSZ'))
            .join(' · ')}
        </div>
      )}
      <div className="filters">
        <label className="check-field">
          <input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> Csak a hiányos műszakok
        </label>
        <span className="footnote">
          {days.length} nap · {badDays.length} napon hiányos{badDays.length ? ': ' + badDays.slice(0, 12).map(huDate).join(', ') : ''}
        </span>
      </div>
      {!shown.length ? (
        <p className="footnote ld-wrap">Nincs {onlyMissing ? 'hiányos ' : ''}műszak az időszakban (csak ahol a beosztásban dolgozott valaki).</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nap</th>
                <th>Műszak</th>
                <th>Állapot</th>
                <th>Területek (átadás · jelenlét)</th>
                <th>Rögzítette</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.date + r.shift} className={r.state === 'missing' ? 'rc-row-dev' : ''}>
                  <td>{huDate(r.date)}</td>
                  <td>{r.shift}</td>
                  <td className={'ld-duty-' + r.state}>{r.state === 'ok' ? '✓ Elvégezve' : r.state === 'running' ? 'Folyamatban' : '✗ Nincs kész'}</td>
                  <td>
                    {r.slots.map(sl => (
                      <span key={sl.tab} className={'ld-duty-slot' + (sl.handover && sl.checked === sl.people ? '' : ' bad')}>
                        {sl.tab}: {sl.handover ? 'átadás ✓' : 'átadás ✗'} · {sl.checked}/{sl.people} fő
                      </span>
                    ))}
                  </td>
                  <td>{r.by.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="footnote ld-wrap">
        Egy műszak akkor „Elvégezve”, ha minden olyan területen, ahol a beosztásban dolgozott valaki, le van zárva a
        műszakátadás, és minden beosztott kolléga jelenléte rögzítve van. A szabadságon, betegen lévőket nem kell rögzíteni.
      </p>
    </>
  );
}

/**
 * Egyszerű napi nézet: egy nap, műszakonként és területenként (Ferry, Orex, RisingSun, Utómunka) a beosztott és a
 * PDA-n rögzített kollégák, mellettük ✓ / ✗ jelölés: jelenlét, védőeszköz, gépindító, átadó; a terület
 * műszakátadásának állapota a csoport fejlécében.
 */
function DayOverview({ shifts }: { shifts: { date: string; shift: string; area: string; name: string; status: string }[] }) {
  const [date, setDate] = useState(today),
    [records, setRecords] = useState<LeadRecord[] | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetch(`/api/lead?view=desk&from=${date}&to=${date}`, { cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as { records?: LeadRecord[]; error?: string };
        if (!r.ok) throw Error(j.error);
        if (live) (setRecords((j.records ?? []).filter(x => x.date === date)), setError(''));
      })
      .catch(e => live && setError((e as Error).message || 'Nem tölthető be.'));
    return () => {
      live = false;
    };
  }, [date]);
  const step = (n: number) => setDate(d => dateAdd(d, n));
  const Mark = ({ v, title }: { v: boolean | null; title: string }) =>
    v === null ? <span className="ld-x none">–</span> : <span className={'ld-x ' + (v ? 'ok' : 'bad')} title={title}>{v ? '✓' : '✗'}</span>;
  return (
    <>
      <div className="filters">
        <button type="button" className="button" onClick={() => step(-1)} aria-label="Előző nap">
          ‹
        </button>
        <label className="field">
          <span>Nap</span>
          <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
        </label>
        <button type="button" className="button" onClick={() => step(1)} aria-label="Következő nap">
          ›
        </button>
        <button type="button" className="button" onClick={() => setDate(today())}>
          Ma
        </button>
        <strong className="abs-title">{huDate(date)}</strong>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!records && !error && <p className="footnote">Betöltés…</p>}
      {records && (
        <div className="ld-day">
          {leadShifts.map(sh => (
            <div key={sh} className="ld-day-shift">
              <h3>{sh}</h3>
              {!records.some(r => r.shift === sh) && !shifts.some(s => s.date === date && s.shift === sh && s.name) && (
                <p className="footnote">Nincs adat erre a műszakra.</p>
              )}
              {leadAreas.map(({ key: area }) => {
                const roster = shifts.filter(s => s.date === date && s.shift === sh && s.name && leadAreaOf(s.area) === area);
                const att = records.filter(r => r.kind === 'attendance' && r.shift === sh && r.area === area) as LeadRecord<Attendance>[];
                const ho = records.find(r => r.kind === 'handover' && r.shift === sh && r.area === area) as LeadRecord<Handover> | undefined;
                const names = [...new Set([...roster.map(s => s.name), ...att.map(r => r.ref), ...(ho?.data.giver ?? [])])];
                if (!names.length && !ho) return null;
                const bad = ho ? Object.values(ho.data.checks).filter(v => v === 'bad').length : 0;
                return (
                  <div key={area} className="ld-day-group">
                    <div className="ld-day-head">
                      <strong>{area}</strong>
                      <span className="ld-count">
                        Jelen: {att.filter(r => r.data.status === 'ontime' || r.data.status === 'late').length} / {names.length}
                      </span>
                      <span className={'ld-badge ' + (!ho ? 'none' : ho.data.done && !bad ? 'ok' : bad ? 'bad' : 'warn')}>
                        Műszakátadás:{' '}
                        {!ho ? (
                          <span className="ld-x none">nincs</span>
                        ) : (
                          <>
                            <Mark v={ho.data.done && !bad} title={ho.data.done ? 'lezárva' : 'nincs lezárva'} />{' '}
                            {ho.data.done ? 'lezárva' : 'folyamatban'}
                            {bad ? ` · ${bad} hiányosság` : ''}
                            {ho.data.note ? ` · ${ho.data.note}` : ''}
                          </>
                        )}
                      </span>
                    </div>
                    <div className="ld-tiles">
                      {names.map(n => {
                        const a = att.find(r => r.ref === n)?.data;
                        const planned = roster.find(s => s.name === n)?.status ?? '';
                        const st = a?.status;
                        const tone = !st ? 'none' : st === 'ontime' ? 'ok' : st === 'late' ? 'warn' : 'bad';
                        const label = !st
                          ? 'Nincs rögzítve'
                          : st === 'late'
                            ? `Késett ${a!.lateMin} percet`
                            : attendanceLabels[st];
                        return (
                          <div key={n} className={'ld-tile ' + tone}>
                            <div className="ld-tile-name">
                              <strong>{n}</strong>
                              {planned && planned !== 'Beosztva' && <small>{planned}</small>}
                            </div>
                            <span className={'ld-badge ' + tone}>{label}</span>
                            <div className="ld-tags">
                              <span className={'ld-tag ' + (!a?.ppe ? 'none' : a.ppe === 'ok' ? 'ok' : 'bad')}>
                                {!a?.ppe ? 'Védőeszköz: –' : a.ppe === 'ok' ? '✓ Védőeszköz' : '✗ Védőeszköz hiányzott'}
                              </span>
                              {a?.starter && <span className="ld-tag info">Gépindító</span>}
                              {ho?.data.giver?.includes(n) && <span className="ld-tag info">Átadó</span>}
                            </div>
                            {a?.note && <p className="ld-tile-note">{a.note}</p>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className="footnote ld-wrap">
        ✓ rendben, ✗ hiányzott / nem jött be, – nincs rögzítve. A kollégák a műszakbeosztásból és a PDA-s rögzítésből jönnek;
        a részletek a többi fülön.
      </p>
    </>
  );
}
