'use client';
// PDA · MEO · Receptúra-ellenőrzés: reggel minden gép minden karján a beállított recept ellenőrzése az öntéstervben
// szereplő termékhez (1. idő, 2. idő perc; kis és nagy forgás). Alapból a mai nap; dátum választható.
import { useCallback, useEffect, useState } from 'react';
import { budapestToday, arms } from '../lib/model';
import { recipeStatus, type LeadRecord, type RecipeCheck } from '../lib/lead';

type PlanRow = { date: string; arm: string; side: string; product: string; mold: string };
const machines = [
  { key: 'Ferry', tone: 'blue' },
  { key: 'Orex', tone: 'green' },
  { key: 'RisingSun', tone: 'red' },
] as const;
const todayStr = budapestToday;
let lastMachine: (typeof machines)[number]['key'] = 'Ferry';

export default function RecipePda() {
  const [date, setDate] = useState(todayStr),
    [machine, setMachineRaw] = useState(lastMachine),
    [plans, setPlans] = useState<PlanRow[] | null>(null),
    [records, setRecords] = useState<LeadRecord<RecipeCheck>[]>([]),
    [error, setError] = useState('');
  const setMachine = (m: typeof machine) => setMachineRaw((lastMachine = m));
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/lead?view=recipe&date=' + date, { cache: 'no-store' });
      const j = (await r.json()) as { plans: PlanRow[]; records: LeadRecord<RecipeCheck>[]; error?: string };
      if (!r.ok) throw Error(j.error);
      setPlans(j.plans);
      setRecords(j.records);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Nem tölthető be.');
    }
  }, [date]);
  useEffect(() => {
    void load();
  }, [load]);
  const plannedArms = [...new Set((plans ?? []).map(p => p.arm))];
  const st = recipeStatus(plannedArms, records);
  const count = (m: string) => {
    const a = plannedArms.filter(x => x.startsWith(m + '-'));
    return `${records.filter(r => r.area === m && a.includes(r.ref)).length}/${a.length}`;
  };
  return (
    <div className="fx-form">
      <div className="fx-card">
        <div className="fx-row">
          <input className="fx-input" type="date" value={date} onChange={e => setDate(e.target.value || todayStr())} aria-label="Nap" />
          {date !== todayStr() && (
            <button type="button" className="fx-btn" onClick={() => setDate(todayStr())}>
              Ma
            </button>
          )}
        </div>
        {plans && (
          <p className={st.missing.length ? 'fx-warn' : 'fx-ok'}>
            {st.checked} kar ellenőrizve · {st.planned} karon van öntés
            {st.deviations ? ` · ${st.deviations} eltérés` : ''}
            {st.missing.length ? ` · hiányzik: ${st.missing.join(', ')}` : ' · minden tervezett kar kész'}
          </p>
        )}
      </div>
      <div className="ld-tabs ld-tabs-3" role="tablist">
        {machines.map(m => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={m.key === machine}
            className={'ld-tab ld-' + m.tone + (m.key === machine ? ' on' : '')}
            onClick={() => setMachine(m.key)}
          >
            {m.key}
            {plans && <small>{count(m.key)}</small>}
          </button>
        ))}
      </div>
      {error && <p className="fx-error">{error}</p>}
      {!plans && !error && <p className="fx-muted">Betöltés…</p>}
      {plans &&
        arms
          .filter(a => a.machine === machine)
          .map(a => (
            <ArmCheck
              key={date + a.id}
              date={date}
              machine={machine}
              arm={a.id}
              plans={plans.filter(p => p.arm === a.id)}
              rec={records.find(r => r.ref === a.id)}
              onSaved={load}
            />
          ))}
    </div>
  );
}

const fields = [
  ['t1', '1. idő (perc)'],
  ['t2', '2. idő (perc)'],
  ['rotSmall', 'Kis forgás'],
  ['rotLarge', 'Nagy forgás'],
] as const;
function ArmCheck({
  date,
  machine,
  arm,
  plans,
  rec,
  onSaved,
}: {
  date: string;
  machine: string;
  arm: string;
  plans: PlanRow[];
  rec?: LeadRecord<RecipeCheck>;
  onSaved: () => Promise<void>;
}) {
  const product = plans.map(p => p.product).join(' + ');
  const [v, setV] = useState<RecipeCheck>(
    rec?.data ?? { product, result: 'ok', t1: null, t2: null, rotSmall: null, rotLarge: null, note: '' },
  );
  const [open, setOpen] = useState(!rec && plans.length > 0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const save = async (next: RecipeCheck) => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'recipe', record: { date, machine, arm, data: { ...next, product: next.product || product } } }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw Error(j.error ?? 'A mentés nem sikerült.');
      setOpen(false);
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const numIn = (k: (typeof fields)[number][0], label: string) => (
    <label key={k} className="ld-inline">
      {label}
      <input
        className="fx-input"
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={v[k] ?? ''}
        onChange={e => setV(x => ({ ...x, [k]: e.target.value === '' ? null : Number(e.target.value) }))}
      />
    </label>
  );
  const values = fields.filter(([k]) => rec?.data[k] !== null && rec?.data[k] !== undefined).map(([k, l]) => `${l}: ${rec!.data[k]!.toLocaleString('hu-HU')}`);
  return (
    <div className={'fx-card ld-arm' + (rec ? (rec.data.result === 'ok' ? ' rc-ok' : ' rc-dev') : plans.length ? ' rc-todo' : '')}>
      <div className="ld-person-head">
        <strong>{arm}</strong>
        <small>{rec ? (rec.data.result === 'ok' ? '✓ Rendben' : '✗ Eltérés') : plans.length ? 'Ellenőrizendő' : 'Nincs öntés'}</small>
      </div>
      {plans.map(p => (
        <div key={p.side + p.product} className="ld-plan">
          <b>{p.product}</b>
          <small>
            {p.side}
            {p.mold ? ' · ' + p.mold : ''}
          </small>
        </div>
      ))}
      {rec && !open && (
        <>
          {(values.length > 0 || rec.data.note) && (
            <p className="fx-muted">
              {values.join(' · ')}
              {rec.data.note ? (values.length ? ' · ' : '') + rec.data.note : ''}
            </p>
          )}
          <p className="fx-muted">
            {rec.by} · {new Date(rec.updatedAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}
          </p>
          <button type="button" className="fx-btn" onClick={() => setOpen(true)}>
            Módosítás
          </button>
        </>
      )}
      {!open && !rec && (
        <button type="button" className="fx-btn" onClick={() => setOpen(true)}>
          Ellenőrzés rögzítése
        </button>
      )}
      {open && (
        <>
          <div className="fx-segment">
            <button type="button" className={v.result === 'ok' ? 'on' : ''} onClick={() => setV(x => ({ ...x, result: 'ok' }))}>
              ✓ Megfelelő recept
            </button>
            <button type="button" className={v.result === 'deviation' ? 'on' : ''} onClick={() => setV(x => ({ ...x, result: 'deviation' }))}>
              ✗ Eltérés
            </button>
          </div>
          <p className="fx-muted">{v.result === 'deviation' ? 'Írd be a gépen beállított értékeket:' : 'Beállított értékek (nem kötelező):'}</p>
          <div className="ld-range">{fields.map(([k, l]) => numIn(k, l))}</div>
          <input
            className="fx-input"
            placeholder={v.result === 'deviation' ? 'Mi az eltérés? Kinek szóltál?' : 'Megjegyzés'}
            maxLength={1000}
            value={v.note}
            onChange={e => setV(x => ({ ...x, note: e.target.value }))}
          />
          {error && <p className="fx-error">{error}</p>}
          <div className="fx-actions">
            {rec && (
              <button type="button" className="fx-btn" onClick={() => setOpen(false)}>
                Mégse
              </button>
            )}
            <button type="button" className="fx-btn fx-primary" disabled={busy} onClick={() => void save(v)}>
              Mentés
            </button>
          </div>
        </>
      )}
    </div>
  );
}
