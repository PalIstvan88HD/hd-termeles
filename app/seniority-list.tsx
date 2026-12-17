'use client';
// Műszak és személyzet → Ki mióta: minden aktív kolléga belépése és a nálunk töltött idő, a legrégebbi elöl.
import { Hourglass, Printer } from 'lucide-react';
import { seniorityList, tenureText } from '../lib/employee-directory';
import type { State } from '../lib/model';
import { employeeKey, type EmployeePhotos } from '../lib/employees';

export default function SeniorityList({
  data,
  today,
  extra,
  photos = {},
}: {
  data: State;
  today: string;
  extra: string[];
  photos?: EmployeePhotos;
}) {
  const rows = seniorityList(data, today, extra),
    missing = rows.filter(r => !r.fromProfile).length;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Ki mióta dolgozik a Rotatechnél</h2>
          <p>
            {rows.length} aktív kolléga, a legrégebbi elöl. Belépés: a Kollégák adatlapján megadott nap
            {missing
              ? `; ${missing} kollégánál ez hiányzik, náluk az első beosztott nap látszik (dőlt), vagy semmi`
              : ''}
            .
          </p>
        </div>
        <a className="button primary" href="/api/reports/seniority" target="_blank" rel="noreferrer">
          <Printer size={16} />
          PDF / Nyomtatás
        </a>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th aria-label="Fénykép" />
              <th>Név</th>
              <th>Munkakör</th>
              <th>Belépés</th>
              <th>Nálunk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name}>
                <td>{i + 1}</td>
                <td>
                  {photos[employeeKey(r.name)] ? (
                    <img
                      src={
                        '/api/employees/photo?employee=' +
                        encodeURIComponent(employeeKey(r.name)) +
                        '&v=' +
                        encodeURIComponent(photos[employeeKey(r.name)].updatedAt)
                      }
                      alt=""
                      width={40}
                      height={40}
                      loading="lazy"
                      style={{ borderRadius: '50%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : null}
                </td>
                <td>{r.name}</td>
                <td>{r.role}</td>
                <td
                  title={
                    r.joined && !r.fromProfile ? 'Az adatlapon nincs belépés; ez az első beosztott nap' : undefined
                  }
                >
                  {r.fromProfile ? r.joined : r.joined ? <em>{r.joined}</em> : '–'}
                </td>
                <td>{tenureText(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
