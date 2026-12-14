'use client';
// Szerszámcserék a NormaX tényadatokból: összesen, gépenként, naponta, valamint a leggyakrabban cserélt karok és termékek.
import { useMemo } from 'react';
import { Wrench } from 'lucide-react';
import { arms, type Actual } from '../lib/model';
import { MONTHS_SHORT as MONTHS } from '../lib/format';

const machineOf = (arm: string) => arms.find(a => a.id === arm)?.machine ?? arm.split('-')[0];
const COLORS: Record<string, string> = { Ferry: '#2f7fd8', Orex: '#e0662f', RisingSun: '#1f9d6b' };
const nf = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 0 });

export default function ToolChangesPanel({
  records,
  from,
  to,
  machine = 'Mind',
}: {
  records: Actual[];
  from: string;
  to: string;
  machine?: string;
}) {
  const d = useMemo(() => {
    const rows = records.filter(
      r =>
        r.kind === 'Szerszámcsere' &&
        r.date >= from &&
        r.date <= to &&
        (machine === 'Mind' || machineOf(r.arm) === machine),
    );
    const sum = (list: Actual[]) => list.reduce((n, r) => n + r.qty, 0);
    const group = (key: (r: Actual) => string) => {
      const m = new Map<string, number>();
      for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.qty);
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    // legfeljebb ~2 hónapnál napi, hosszabb időszaknál havi bontás
    const daily = Date.parse(to) - Date.parse(from) <= 62 * 86400000;
    const days = group(r => (daily ? r.date : r.date.slice(0, 7))).sort((a, b) => a[0].localeCompare(b[0])),
      dayCount = new Set(records.filter(r => r.date >= from && r.date <= to).map(r => r.date)).size;
    return {
      total: sum(rows),
      perDay: dayCount ? sum(rows) / dayCount : 0,
      machines: group(r => machineOf(r.arm)),
      arms: group(r => r.arm).slice(0, 8),
      products: group(r => r.product || 'Nincs megadva').slice(0, 8),
      days,
      daily,
    };
  }, [records, from, to, machine]);
  if (!d.total)
    return (
      <p className="footnote">Ebben az időszakban nincs rögzített szerszámcsere (NormaX „Szerszámcsere” fázis).</p>
    );
  const maxDay = Math.max(1, ...d.days.map(x => x[1])),
    maxArm = Math.max(1, ...d.arms.map(x => x[1])),
    maxProduct = Math.max(1, ...d.products.map(x => x[1]));
  return (
    <div className="tool-changes">
      <div className="tool-changes-kpis">
        <div>
          <Wrench size={18} />
          <span>Összes csere</span>
          <strong>{nf(d.total)}</strong>
        </div>
        <div>
          <span>Átlag / termelési nap</span>
          <strong>{d.perDay.toLocaleString('hu-HU', { maximumFractionDigits: 1 })}</strong>
        </div>
        {d.machines.map(([m, v]) => (
          <div key={m}>
            <span>
              <i style={{ background: COLORS[m] ?? '#7d8b96' }} /> {m}
            </span>
            <strong>
              {nf(v)} <small>{Math.round((v / d.total) * 100)}%</small>
            </strong>
          </div>
        ))}
      </div>
      <figure className="tool-changes-days">
        <figcaption>{d.daily ? 'Cserék naponta' : 'Cserék havonta'}</figcaption>
        <div className="tool-changes-cols">
          {d.days.map(([day, v]) => (
            <div key={day} title={`${day}: ${nf(v)} csere`}>
              <b>{nf(v)}</b>
              <i style={{ height: (v / maxDay) * 100 + '%' }} />
              <span>
                {d.daily
                  ? day.slice(5).replace('-', '.')
                  : MONTHS[Number(day.slice(5, 7)) - 1] + (day.slice(5, 7) === '01' ? ' ' + day.slice(2, 4) : '')}
              </span>
            </div>
          ))}
        </div>
      </figure>
      <div className="tool-changes-lists">
        {(
          [
            ['Leggyakrabban cserélt öntőkarok', d.arms, maxArm],
            ['Leggyakrabban cserélt termékek', d.products, maxProduct],
          ] as const
        ).map(([title, list, max]) => (
          <div key={title}>
            <h4>{title}</h4>
            <ul>
              {list.map(([name, v]) => (
                <li key={name}>
                  <span title={name}>{name}</span>
                  <i>
                    <b style={{ width: (v / max) * 100 + '%', background: COLORS[machineOf(name)] ?? '#2f7fd8' }} />
                  </i>
                  <strong>{nf(v)}</strong>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
