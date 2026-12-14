'use client';
import { useState, type ComponentType, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import InfoDot from './info-dot';

/**
 * Kimutatás-blokk: ikon, rövid cím, a magyarázat info buborékban. A fejlécre kattintva összecsukható;
 * csukott állapotban a tartalom nem töltődik be (csak megnyitáskor).
 */
export default function ReportBlock({
  title,
  info,
  Icon,
  children,
  id,
  defaultOpen = true,
}: {
  title: string;
  info?: string;
  Icon?: ComponentType<{ size?: number }>;
  children: ReactNode;
  id?: string;
  /** alapból nyitva (a fontos blokkok); a kiegészítők csukva indulnak */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={'report-block' + (open ? '' : ' collapsed')} id={id}>
      <h3 className="report-block-title">
        <button
          type="button"
          className="report-block-toggle"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          title={open ? 'Összecsukás' : 'Lenyitás'}
        >
          {Icon && (
            <span className="report-block-icon">
              <Icon size={17} />
            </span>
          )}
          {title}
          <ChevronDown size={16} className="report-block-chevron" />
        </button>
        {info && <InfoDot text={info} />}
      </h3>
      {open && children}
    </section>
  );
}
