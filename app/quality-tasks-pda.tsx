'use client';
// PDA: Napi feladataim (minőségügyi feladatok + szerszámcserék első darabja) és Szerszámcserék (öntésterv szerint).
import { useCallback, useEffect, useState } from 'react';
import { priorityLabels } from '../lib/field';
import { priorityColors, type QualityTask, type ToolChangeCheck } from '../lib/quality-tasks';
import { dayLabel } from '../lib/planner-calendar';

type Data = { me: string; today: string; tasks: QualityTask[]; toolChanges: ToolChangeCheck[] };

function useQualityTasks() {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/quality-tasks', { cache: 'no-store' });
      const j = (await r.json()) as Data & { error?: string };
      if (!r.ok) throw Error(j.error || 'A feladatok nem tölthetők be.');
      setData(j);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  return { data, error, load };
}

function DoneBox({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function done() {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/quality-tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, note }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw Error(j.error || 'A készre jelentés nem sikerült.');
      await onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="qt-done">
      <input
        className="fx-input"
        placeholder="Megjegyzés (nem kötelező)"
        maxLength={2000}
        value={note}
        onChange={e => setNote(e.target.value)}
      />
      <button type="button" className="fx-btn fx-primary" disabled={busy} onClick={() => void done()}>
        {busy ? 'Mentés…' : 'Kész'}
      </button>
      {error && <small className="fx-error">{error}</small>}
    </div>
  );
}

const when = (c: ToolChangeCheck, today: string) =>
  `${c.date === today ? 'Ma' : dayLabel(c.date, true)} · ${c.arm}` +
  (c.firstPiece ? ` · első darab: ${c.firstPiece}` : c.date <= today ? ' · első darab még nincs rögzítve' : ' · betervezve');

function ToolChangeCard({ c, today, reload }: { c: ToolChangeCheck; today: string; reload: () => Promise<void> }) {
  return (
    <section className="fx-card qt-card" style={{ borderLeftColor: c.done ? '#2e7d32' : priorityColors.urgent }}>
      <strong>Első darab ellenőrzése · {c.product}</strong>
      <small>
        Szerszámcsere: {when(c, today)}
        {c.mold ? ' · forma: ' + c.mold : ''}
      </small>
      {c.done ? (
        <small className="fx-ok">
          Ellenőrizve: {c.done.doneBy} · {c.done.doneAt?.slice(0, 16).replace('T', ' ')}
          {c.done.doneNote ? ' · ' + c.done.doneNote : ''}
        </small>
      ) : (
        c.date <= today && <DoneBox id={c.id} onDone={reload} />
      )}
    </section>
  );
}

export function DailyTasksPda() {
  const { data, error, load } = useQualityTasks();
  if (!data) return <p className="fx-pad">{error || 'Feladatok betöltése…'}</p>;
  // a mai és korábbi, még nem ellenőrzött szerszámcserék első darabja mindig elöl (legmagasabb prioritás)
  const checks = data.toolChanges.filter(c => !c.done && c.date <= data.today);
  return (
    <>
      {error && <p className="fx-error fx-pad">{error}</p>}
      {!checks.length && !data.tasks.length && <p className="fx-muted fx-pad">Nincs nyitott feladatod.</p>}
      {checks.map(c => (
        <ToolChangeCard key={c.id} c={c} today={data.today} reload={load} />
      ))}
      {data.tasks.map(t => (
        <section key={t.id} className="fx-card qt-card" style={{ borderLeftColor: priorityColors[t.priority] }}>
          <strong>{t.title}</strong>
          <small>
            <b style={{ color: priorityColors[t.priority] }}>{priorityLabels[t.priority]}</b>
            {t.due ? ' · határidő: ' + t.due : ''}
            {t.assignee ? '' : ' · kiosztatlan'}
          </small>
          {t.note && <p className="qt-note">{t.note}</p>}
          <DoneBox id={t.id} onDone={load} />
        </section>
      ))}
    </>
  );
}

export function ToolChangesPda() {
  const { data, error, load } = useQualityTasks();
  if (!data) return <p className="fx-pad">{error || 'Szerszámcserék betöltése…'}</p>;
  return (
    <>
      {error && <p className="fx-error fx-pad">{error}</p>}
      <p className="fx-summary">Az öntéstervben jelölt szerszámcserék tegnaptól egy hétig. Az első darabot ellenőrizni kell.</p>
      {!data.toolChanges.length && <p className="fx-muted fx-pad">Nincs betervezett szerszámcsere.</p>}
      {data.toolChanges.map(c => (
        <ToolChangeCard key={c.id} c={c} today={data.today} reload={load} />
      ))}
    </>
  );
}
