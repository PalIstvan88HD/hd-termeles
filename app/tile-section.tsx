'use client';
// Csempés szakasz: csukva egy kattintható csempe (ikon + rövid cím, a leírás info buborékban),
// nyitva teljes szélességű panel bezáró gombbal. A korábbi teljes szélességű, lenyíló sorokat váltja.
import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { sectionIcon, sectionHint } from './section-icon';
import InfoDot from './info-dot';

export default function TileSection({
  id,
  title,
  description,
  children,
  defaultOpen = false,
  group,
  className = '',
  keepMounted = false,
}: {
  id?: string;
  title: string;
  description?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  group?: string;
  className?: string;
  /** Csukott állapotban is megtartja (rejtve) a tartalmat, így a még nem mentett űrlapadat nem vész el. */
  keepMounted?: boolean;
}) {
  const Icon = sectionIcon(title);
  const [open, setOpen] = useState(defaultOpen);
  const hint = sectionHint(title, description);
  return (
    <section id={id} data-report-group={group} className={`tile-section ${className} ${open ? 'is-open' : ''}`}>
      {open ? (
        <header className="tile-section-head">
          <span className="tile-section-icon">
            <Icon size={18} />
          </span>
          <h2>{title}</h2>
          {hint && <InfoDot text={hint} />}
          <button
            type="button"
            className="tile-section-close"
            aria-label={`${title} bezárása`}
            onClick={() => setOpen(false)}
          >
            <X size={16} />
          </button>
        </header>
      ) : (
        <button
          type="button"
          className="tile-section-tile"
          aria-expanded={false}
          aria-describedby={id ? id + '-tip' : undefined}
          onClick={() => setOpen(true)}
        >
          <span className="tile-section-icon">
            <Icon size={22} />
          </span>
          <strong>{title}</strong>
          {hint && (
            <span className="sub-tile-tip" role="tooltip" id={id ? id + '-tip' : undefined}>
              {hint}
            </span>
          )}
        </button>
      )}
      {/* A tartalom mindig ugyanazon a helyen van, így nyitáskor/csukáskor nem töltődik újra. */}
      {(open || keepMounted) && (
        <div className="tile-section-body" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}
