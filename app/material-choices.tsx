'use client';
// Alapanyag-választó: az importokban látott összes alapanyag pipálható listája. A kipipált anyagok kerülnek a
// felhasználási statisztikákba (Áttekintés, havi kimutatás, TV); új anyag megjelenésekor elég kipipálni.
import { useMemo, useState } from 'react';
import { ListChecks, Search } from 'lucide-react';
import type { State } from '../lib/model';
import { materialCatalog, setMaterialSelection } from '../lib/materials';

const kgFmt = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 0 });

export default function MaterialChoices({
  data,
  save,
  busy,
}: {
  data: State;
  save: (s: State, message: string) => Promise<boolean>;
  busy: boolean;
}) {
  const list = useMemo(() => materialCatalog(data), [data]),
    [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    [working, setWorking] = useState('');
  const q = query.trim().toLocaleLowerCase('hu');
  const shown = q ? list.filter(m => [m.sku, m.name, m.group].some(v => v.toLocaleLowerCase('hu').includes(q))) : list;
  const onCount = list.filter(m => m.on).length,
    fresh = list.filter(m => !m.on && !m.auto && data.materialSelection?.[m.sku] === undefined).length;
  async function toggle(sku: string, on: boolean, label: string) {
    setError('');
    setWorking(sku);
    try {
      if (
        !(await save(
          setMaterialSelection(data, sku, on),
          `Alapanyag ${on ? 'statisztikába véve' : 'kihagyva'}: ${label} (${sku})`,
        ))
      )
        setError('A választás mentése nem sikerült.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking('');
    }
  }
  if (!list.length) return null;
  return (
    <details className="material-choices" open={fresh > 0}>
      <summary>
        <ListChecks size={16} /> Statisztikába vett alapanyagok · {onCount} / {list.length}
        {fresh > 0 && <span className="material-choices-new">{fresh} nem kipipált jelölt</span>}
      </summary>
      <p className="footnote">
        Pipáld ki, mely alapanyagok számítsanak bele a felhasználásba. Ha új alapanyag jelenik meg az exportban, itt
        kipipálva a korábbi és a későbbi importokban is beszámítódik.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <label className="material-choices-search">
        <Search size={15} />
        <input
          type="search"
          placeholder="Cikkszám vagy megnevezés"
          aria-label="Alapanyag keresése"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </label>
      <ul className="material-choices-list">
        {shown.map(m => (
          <li key={m.sku} className={m.on ? 'on' : ''}>
            <label>
              <input
                type="checkbox"
                checked={m.on}
                disabled={busy || !!working}
                onChange={e => void toggle(m.sku, e.target.checked, m.name)}
              />
              <span className="material-choices-name">
                <strong>{m.name}</strong>
                <small>
                  {m.sku} · {m.group}
                  {!m.auto && data.materialSelection?.[m.sku] === undefined ? ' · új jelölt' : ''}
                </small>
              </span>
              <span className="material-choices-kg">{kgFmt(m.kg)} kg</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
