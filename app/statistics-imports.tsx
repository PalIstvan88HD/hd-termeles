'use client';
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import type { State } from '../lib/model';
import { statisticsFromFile } from '../lib/import-actions';
/** Készletlista importja saját beállításokkal: a készlet napja, és hogy a külön készlethelyek sorai összeadhatók-e. */
export default function StockImport({
  data,
  save,
  busy,
  today,
}: {
  data: State;
  save: (s: State, m: string) => Promise<boolean>;
  busy: boolean;
  today: string;
}) {
  const input = useRef<HTMLInputElement>(null),
    lock = useRef(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [date, setDate] = useState(today),
    [sum, setSum] = useState(false);
  async function read(file: File) {
    if (busy || lock.current) return;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    try {
      const r = await statisticsFromFile('stock', file, data, today, { date, sum });
      if (!(await save(r.state, r.log))) throw Error('A mentés nem sikerült. A korábbi adatok megmaradtak.');
      setMessage(r.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  const current = data.manufacturing?.stock;
  return (
    <div className="statistics-imports">
      <label className="field">
        Készlet napja
        <input type="date" value={date} disabled={busy || working} onChange={e => setDate(e.target.value)} />
      </label>
      <label className="check-field">
        <input type="checkbox" checked={sum} disabled={busy || working} onChange={e => setSum(e.target.checked)} />
        Külön készlethelyek azonos cikkszámú sorai összeadhatók
      </label>
      <input
        ref={input}
        type="file"
        hidden
        accept=".xls,.xlsx"
        aria-label="Készletlista kiválasztása"
        disabled={busy || working}
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }}
      />
      <button
        type="button"
        className="button primary"
        disabled={busy || working}
        onClick={() => input.current?.click()}
      >
        <Upload size={16} />
        {working ? 'Beolvasás és mentés…' : 'Készletlista kiválasztása'}
      </button>
      <small>{current ? current.name + ' · ' + current.rows.length + ' sor' : 'Még nincs betöltve'}</small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="casting-success">
          {message}
        </p>
      )}
    </div>
  );
}
