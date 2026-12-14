'use client';
import { useEffect, useRef } from 'react';
export default function ImportRevokeDialog({
  name,
  period,
  kind = 'production',
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  period: string;
  kind?: 'production' | 'material';
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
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
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="import-revoke-title"
        aria-describedby="import-revoke-description"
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
              ),
              first = buttons[0],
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
          <h2 id="import-revoke-title">Import visszavonása</h2>
        </div>
        <div id="import-revoke-description">
          <p>
            <strong>{name}</strong>
          </p>
          <p>Érintett időszak: {period}</p>
          <p>
            {kind === 'production'
              ? 'A fájlhoz tartozó termelési import törlődik. A történeti gyűjtőben szereplő napokon újra a gyűjtő adatai érvényesülnek. Egy korábban lecserélt napi import nem áll vissza.'
              : 'A fájl alapanyag-importja törlődik. A még megőrzött korábbi importok adatai újra érvényesülhetnek.'}
          </p>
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
          <button type="button" className="button danger" disabled={busy} onClick={onConfirm}>
            {busy ? 'Visszavonás mentése…' : 'Import visszavonása'}
          </button>
        </div>
      </section>
    </div>
  );
}
