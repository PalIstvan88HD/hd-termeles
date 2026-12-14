'use client';
import { useState } from 'react';
import { X, Save, RotateCcw, CalendarDays } from 'lucide-react';
import { arms, type Shift } from '../lib/model';
import { employeeKey } from '../lib/employees';
import {
  machineNorms,
  targetId,
  calculatedTarget,
  type TargetMachine,
  type EmployeeTarget,
  type TargetChange,
} from '../lib/targets';
import { rosterAssignments } from '../lib/roster';
const n = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 3 });
export default function EmployeeTargetEditor({
  date,
  initialName,
  initialMachine,
  targets,
  shifts,
  history,
  onSave,
  onClose,
  onOpenRoster,
  busy,
}: {
  date: string;
  initialName: string;
  initialMachine: TargetMachine;
  targets: EmployeeTarget[];
  shifts: Shift[];
  history: TargetChange[];
  onSave: (target: EmployeeTarget) => Promise<boolean>;
  onClose: () => void;
  onOpenRoster: () => void;
  busy: boolean;
}) {
  const assignments = rosterAssignments(shifts, date);
  const initial = initialName
    ? (assignments.find(a => a.key === employeeKey(initialName) && a.machine === initialMachine) ??
      assignments.find(a => a.key === employeeKey(initialName)))
    : assignments[0];
  const [selectedId, setSelectedId] = useState(initial?.id ?? '');
  const assignment = assignments.find(a => a.id === selectedId),
    name = assignment?.employee ?? initialName,
    machine = assignment?.machine ?? initialMachine;
  const previous = targets.find(t => t.id === targetId(date, name, machine));
  const [armIds, setArmIds] = useState<string[]>(previous?.armIds ?? []),
    [perArm, setPerArm] = useState(String(previous?.perArm ?? machineNorms[machine].perArm));
  const [override, setOverride] = useState<string | null>(previous?.manual ? String(previous.expected) : null),
    [note, setNote] = useState(previous?.note ?? ''),
    [error, setError] = useState('');
  const referenceShifts = machineNorms[machine].referenceShifts,
    workedShifts = assignment?.workedShifts ?? 0;
  const calculated = calculatedTarget(armIds, Number(perArm), workedShifts, referenceShifts);
  const expected = override !== null ? (override.trim() === '' ? null : Number(override)) : calculated;
  const changes = history
    .filter(h => h.targetId === targetId(date, name, machine))
    .slice(-5)
    .reverse();
  function load(id: string) {
    const a = assignments.find(a => a.id === id);
    if (!a) return;
    const old = targets.find(t => t.id === a.id);
    setSelectedId(id);
    setArmIds(old?.armIds ?? []);
    setPerArm(String(old?.perArm ?? machineNorms[a.machine].perArm));
    setOverride(old?.manual ? String(old.expected) : null);
    setNote(old?.note ?? '');
    setError('');
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!assignment || assignment.conflict) {
      setError('Előbb egyértelmű öntőgépes beosztás szükséges.');
      return;
    }
    if (expected === null || !Number.isFinite(expected) || expected < 0) {
      setError('Válaszd ki a rábízott karokat, vagy írj be közvetlen napi célt.');
      return;
    }
    const target: EmployeeTarget = {
      id: assignment.id,
      date,
      employee: name,
      machine,
      armIds,
      workedShifts,
      perArm: Number(perArm),
      referenceShifts,
      expected,
      manual: override !== null,
      note,
      rosterLinked: true,
    };
    if (await onSave(target)) onClose();
    else setError('A napi cél mentése nem sikerült. A korábbi mentés változatlan; ellenőrizd az oldal hibaüzenetét.');
  }
  return (
    <div
      className="modal-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section className="modal target-modal" role="dialog" aria-modal="true" aria-labelledby="target-modal-title">
        <div className="modal-heading">
          <div>
            <h2 id="target-modal-title">Napi karszám-elvárás</h2>
            <p className="muted">{date} · Automatikus géphozzárendelés a műszakbeosztásból</p>
          </div>
          <button className="icon-button" aria-label="Célbeállítás bezárása" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={submit}>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <label className="field">
            <span>Aznapra beosztott dolgozó és öntőgép</span>
            <select
              aria-label="Napi cél beosztásból választva"
              disabled={busy || !assignments.length}
              value={selectedId}
              onChange={e => load(e.target.value)}
            >
              <option value="" disabled>
                Válassz beosztást
              </option>
              {assignments.map(a => (
                <option key={a.id} value={a.id}>
                  {a.employee} · {a.machine} · {a.shiftNames.join(' + ')}
                  {a.conflict ? ' · ÜTKÖZÉS' : ''}
                </option>
              ))}
            </select>
          </label>
          {!assignment || assignment.conflict ? (
            <div className="notice">
              <p>
                {assignment?.conflict
                  ? 'A kolléga ugyanabban a műszakban több öntőgépre is be van osztva. Előbb pontosítsd a beosztást.'
                  : 'Ehhez a dolgozóhoz és naphoz nincs aktív öntőgépes beosztás. A gépet nem kell újra beírni: a műszakbeosztásból vesszük át.'}
              </p>
              <button type="button" className="button" disabled={busy} onClick={onOpenRoster}>
                <CalendarDays size={15} />
                Műszakbeosztás megnyitása
              </button>
            </div>
          ) : (
            <>
              <div className="roster-assignment-summary">
                <strong>
                  {name} → {machine}
                </strong>
                <span>
                  {assignment.shiftNames.join(' + ')} · {workedShifts} műszak
                </span>
                <small>A dolgozó, a gép és a műszakszám automatikusan a beosztásból érkezik.</small>
              </div>
              <fieldset className="target-arms">
                <legend>Az öntőgépen belül rábízott karok</legend>
                <p>A beosztás gépet jelöl; az F1/O1 jellegű munkahelyjelölések nem öntőkarok.</p>
                <div>
                  {arms
                    .filter(a => a.machine === machine)
                    .map(a => (
                      <label key={a.id}>
                        <input
                          type="checkbox"
                          checked={armIds.includes(a.id)}
                          onChange={e =>
                            setArmIds(e.target.checked ? [...armIds, a.id] : armIds.filter(id => id !== a.id))
                          }
                        />
                        {a.id}
                      </label>
                    ))}
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setArmIds(arms.filter(a => a.machine === machine).map(a => a.id))}
                >
                  A gép összes karja
                </button>
              </fieldset>
              <div className="form-grid">
                <label className="field">
                  <span>Elvárt karszám / öntőkar / teljes nap ({referenceShifts} műszak együtt)</span>
                  <input
                    required
                    type="number"
                    aria-label="Karonkénti alapelvárás"
                    min="0"
                    max="1000"
                    step="0.1"
                    value={perArm}
                    onChange={e => setPerArm(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Műszakszám a beosztásból</span>
                  <input type="number" aria-label="Automatikus műszakszám" readOnly value={workedShifts} />
                </label>
              </div>
              <div className="target-formula">
                {calculated === null
                  ? 'A számított célhoz még nincs kijelölt öntőkar.'
                  : `${armIds.length} öntőkar × ${n(Number(perArm))} × ${workedShifts} / ${referenceShifts} = ${n(calculated)} kar`}
                <small>
                  A műszakszám a műszakbeosztással együtt frissül. A közvetlenül átírt napi elvárás megmarad.
                </small>
              </div>
              <label className="field target-final">
                <span>Elvárt napi karszám · közvetlenül is átírható</span>
                <input
                  required
                  type="number"
                  aria-label="Elvárt napi karszám"
                  min="0"
                  max="100000"
                  step="0.001"
                  value={override !== null ? override : (calculated ?? '')}
                  onChange={e => setOverride(e.target.value)}
                  placeholder="Írj be napi célt"
                />
              </label>
              {override !== null && (
                <div className="target-manual-note">
                  <span>Egyedi napi elvárás: ez felülírja a képletet.</span>
                  <button
                    type="button"
                    className="text-button"
                    disabled={calculated === null}
                    onClick={() => setOverride(null)}
                  >
                    <RotateCcw size={13} />
                    Számított cél használata
                  </button>
                </div>
              )}
              <label className="field">
                <span>Indoklás / megjegyzés</span>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="Például eltérő létszám, szerszámcsere, besegítés…"
                />
              </label>
            </>
          )}
          {changes.length > 0 && (
            <div className="target-history">
              <strong>Korábbi napi célmódosítások</strong>
              {changes.map(c => (
                <div key={c.id}>
                  <span>
                    {c.before ? n(c.before.expected) : 'Új cél'} → {c.after ? n(c.after.expected) : 'Törölve'} kar
                  </span>
                  <small>
                    {new Date(c.at).toLocaleString('hu-HU')} · {c.actor}
                  </small>
                </div>
              ))}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="button" disabled={busy} onClick={onClose}>
              Mégse
            </button>
            <button className="button primary" disabled={busy || !assignment || assignment.conflict}>
              <Save size={15} />
              {busy ? 'Mentés…' : 'Napi cél mentése'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
