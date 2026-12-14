import { CheckCircle2, X } from 'lucide-react';
export default function ImportSuccess({
  message,
  onDismiss,
  title = 'Sikeres importálás',
}: {
  message: string;
  onDismiss: () => void;
  title?: string;
}) {
  return (
    <div className="import-success" role="status" aria-live="polite">
      <CheckCircle2 size={24} />
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
        <small>Az adatok mentése sikeresen megtörtént.</small>
      </div>
      <button type="button" className="icon-button" aria-label="Import visszajelzés bezárása" onClick={onDismiss}>
        <X size={18} />
      </button>
    </div>
  );
}
