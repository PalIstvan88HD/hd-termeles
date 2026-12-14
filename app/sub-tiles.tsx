'use client';
import type { ComponentType } from 'react';

export type SubTile = {
  key: string;
  label: string;
  hint: string;
  Icon: ComponentType<{ size?: number }>;
};

/** Almenü csempékként: ikon, rövid felirat, a részletek info buborékban (egérrel vagy billentyűvel ráállva). */
export default function SubTiles({
  items,
  value,
  onSelect,
  label,
}: {
  items: SubTile[];
  value: string;
  onSelect: (key: string) => void;
  label: string;
}) {
  return (
    <nav className="sub-tiles" aria-label={label}>
      {items.map(({ key, label: text, hint, Icon }) => (
        <button
          key={key}
          type="button"
          className={value === key ? 'sub-tile active' : 'sub-tile'}
          aria-current={value === key ? 'page' : undefined}
          aria-describedby={`tip-${key}`}
          onClick={() => onSelect(key)}
        >
          <span className="sub-tile-icon">
            <Icon size={20} />
          </span>
          <span className="sub-tile-label">{text}</span>
          <span className="sub-tile-tip" role="tooltip" id={`tip-${key}`}>
            {hint}
          </span>
        </button>
      ))}
    </nav>
  );
}
