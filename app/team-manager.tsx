'use client';
// Gépkezelő csapatok beállítása: gépnormák, párosok (géptől függetlenül – együtt dolgoznak bármelyik gépen),
// lezárás és törlés. A csapatteljesítmény a Havi kimutatásban látható.
import MachineTeamNorms from './machine-team-norms';
import { useState, useRef } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { type State } from '../lib/model';
import { deleteTeamVersion, saveTeamVersion, teamOn, validateProductionTeams } from '../lib/production-teams';
import InfoDot from './info-dot';

export default function TeamManager({
  data,
  employees,
  busy,
  save,
  today,
}: {
  data: State;
  employees: string[];
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
  today: string;
}) {
  const [first, setFirst] = useState(''),
    [second, setSecond] = useState(''),
    [name, setName] = useState(''),
    [from, setFrom] = useState(today),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [working, setWorking] = useState(false),
    [closing, setClosing] = useState<Record<string, string>>({}),
    [materialDate, setMaterialDate] = useState(today),
    [assignment, setAssignment] = useState(''),
    [kg, setKg] = useState(''),
    lock = useRef(false),
    locked = busy || working;
  async function commit(next: () => State, text: string) {
    if (locked || lock.current) return false;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    try {
      if (!(await save(next(), text))) throw Error('A mentés nem sikerült. A kitöltött mezők megmaradtak.');
      setMessage(text);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  const teams = [...(data.productionTeams ?? [])].sort(
    (a, b) => (a.to ? 1 : 0) - (b.to ? 1 : 0) || b.from.localeCompare(a.from),
  );
  // ha a páros már szerepel egy csapatban, annak folytatásaként mentjük (új verzió)
  const sameTeam = (data.productionTeams ?? []).find(t => !t.to && [first, second].every(n => t.members.includes(n)));
  return (
    <>
      <MachineTeamNorms data={data} today={today} busy={locked} save={save} />
      <section className="panel team-setup">
        <h2>
          Csapatok
          <InfoDot text="Két kolléga közös teljesítménye bármelyik gépen. Új csapat mentésekor a tagok korábbi csapata a kezdőnap előtti nappal lezárul." />
        </h2>
        <form
          className="team-form"
          onSubmit={async e => {
            e.preventDefault();
            const ok = await commit(
              () =>
                saveTeamVersion(data, {
                  id: crypto.randomUUID(),
                  teamId: sameTeam?.teamId ?? crypto.randomUUID(),
                  name: name.trim() || first + ' + ' + second,
                  machine: sameTeam?.machine ?? 'Ferry',
                  members: [first, second],
                  from,
                  to: null,
                  targetLoads: null,
                }),
              `Csapat mentve: ${name.trim() || first + ' + ' + second} · ${from}-tól`,
            );
            if (ok) {
              setFirst('');
              setSecond('');
              setName('');
            }
          }}
        >
          {(
            [
              ['Első kolléga', first, setFirst],
              ['Második kolléga', second, setSecond],
            ] as const
          ).map(([label, value, set]) => (
            <label className="field" key={label}>
              <span>{label}</span>
              <select required value={value} disabled={locked} onChange={e => set(e.target.value)}>
                <option value="">Válassz…</option>
                {employees.map(n => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          ))}
          <label className="field">
            <span>Név (nem kötelező)</span>
            <input
              value={name}
              disabled={locked}
              maxLength={150}
              placeholder={first && second ? first + ' + ' + second : 'pl. Roland és Richárd'}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label className="field team-date">
            <span>Ettől</span>
            <input required type="date" value={from} disabled={locked} onChange={e => setFrom(e.target.value)} />
          </label>
          <button className="button primary" disabled={locked || !first || !second || first === second}>
            <UserPlus size={15} /> Mentés
          </button>
        </form>
        {first && second && first === second && <p className="error">Két különböző kollégát válassz.</p>}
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
        <div className="team-list">
          {teams.map(t => (
            <div key={t.id} className={'team-item' + (t.to ? ' closed' : '')}>
              <div className="team-item-main">
                <strong>{t.members.join(' + ')}</strong>
                <small>
                  {t.name !== t.members.join(' + ') ? t.name + ' · ' : ''}
                  {t.from} – {t.to ?? 'folyamatos'}
                </small>
              </div>
              <div className="team-item-actions">
                {!t.to && (
                  <>
                    <input
                      aria-label={t.name + ' utolsó közös munkanapja'}
                      type="date"
                      min={t.from}
                      value={closing[t.id] ?? today}
                      disabled={locked}
                      onChange={e => setClosing({ ...closing, [t.id]: e.target.value })}
                    />
                    <button
                      type="button"
                      className="button"
                      disabled={locked}
                      onClick={() =>
                        void commit(() => {
                          const next = {
                            ...data,
                            productionTeams: (data.productionTeams ?? []).map(row =>
                              row.id === t.id ? { ...row, to: closing[t.id] ?? today } : row,
                            ),
                          };
                          validateProductionTeams(next);
                          return next;
                        }, t.name + ' lezárva')
                      }
                    >
                      Lezárás
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="icon-button danger"
                  aria-label={t.name + ' törlése'}
                  title="Törlés"
                  disabled={locked}
                  onClick={() => {
                    if (confirm(`Törlöd: ${t.members.join(' + ')} (${t.from} – ${t.to ?? 'folyamatos'})?`))
                      void commit(() => deleteTeamVersion(data, t.id), t.name + ' törölve');
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
          {!teams.length && <p className="footnote">Még nincs csapat.</p>}
        </div>
        <details className="team-material">
          <summary>Csapat napi alapanyag-felhasználása</summary>
          <form
            className="team-form"
            onSubmit={e => {
              e.preventDefault();
              void commit(() => {
                const existing = data.teamMaterials?.find(
                  r => r.date === materialDate && r.assignmentId === assignment,
                );
                const next = {
                  ...data,
                  teamMaterials: [
                    ...(data.teamMaterials ?? []).filter(r => r.id !== existing?.id),
                    {
                      id: existing?.id ?? crypto.randomUUID(),
                      date: materialDate,
                      assignmentId: assignment,
                      kg: Number(kg),
                    },
                  ],
                };
                validateProductionTeams(next);
                return next;
              }, 'Csapat napi alapanyag-felhasználása mentve');
            }}
          >
            <label className="field team-date">
              <span>Nap</span>
              <input
                required
                type="date"
                value={materialDate}
                onChange={e => {
                  setMaterialDate(e.target.value);
                  setAssignment('');
                }}
              />
            </label>
            <label className="field">
              <span>Csapat</span>
              <select required value={assignment} onChange={e => setAssignment(e.target.value)}>
                <option value="">Válassz…</option>
                {(data.productionTeams ?? [])
                  .filter(t => teamOn(t, materialDate))
                  .map(t => (
                    <option key={t.id} value={t.id}>
                      {t.members.join(' + ')}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field team-date">
              <span>kg</span>
              <input required type="number" min="0" step="0.001" value={kg} onChange={e => setKg(e.target.value)} />
            </label>
            <button className="button" disabled={locked}>
              Mentés
            </button>
          </form>
        </details>
      </section>
    </>
  );
}
