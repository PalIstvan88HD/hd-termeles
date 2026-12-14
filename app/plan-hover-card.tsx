'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CatalogItem } from '../lib/catalog';
import type { Plan } from '../lib/model';
import { tooltipPosition } from '../lib/tooltip-position';
import { planCardData } from '../lib/plan-card';
const kg = (n: number | null | undefined) =>
  n === null || n === undefined ? 'Nincs megadva' : n.toLocaleString('hu-HU', { maximumFractionDigits: 3 }) + ' kg';
export default function PlanHoverCard({
  plan,
  catalog,
  children,
}: {
  plan: Plan;
  catalog: CatalogItem[];
  children: ReactNode;
}) {
  const [pos, setPos] = useState<ReturnType<typeof tooltipPosition>>(null),
    [imageError, setImageError] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubble = useRef<HTMLElement>(null);
  const id = useId();
  const data = planCardData(plan, catalog);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const hide = () => {
    cancel();
    setPos(null);
  };
  const show = () => {
    cancel();
    timer.current = setTimeout(() => {
      const r = root.current?.getBoundingClientRect();
      if (!r) return;
      setPos(tooltipPosition(r, { width: window.innerWidth, height: window.innerHeight }));
      setImageError(false);
    }, 220);
  };
  const delayHide = () => {
    cancel();
    timer.current = setTimeout(() => setPos(null), 160);
  };
  useEffect(() => {
    if (!pos) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    const scroll = (e: Event) => {
      if (bubble.current?.contains(e.target as Node)) return;
      hide();
    };
    window.addEventListener('keydown', esc);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', hide);
    window.addEventListener('dragstart', hide);
    return () => {
      window.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('dragstart', hide);
    };
  }, [pos]);
  useEffect(() => () => cancel(), []);
  return (
    <div
      className="plan-hover-anchor"
      ref={root}
      onMouseEnter={show}
      onMouseLeave={delayHide}
      onFocus={show}
      onBlur={delayHide}
      onPointerDownCapture={hide}
      onClickCapture={hide}
      aria-describedby={pos ? id : undefined}
    >
      {children}
      {pos &&
        createPortal(
          <aside
            ref={bubble}
            id={id}
            role="tooltip"
            className={'plan-hover-card' + (pos.maxHeight < 400 ? ' compact' : '')}
            style={pos}
          >
            <header>
              <strong>{plan.product}</strong>
              <small>{data.product?.sku || plan.sku || 'Cikkszám nincs megadva'}</small>
            </header>
            {data.image && !imageError ? (
              <img
                src={'/api/catalog/file?key=' + encodeURIComponent(data.image.key)}
                alt={plan.product}
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="plan-hover-no-image">
                {imageError ? 'A termékkép nem tölthető be.' : 'Termékkép még nincs feltöltve.'}
              </div>
            )}
            <dl>
              <div>
                <dt>Szerszám</dt>
                <dd>{plan.mold || data.tools.map(t => t.sku + ' · ' + t.name).join(', ') || 'Nincs megadva'}</dd>
              </div>
              <div>
                <dt>Szerszám sorozatszáma</dt>
                <dd>
                  {data.tools.length
                    ? data.tools.map(t => (
                        <span key={t.id}>
                          {data.tools.length > 1 ? t.sku + ': ' : ''}
                          {t.serialNumber || 'Nincs megadva'}
                        </span>
                      ))
                    : 'Nincs megadva'}
                </dd>
              </div>
              <div>
                <dt>Terméksúly</dt>
                <dd>{kg(data.product?.weightKg)}</dd>
              </div>
              <div>
                <dt>Fekete töltet</dt>
                <dd>{kg(data.product?.blackKg)}</dd>
              </div>
              <div>
                <dt>Natúr töltet</dt>
                <dd>{kg(data.product?.naturalKg)}</dd>
              </div>
              <div>
                <dt>Összes töltet</dt>
                <dd>
                  {data.product?.blackKg != null && data.product?.naturalKg != null
                    ? kg(data.product.blackKg + data.product.naturalKg)
                    : 'Hiányos töltetadat'}
                </dd>
              </div>
            </dl>
            <p>Az adatok a Termékek és szerszámok menüben szerkeszthetők.</p>
          </aside>,
          document.body,
        )}
    </div>
  );
}

/** Kis termékkép az öntésterv csempéjén (ha a terméknek van képe). */
export function PlanThumb({ plan, catalog }: { plan: Plan; catalog: CatalogItem[] }) {
  const [failed, setFailed] = useState(false);
  const image = planCardData(plan, catalog).image;
  if (!image || failed) return null;
  return (
    <img
      className="tile-thumb"
      src={'/api/catalog/file?key=' + encodeURIComponent(image.key)}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}
