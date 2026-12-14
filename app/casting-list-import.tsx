'use client';
import { useState, useRef } from 'react';
import { Upload, CheckCircle2 } from 'lucide-react';
import type { State } from '../lib/model';
import { castingListFromFile } from '../lib/import-actions';
export default function CastingListImport({
  data,
  save,
  busy,
  today,
  week,
}: {
  data: State;
  save: (s: State, m: string) => Promise<boolean>;
  busy: boolean;
  today: string;
  week?: string;
}) {
  const input = useRef<HTMLInputElement>(null),
    lock = useRef(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  async function read(file: File) {
    if (busy || lock.current) return;
    lock.current = true;
    setWorking(true);
    setError('');
    setSuccess('');
    try {
      const { state, message, log } = await castingListFromFile(file, data, today, week);
      if (!(await save(state, log))) throw Error('A mentés nem sikerült. A korábbi gyártási lista megmaradt.');
      setSuccess(message + ' · sikeresen betöltve.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  return (
    <div className="casting-import" data-casting-importing={working ? 'true' : 'false'}>
      <button
        type="button"
        className="button primary"
        disabled={busy || working}
        onClick={() => input.current?.click()}
      >
        <Upload size={17} />
        {working ? 'Beolvasás és mentés…' : 'Gyártási lista importálása · Munka1'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".xls,.xlsx"
        aria-label="Munka1 gyártási lista Excel kiválasztása"
        disabled={busy || working}
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="casting-success" role="status">
          <CheckCircle2 size={17} />
          {success}
        </p>
      )}
    </div>
  );
}
