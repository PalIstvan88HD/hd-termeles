'use client';
import { dayLabel } from '../lib/planner-calendar';
const letters = ['H', 'K', 'SZ', 'CS', 'P', 'SZ', 'V'];
export default function PlanDayPicker({
  dates,
  selected,
  onChange,
  disabled,
  row,
  overwritten,
}: {
  dates: string[];
  selected: string[];
  onChange: (dates: string[]) => void;
  disabled: boolean;
  row: number;
  overwritten: number;
}) {
  return (
    <fieldset className="plan-day-picker">
      <legend>Gyártási napok · {row + 1}. szerszámhely</legend>
      <div className="plan-day-buttons" role="group" aria-label="Gyártási napok kijelölése">
        {dates.map((date, index) => (
          <button
            type="button"
            key={date}
            disabled={disabled}
            aria-pressed={selected.includes(date)}
            aria-label={`${dayLabel(date, true)} · ${date}`}
            title={`${dayLabel(date, true)} · ${date}`}
            className={selected.includes(date) ? 'selected' : ''}
            onClick={() =>
              onChange(selected.includes(date) ? selected.filter(d => d !== date) : [...selected, date].sort())
            }
          >
            <strong>{letters[index]}</strong>
            <span>{dayLabel(date, true)}</span>
            <small>{date.slice(5).replace('-', '.')}</small>
          </button>
        ))}
      </div>
      <p>
        {selected.length} nap kijelölve. A termék, a szerszám és a napi célmennyiség ugyanennek a karnak és
        szerszámhelynek a kijelölt napjaira kerül.
      </p>
      {overwritten > 0 && (
        <p className="plan-day-overwrite" role="status">
          <strong>{overwritten} meglévő tervtételt felülír a mentés.</strong> Más karok és szerszámhelyek tételei
          megmaradnak.
        </p>
      )}
      <p>
        Több napnál a szerszámcsere-pipa az első kijelölt napra kerül. A kijelölt szombat vagy vasárnap mentéskor
        megjelenik a táblában.
      </p>
    </fieldset>
  );
}
