'use client';
import { useEffect, useRef } from 'react';
import type { PlanClearScope } from '../lib/planner-actions';
import { weekDays } from '../lib/model';
export default function ClearWeekDialog({
  week,
  count,
  busy,
  error,
  issued,
  onCancel,
  onConfirm,
  scope,
}: {
  scope?: PlanClearScope;
  week: string;
  count: number;
  busy: boolean;
  error: string;
  issued: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const title =
    scope?.kind === 'row'
      ? 'Szerszámhely sorának törlése'
      : scope?.kind === 'day'
        ? 'Nap öntéstervének törlése'
        : scope?.kind === 'arm'
          ? 'Öntőkar heti tervének törlése'
          : 'Aktuális hét törlése';
  const target =
    scope?.kind === 'row'
      ? scope.arm + ' · ' + (scope.row + 1) + '. szerszámhely · ' + week + ' – ' + weekDays(week)[6]
      : scope?.kind === 'day'
        ? scope.date
        : scope?.kind === 'arm'
          ? scope.arm + ' · ' + week + ' – ' + weekDays(week)[6]
          : week + ' – ' + weekDays(week)[6];
  const dialog = useRef<HTMLElement>(null),
    cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    if (busy) dialog.current?.focus();
  }, [busy]);
  return (
    <div
      className="modal-backdrop clear-week-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <section
        tabIndex={-1}
        ref={dialog}
        className="modal clear-week-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-week-title"
        aria-describedby="clear-week-description"
        onKeyDown={e => {
          if (e.key === 'Escape' && !busy) {
            e.preventDefault();
            onCancel();
          }
          if (e.key === 'Tab') {
            if (busy) {
              e.preventDefault();
              return;
            }
            const buttons = Array.from(
              dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
            );
            const first = buttons[0],
              last = buttons.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="modal-heading">
          <h2 id="clear-week-title">{title}</h2>
        </div>
        <div id="clear-week-description">
          <p>
            <strong>{target}</strong>
          </p>
          <p>
            {scope?.kind === 'row'
              ? 'Biztosan törlöd csak ennek a szerszámhelynek a teljes heti sorát és tételeit, a rejtett hétvégi tételekkel együtt?'
              : scope?.kind === 'day'
                ? 'Biztosan törlöd ennek a napnak az összes tervtételét, minden gépről és karról?'
                : scope?.kind === 'arm'
                  ? 'Biztosan törlöd ennek az öntőkarnak a teljes heti tervét, a rejtett hétvégi tételekkel és a kar plusz szerszámsoraival együtt?'
                  : 'Biztosan törlöd ennek a hétnek a teljes öntéstervét minden gépről és karról, a rejtett hétvégi tételekkel és a plusz szerszámsorokkal együtt?'}
          </p>
          <p>
            <strong>{count} tervtétel</strong> törlődik.
          </p>
          {scope?.kind === 'row' ? (
            <p>
              A többi szerszámhely adatai megmaradnak. Az egyenes karokon legalább két, a többi karon legalább egy
              alaphely mindig megmarad. A minimum elérésekor csak a kijelölt hely tételei törlődnek; felette a sorok
              összezárnak. A + Új sor gombbal további helyet adhatsz hozzá.
            </p>
          ) : (
            scope && (
              <p>
                A {scope.kind === 'day' ? 'nap oszlopa' : 'kar sora'} megmarad, és új termékeket tervezhetsz bele.{' '}
                {scope.kind === 'day'
                  ? 'A többi nap terve nem változik.'
                  : 'A többi kar és a többi hét terve nem változik.'}
              </p>
            )
          )}
          {!count && (
            <p>
              Ebben a kijelölésben nincs tervtétel.
              {scope?.kind === 'row'
                ? ' Az üres plusz sor törlődik, a kötelező alaphelyek megmaradnak.'
                : scope?.kind !== 'day'
                  ? ' Az esetleges plusz sorok alaphelyzetbe állnak.'
                  : ''}
            </p>
          )}
          <p>A műszakbeosztás és a terméktörzs megmarad.</p>
          {issued && (
            <p className="notice">
              A korábban kiadott PDF és a TV-n látható kiadás megmarad. Az új tervet később külön kell kiadni.
            </p>
          )}
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button ref={cancel} type="button" className="button" disabled={busy} onClick={onCancel}>
            Mégse
          </button>
          <button type="button" className="button danger clear-week-confirm" disabled={busy} onClick={onConfirm}>
            {busy
              ? 'Törlés mentése…'
              : scope?.kind === 'row'
                ? 'Igen, törlöm ezt a szerszámhelyet'
                : scope?.kind === 'day'
                  ? 'Igen, törlöm ezt a napot'
                  : scope?.kind === 'arm'
                    ? 'Igen, törlöm a kar heti tervét'
                    : 'Igen, törlöm a teljes hetet'}
          </button>
        </div>
      </section>
    </div>
  );
}
