'use client';
// Minőségügy › Feladatok: feladat felvétele, kiosztása, prioritása; a PDA „Napi feladataim” menüjében jelenik meg.
// Alatta az öntéstervből jövő szerszámcserék első darabjának ellenőrzése (a PDA-n jelentik készre).
import { useState } from 'react';
import type { State } from '../lib/model';
import { priorityLabels, priorityOrder, type MaintenancePriority } from '../lib/field';
import { activeEmployees } from '../lib/employee-directory';
import { priorityColors, taskOrder, toolChangeChecks, type QualityTask } from '../lib/quality-tasks';

export default function QualityTasksDesk({
  data,
  today,
  busy,
  save,
  me,
}: {
  data: State;
  today: string;
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
  me: string;
}) {
  const empty = { title: '', note: '', assignee: '', priority: 'normal' as MaintenancePriority, due: '' };
  const [form, setForm] = useState(empty),
    [showDone, setShowDone] = useState(false),
    [error, setError] = useState('');
  const tasks = data.qualityTasks ?? [];
  const names = activeEmployees(data);
  async function store(next: QualityTask[], message: string) {
    setError('');
    if (!(await save({ ...data, qualityTasks: next }, message))) setError('A mentés nem sikerült.');
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    const t: QualityTask = {
      id: crypto.randomUUID(),
      title: form.title.trim(),
      note: form.note.trim(),
      assignee: form.assignee,
      priority: form.priority,
      ...(form.due ? { due: form.due } : {}),
      status: 'open',
      createdAt: new Date().toISOString(),
      createdBy: me,
    };
    await store([...tasks, t], `Minőségügyi feladat: ${t.title}${t.assignee ? ' → ' + t.assignee : ''}`);
    setForm(empty);
  }
  const edit = (t: QualityTask, changes: Partial<QualityTask>, message: string) =>
    store(
      tasks.map(x => (x.id === t.id ? { ...x, ...changes } : x)),
      t.title + ': ' + message,
    );
  const list = tasks.filter(t => !t.source && (showDone || t.status === 'open')).sort(
    (a, b) => (a.status === b.status ? taskOrder(a, b) : a.status === 'open' ? -1 : 1),
  );
  const checks = toolChangeChecks(data, today);
  return (
    <div className="qt-desk">
      <form className="qt-form" onSubmit={add}>
        <label className="field">
          <span>Feladat</span>
          <input required maxLength={300} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="field">
          <span>Kinek</span>
          <select value={form.assignee} onChange={e => setForm({ ...form, assignee: e.target.value })}>
            <option value="">Bárki (minőségügy)</option>
            {names.map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Prioritás</span>
          <select
            value={form.priority}
            onChange={e => setForm({ ...form, priority: e.target.value as MaintenancePriority })}
          >
            {priorityOrder.map(p => (
              <option key={p} value={p}>
                {priorityLabels[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Határidő</span>
          <input type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })} />
        </label>
        <label className="field qt-wide">
          <span>Megjegyzés (a PDA-n is látszik)</span>
          <textarea maxLength={2000} rows={2} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
        </label>
        <button className="button primary" disabled={busy}>
          Feladat felvétele
        </button>
      </form>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <label className="check-field">
        <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />
        Kész feladatok is
      </label>
      <table className="qt-table">
        <thead>
          <tr>
            <th>Prioritás</th>
            <th>Feladat</th>
            <th>Kinek</th>
            <th>Határidő</th>
            <th>Állapot</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {!list.length && (
            <tr>
              <td colSpan={6}>Nincs nyitott feladat.</td>
            </tr>
          )}
          {list.map(t => (
            <tr key={t.id} style={{ borderLeft: '6px solid ' + priorityColors[t.priority] }}>
              <td>
                <select
                  aria-label="Prioritás"
                  disabled={busy || t.status === 'done'}
                  value={t.priority}
                  style={{ color: priorityColors[t.priority], fontWeight: 700 }}
                  onChange={e =>
                    edit(t, { priority: e.target.value as MaintenancePriority }, 'prioritás → ' + priorityLabels[e.target.value as MaintenancePriority])
                  }
                >
                  {priorityOrder.map(p => (
                    <option key={p} value={p}>
                      {priorityLabels[p]}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <strong>{t.title}</strong>
                {t.note && <small className="qt-note">{t.note}</small>}
              </td>
              <td>
                <select
                  aria-label="Kinek"
                  disabled={busy || t.status === 'done'}
                  value={t.assignee}
                  onChange={e => edit(t, { assignee: e.target.value }, 'kiosztva → ' + (e.target.value || 'bárki'))}
                >
                  <option value="">Bárki</option>
                  {[...new Set([...names, t.assignee].filter(Boolean))].map(n => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </td>
              <td>{t.due ?? ''}</td>
              <td>
                {t.status === 'done' ? (
                  <small>
                    Kész · {t.doneBy} · {t.doneAt?.slice(0, 16).replace('T', ' ')}
                    {t.doneNote ? ' · ' + t.doneNote : ''}
                  </small>
                ) : (
                  'Nyitott'
                )}
              </td>
              <td>
                {t.status === 'done' ? (
                  <button type="button" className="button" disabled={busy} onClick={() => edit(t, { status: 'open' }, 'újranyitva')}>
                    Újranyit
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      edit(t, { status: 'done', doneAt: new Date().toISOString(), doneBy: me }, 'kész (gépen)')
                    }
                  >
                    Kész
                  </button>
                )}{' '}
                <button
                  type="button"
                  className="button danger"
                  disabled={busy}
                  onClick={() => store(tasks.filter(x => x.id !== t.id), t.title + ': feladat törölve')}
                >
                  Törlés
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Szerszámcserék · első darab ellenőrzése (öntésterv, tegnaptól egy hétig)</h3>
      <table className="qt-table">
        <thead>
          <tr>
            <th>Nap</th>
            <th>Kar</th>
            <th>Termék</th>
            <th>Első darab</th>
            <th>Ellenőrzés</th>
          </tr>
        </thead>
        <tbody>
          {!checks.length && (
            <tr>
              <td colSpan={5}>Nincs betervezett szerszámcsere.</td>
            </tr>
          )}
          {checks.map(c => (
            <tr key={c.id} style={{ borderLeft: '6px solid ' + (c.done ? '#2e7d32' : priorityColors.urgent) }}>
              <td>{c.date}</td>
              <td>{c.arm}</td>
              <td>
                {c.product}
                {c.mold ? <small> · {c.mold}</small> : null}
              </td>
              <td>{c.firstPiece ?? (c.date <= today ? 'még nincs adat' : 'betervezve')}</td>
              <td>
                {c.done
                  ? `Kész · ${c.done.doneBy} · ${c.done.doneAt?.slice(0, 16).replace('T', ' ')}${c.done.doneNote ? ' · ' + c.done.doneNote : ''}`
                  : 'Vár (PDA: Napi feladataim)'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
