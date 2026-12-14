'use client';

import { useRef, useState, type InputHTMLAttributes } from 'react';
import { searchMatch } from '../lib/field';

// A <datalist> a telefonos böngészőkben nem nyílik le, asztalon pedig a képernyő szélére lóg:
// helyette a mező alatt, a lap folyamában megjelenő találati lista.
export type Suggestion = { value: string; hint?: string };

const norm = (s: string) =>
  s
    .toLocaleLowerCase('hu')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function suggestionHits(options: Suggestion[], query: string, max = 12) {
  const q = norm(query.trim());
  // szavanként, sorrendtől / szóköztől / írásjeltől függetlenül (ugyanaz, mint a PDA-keresők)
  return options
    .filter(o => o.value !== query && (!q || searchMatch(o.value + ' ' + (o.hint ?? ''), query)))
    .slice(0, max);
}

export default function SuggestInput({
  options,
  onPick,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { options: Suggestion[]; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hits = open ? suggestionHits(options, String(input.value ?? '')) : [];
  return (
    <div className="fx-suggest-box">
      <input
        autoComplete="off"
        {...input}
        onFocus={e => {
          clearTimeout(closing.current);
          setOpen(true);
          input.onFocus?.(e);
        }}
        onBlur={e => {
          // kis késleltetés, hogy a listára koppintás még célba érjen
          closing.current = setTimeout(() => setOpen(false), 200);
          input.onBlur?.(e);
        }}
      />
      {hits.length > 0 && (
        <ul className="fx-suggest" role="listbox">
          {hits.map(o => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  onPick(o.value);
                  setOpen(false);
                }}
              >
                <b>{o.value}</b>
                {o.hint && <small>{o.hint}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
