'use client';
import { useState, useEffect, useRef } from 'react';
import { monday, type State } from '../lib/model';
import type { EmployeePhotos } from '../lib/employees';
import { defaultShiftGroupRotation, setShiftGroups } from '../lib/shift-groups';
import EmployeeGroupBoard from './employee-group-board';
export default function ShiftGroupManager({
  data,
  employees,
  photos = {},
  busy,
  save,
}: {
  data: State;
  employees: string[];
  photos?: EmployeePhotos;
  busy: boolean;
  save: (state: State, message: string) => Promise<boolean>;
}) {
  const reference = data.shiftGroupRotation ?? defaultShiftGroupRotation;
  const [week, setWeek] = useState(reference.week),
    [aShift, setAShift] = useState(reference.aShift),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [working, setWorking] = useState(false),
    lock = useRef(false),
    locked = busy || working;
  useEffect(() => {
    setWeek(reference.week);
    setAShift(reference.aShift);
  }, [reference.week, reference.aShift]);
  async function store() {
    if (locked || lock.current) return;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    try {
      const next = setShiftGroups(data, {}, { week, aShift }, employees);
      if (!(await save(next, 'A/B heti műszakváltás mentve'))) throw Error('A heti váltás mentése nem sikerült.');
      setMessage('Heti műszakváltás mentve.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  return (
    <section className="panel shift-group-manager">
      <div className="panel-head">
        <div>
          <h2>A, B, C és D műszak összeállítása</h2>
          <p>
            Az A/B csoport hetente vált. A C műszak gépkezelői és a D műszak többi kollégája mindig délelőtt dolgozik.
          </p>
        </div>
      </div>
      <EmployeeGroupBoard data={data} extra={employees} photos={photos} busy={locked} save={save} />
      <h3>A/B heti váltás beállítása</h3>
      <div className="form-grid">
        <label className="field">
          <span>Referenciahét kezdete (hétfő)</span>
          <input
            type="date"
            value={week}
            disabled={locked}
            onChange={e => setWeek(e.target.value ? monday(e.target.value) : '')}
          />
        </label>
        <label className="field">
          <span>A műszak a referenciahéten</span>
          <select value={aShift} disabled={locked} onChange={e => setAShift(e.target.value as typeof aShift)}>
            <option>Délelőtt</option>
            <option>Délután</option>
          </select>
        </label>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="photo-success" role="status">
          {message}
        </div>
      )}
      <button type="button" className="button primary" disabled={locked || !week} onClick={store}>
        {working ? 'Mentés…' : 'Heti váltás mentése'}
      </button>
    </section>
  );
}
