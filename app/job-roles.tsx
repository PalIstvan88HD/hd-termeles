'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { State } from '../lib/model';
import { jobRoles, addJobRole, removeJobRole } from '../lib/employee-profiles';
export default function JobRoles({
  data,
  busy,
  save,
}: {
  data: State;
  busy: boolean;
  save: (state: State, message: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [working, setWorking] = useState(false);
  const locked = busy || working;
  async function update(kind: 'add' | 'remove', role: string) {
    if (locked) return;
    setError('');
    setMessage('');
    setWorking(true);
    try {
      const next = kind === 'add' ? addJobRole(data, role) : removeJobRole(data, role);
      if (!(await save(next, `Munkakör ${kind === 'add' ? 'felvéve' : 'törölve'}: ${role}`)))
        throw Error('A munkakörlista mentése nem sikerült.');
      if (kind === 'add') setName('');
      setMessage(kind === 'add' ? 'Munkakör felvéve.' : 'Munkakör törölve.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="panel job-roles">
      <div className="panel-head">
        <div>
          <h2>Munkakörök kezelése</h2>
          <p>Itt vehetsz fel új munkakört, amely azonnal kiválasztható a kollégáknál.</p>
        </div>
      </div>
      <form
        className="job-role-add"
        onSubmit={e => {
          e.preventDefault();
          update('add', name);
        }}
      >
        <label className="field">
          <span>Új munkakör neve</span>
          <input
            value={name}
            maxLength={100}
            required
            disabled={locked}
            onChange={e => setName(e.target.value)}
            placeholder="Például: Minőségellenőr"
          />
        </label>
        <button type="submit" className="button primary" disabled={locked || !name.trim()}>
          <Plus size={16} />
          Munkakör felvétele
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="photo-success" role="status">
          {message}
        </p>
      )}
      <div className="job-role-list">
        {jobRoles(data).map(role => {
          const count = Object.values(data.employeeProfiles ?? {}).filter(
            p => p.role === role || p.managerRole === role,
          ).length;
          return (
            <div key={role}>
              <span>
                <strong>{role}</strong>
                <small>{count ? `${count} kollégánál használatban` : 'Szabadon törölhető'}</small>
              </span>
              <button
                type="button"
                className="text-button danger"
                disabled={locked || count > 0}
                aria-label={role + ' munkakör törlése'}
                title={count ? 'Előbb rendeld másik munkakörbe az érintett kollégákat.' : 'Munkakör törlése'}
                onClick={() => update('remove', role)}
              >
                <Trash2 size={15} />
                Törlés
              </button>
            </div>
          );
        })}
      </div>
      <p className="footnote">
        Használatban lévő munkakör törléséhez előbb sorold át a kollégákat. A meglévő üzemi munkakörök automatikus
        műszakbeosztása változatlanul használható.
      </p>
    </section>
  );
}
