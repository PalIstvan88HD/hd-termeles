'use client';
import Choice, { machineOptions } from './choice';
import { useState, useRef } from 'react';
import type { State } from '../lib/model';
import { teamOn, validateProductionTeams, productionMachines, type ProductionMachine } from '../lib/production-teams';
export default function QualityManager({
  data,
  today,
  busy,
  save,
}: {
  data: State;
  today: string;
  busy: boolean;
  save: (s: State, m: string) => Promise<boolean>;
}) {
  const [machine, setMachine] = useState<ProductionMachine>('Ferry');
  const [date, setDate] = useState(today),
    [assignment, setAssignment] = useState(''),
    [product, setProduct] = useState(''),
    [defect, setDefect] = useState(''),
    [qty, setQty] = useState('1'),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    lock = useRef(false),
    [editing, setEditing] = useState('');
  const locked = busy || working,
    teams = (data.productionTeams ?? []).filter(t => teamOn(t, date));
  async function commit(next: State, message: string) {
    if (locked || lock.current) return false;
    lock.current = true;
    setWorking(true);
    setError('');
    try {
      validateProductionTeams(next);
      if (!(await save(next, message)))
        throw Error('A minőségügyi mentés nem sikerült. A megadott adatok megmaradtak.');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  return (
    <section className="panel">
      <h2>Minőségügy · hibás termék rögzítése</h2>
      <p>
        Termék, hiba és hibás darabszám az adott napon érvényes csapathoz rendelve. Ezek a kézi hibabejegyzések külön
        adatforrást jelentenek; nem vonódnak le újra a NormaX termelési tényből.
      </p>
      {!data.productionTeams?.length && (
        <p className="notice">Előbb hozz létre gépkezelő párost a Törzsadatok → Gépkezelő csapatok részben.</p>
      )}
      <form
        onSubmit={async e => {
          e.preventDefault();
          const old = data.qualityEntries?.find(q => q.id === editing),
            entry = {
              id: editing || crypto.randomUUID(),
              date,
              assignmentId: assignment,
              machine,
              product: product.trim(),
              defect: defect.trim(),
              qty: Number(qty),
              at: old?.at ?? new Date().toISOString(),
            };
          if (
            await commit(
              { ...data, qualityEntries: [...(data.qualityEntries ?? []).filter(q => q.id !== editing), entry] },
              editing ? 'Minőségügyi bejegyzés javítva' : 'Minőségügyi hiba rögzítve',
            )
          ) {
            setProduct('');
            setDefect('');
            setQty('1');
            setEditing('');
          }
        }}
      >
        <div className="form-grid">
          <label className="field">
            Hiba napja
            <input
              required
              type="date"
              value={date}
              disabled={locked}
              onChange={e => {
                setDate(e.target.value);
                setAssignment('');
              }}
            />
          </label>
          <label className="field">
            Hozzárendelt csapat
            <select
              required
              value={assignment}
              disabled={locked}
              onChange={e => {
                setAssignment(e.target.value);
                setMachine(teams.find(t => t.id === e.target.value)?.machine ?? 'Ferry');
              }}
            >
              <option value="">Válassz csapatot…</option>
              {teams.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.machine} · {t.members.join(' + ')}
                </option>
              ))}
            </select>
          </label>
          <div className="choice-field">
            <span>Gép</span>
            <Choice
              label="Gép"
              size="sm"
              value={machine}
              disabled={locked}
              onChange={m => setMachine(m as ProductionMachine)}
              options={[...productionMachines]}
            />
          </div>
          <label className="field">
            Termék / cikkszám
            <input
              required
              maxLength={500}
              list="quality-products"
              value={product}
              disabled={locked}
              onChange={e => setProduct(e.target.value)}
            />
            <datalist id="quality-products">
              {data.products.slice(0, 1000).map(p => (
                <option key={p}>{p}</option>
              ))}
            </datalist>
          </label>
          <label className="field">
            Hibás mennyiség · db
            <input
              required
              type="number"
              min="1"
              max="100000"
              step="1"
              value={qty}
              disabled={locked}
              onChange={e => setQty(e.target.value)}
            />
          </label>
        </div>
        <label className="field">
          Hiba leírása
          <textarea
            required
            maxLength={2000}
            rows={3}
            value={defect}
            disabled={locked}
            onChange={e => setDefect(e.target.value)}
          />
        </label>
        <button className="button primary" disabled={locked}>
          {editing ? 'Javítás mentése' : 'Hiba mentése'}
        </button>
        {editing && (
          <button
            type="button"
            className="button"
            disabled={locked}
            onClick={() => {
              setEditing('');
              setProduct('');
              setDefect('');
            }}
          >
            Javítás elvetése
          </button>
        )}
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <h3>Hibabejegyzések</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nap</th>
              <th>Csapat / gép</th>
              <th>Termék</th>
              <th>Hiba</th>
              <th>Db</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {[...(data.qualityEntries ?? [])]
              .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at))
              .map(q => {
                const t = data.productionTeams?.find(t => t.id === q.assignmentId);
                return (
                  <tr key={q.id}>
                    <td>{q.date}</td>
                    <td>
                      {t?.name}
                      <small>
                        {q.machine ?? t?.machine} · {t?.members.join(' + ')}
                      </small>
                    </td>
                    <td>{q.product}</td>
                    <td>{q.defect}</td>
                    <td>{q.qty}</td>
                    <td>
                      <button
                        className="text-button"
                        disabled={locked}
                        onClick={() => {
                          setEditing(q.id);
                          setDate(q.date);
                          setAssignment(q.assignmentId);
                          setMachine(q.machine ?? t?.machine ?? 'Ferry');
                          setProduct(q.product);
                          setDefect(q.defect);
                          setQty(String(q.qty));
                        }}
                      >
                        Javítás
                      </button>
                      <button
                        className="text-button danger"
                        disabled={locked}
                        onClick={() =>
                          void commit(
                            { ...data, qualityEntries: (data.qualityEntries ?? []).filter(r => r.id !== q.id) },
                            'Minőségügyi téves bejegyzés törölve',
                          )
                        }
                      >
                        Törlés
                      </button>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {!data.qualityEntries?.length && (
        <p className="notice">Még nincs rögzített minőségügyi hiba. Ez nem jelent igazoltan hibamentes termelést.</p>
      )}
    </section>
  );
}
