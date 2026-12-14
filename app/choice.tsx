'use client';
// Lenyíló lista helyett: kattintható „chip”-csoport kevés, rögzített választási lehetőséghez (gép, nézet, mutató…).
import type { ComponentType } from 'react';

export type ChoiceOption<T extends string | number> = {
  value: T;
  label: string;
  hint?: string;
  Icon?: ComponentType<{ size?: number }>;
};

export default function Choice<T extends string | number>({
  value,
  onChange,
  options,
  label,
  size = 'md',
  disabled = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: (ChoiceOption<T> | T)[];
  label: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}) {
  const list = options.map(o => (typeof o === 'object' ? o : { value: o, label: String(o) })) as ChoiceOption<T>[];
  return (
    <div className={'choice choice-' + size} role="radiogroup" aria-label={label} title={label}>
      {list.map(o => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          data-value={String(o.value)}
          className={o.value === value ? 'on' : ''}
          title={o.hint}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.Icon && <o.Icon size={size === 'sm' ? 13 : 15} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A gépszűrő egységes chip-listája. */
export const machineOptions = [
  { value: 'Mind', label: 'Összes gép' },
  { value: 'Ferry', label: 'Ferry' },
  { value: 'Orex', label: 'Orex' },
  { value: 'RisingSun', label: 'RisingSun' },
];
