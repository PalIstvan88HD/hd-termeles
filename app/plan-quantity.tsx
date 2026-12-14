'use client';
import { useRef, useState } from 'react';
export default function PlanQuantity({
  qty,
  disabled,
  label,
  onSave,
}: {
  qty: number | null;
  disabled: boolean;
  label: string;
  onSave: (qty: number | null) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false),
    [value, setValue] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const active = useRef(false),
    canceled = useRef(false),
    input = useRef<HTMLInputElement>(null);
  function open() {
    canceled.current = false;
    setValue(qty === null ? '' : String(qty));
    setError('');
    setEditing(true);
  }
  async function commit() {
    if (active.current || disabled || canceled.current) return;
    if (input.current?.validity.badInput) {
      setError('Érvényes egész darabszámot adj meg.');
      return;
    }
    const next = value.trim() === '' ? null : Number(value);
    if (next !== null && (!Number.isSafeInteger(next) || next < 0 || next > 10000000)) {
      setError('0 vagy pozitív egész darabszámot adj meg.');
      return;
    }
    if (next === qty) {
      setEditing(false);
      return;
    }
    active.current = true;
    setSaving(true);
    setError('');
    try {
      if (await onSave(next)) setEditing(false);
      else setError('Nem sikerült menteni. Az értéket megtartottam.');
    } finally {
      active.current = false;
      setSaving(false);
    }
  }
  return (
    <div
      className={'tile-qty ' + (editing ? 'editing' : '')}
      draggable={false}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      onDragStart={e => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onBlur={e => {
        if (editing && !e.currentTarget.contains(e.relatedTarget as Node)) commit();
      }}
    >
      {editing ? (
        <>
          <div className="tile-qty-controls">
            <input
              ref={input}
              autoFocus
              type="number"
              min="0"
              max="10000000"
              step="1"
              aria-label={label + ' elvárt napi darabszáma'}
              placeholder="db"
              value={value}
              disabled={disabled || saving}
              onChange={e => setValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  canceled.current = true;
                  setEditing(false);
                  setError('');
                }
              }}
            />
            <button
              type="button"
              disabled={disabled || saving}
              title="Célmennyiség mentése"
              aria-label="Célmennyiség mentése"
              onMouseDown={e => e.preventDefault()}
              onClick={commit}
            >
              ✓
            </button>
            <button
              type="button"
              disabled={disabled || saving}
              aria-label="Módosítás elvetése"
              title="Mégse"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                canceled.current = true;
                setEditing(false);
                setError('');
              }}
            >
              ×
            </button>
          </div>
          {error && <small role="alert">{error}</small>}
        </>
      ) : (
        <button
          type="button"
          className="tile-qty-value"
          disabled={disabled}
          onClick={open}
          title="Kattints a napi célmennyiség megadásához"
          aria-label={label + ' napi cél szerkesztése: ' + (qty === null ? 'nincs megadva' : qty + ' darab')}
        >
          {qty === null ? 'Cél nincs megadva' : qty.toLocaleString('hu-HU') + ' db'} <span aria-hidden="true">✎</span>
        </button>
      )}
    </div>
  );
}
