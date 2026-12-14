'use client';
import { useRef, useState } from 'react';
import { Upload, Check, ChevronDown, X } from 'lucide-react';
import type { State } from '../lib/model';
import { importManufacturing } from '../lib/manufacturing';
import type { BacklogPreview } from '../lib/backlog-import';
export default function BacklogImport({
  data,
  save,
  busy,
  today,
  onSaved,
  compact = false,
}: {
  compact?: boolean;
  data: State;
  save: (state: State, message: string) => Promise<boolean>;
  busy: boolean;
  today: string;
  onSaved: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<BacklogPreview | null>(null),
    [values, setValues] = useState<Record<string, string>>({}),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const saved = data.manufacturing?.orders?.format === 'backlog' && !preview && !working && !error;
  const ready =
    !!preview &&
    !preview.errors.length &&
    preview.reviews.every(i => {
      const s = values[String(i.index)] ?? '',
        n = Number(s);
      return !!s.trim() && Number.isSafeInteger(n) && n >= 0 && n <= 10000000;
    });
  async function read(file: File) {
    setPreview(null);
    setValues({});
    setError('');
    setMessage('');
    setWorking(true);
    try {
      if (file.size > 25000000) throw Error('Legfeljebb 25 MB-os Excel választható.');
      const bytes = await file.arrayBuffer(),
        hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
          .map(v => v.toString(16).padStart(2, '0'))
          .join(''),
        { parseBacklogWorkbook } = await import('../lib/backlog-import');
      setPreview(parseBacklogWorkbook(bytes, file.name, hash));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function commit() {
    if (!preview || !ready) return;
    setError('');
    setWorking(true);
    try {
      const { resolveBacklog } = await import('../lib/backlog-import'),
        file = resolveBacklog(preview, values);
      const next = importManufacturing(data, 'orders', file, today);
      if (await save(next, `Megrendelésállomány importálva: ${file.name} · ${file.rows.length} részletes tétel`)) {
        setMessage(
          `Sikeres importálás · ${file.name} · ${file.rows.length} tétel, ${file.rows.reduce((n, r) => n + r.qty, 0).toLocaleString('hu-HU')} db nyitott igény. A korábbi rendeléslistát lecseréltük.`,
        );
        setPreview(null);
        onSaved();
      } else setError('Az import mentése nem sikerült. Az adatok nem változtak; próbáld újra.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <section
        className={
          'mrp-backlog-import ' +
          (compact ? 'mrp-import-card mrp-import-backlog-compact ' : '') +
          (preview ? 'is-import-pending' : saved ? 'is-import-saved' : '')
        }
      >
        <div className="panel-head">
          <div>
            <h3>{compact ? 'Megrendelésállomány' : 'Részletes megrendelésállomány importálása'}</h3>
            <p>Tagolt „Beérkezett megrendelések” export · határidők, kiszállítás és hátralévő igény</p>
          </div>
          <div className="import-card-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy || working}
              onClick={() => input.current?.click()}
            >
              <Upload size={15} />
              {working ? 'Feldolgozás…' : 'Megrendelésállomány Excel importálása'}
            </button>
            {preview && ready && (
              <button
                type="button"
                className="button primary import-approve"
                disabled={busy || working}
                onClick={commit}
              >
                Jóváhagyás
              </button>
            )}
          </div>
          <input
            ref={input}
            hidden
            type="file"
            accept=".xls,.xlsx"
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) read(file);
            }}
          />
        </div>
        <p className="footnote backlog-import-description">
          A Rendelések lista részletesebb változata: feltöltéskor lecseréli a korábbi rendeléseket. A
          részalkatrész-lista és a SharePoint-készlet megmarad. Ismételt feltöltés nem növeli meg kétszer az igényt.
        </p>
        {compact && (
          <small className="backlog-import-status">
            {data.manufacturing?.orders?.format === 'backlog'
              ? `${data.manufacturing.orders.name} · ${data.manufacturing.orders.rows.length} tétel · ${new Date(data.manufacturing.orders.at).toLocaleString('hu-HU')}`
              : 'Határidős, tagolt export · a korábbi rendeléslistát lecseréli'}
          </small>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {message && !compact && (
          <div className="import-success" role="status">
            <Check size={20} />
            <div>{message}</div>
            <button
              type="button"
              className="icon-button"
              aria-label="Import-visszajelzés bezárása"
              onClick={() => setMessage('')}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {preview && (
          <small className={'import-card-status ' + (preview.errors.length || !ready ? 'has-error' : '')}>
            {ready
              ? 'Ellenőrizve · jóváhagyásra vár'
              : preview.errors.length
                ? `${preview.errors.length} hiba · nyisd le az előnézetet`
                : `${preview.reviews.length} mennyiségi eltérés ellenőrizendő · nyisd le az előnézetet`}
          </small>
        )}
        {saved && (
          <small role="status" className="import-card-status">
            ✓ Sikeresen importálva és mentve
          </small>
        )}
      </section>
      {preview && (
        <details key={preview.file.id} className="mrp-preview import-preview backlog-preview">
          <summary>
            Megrendelésállomány · import előnézete · {preview.file.rows.length} tétel
            {ready ? ' · ellenőrizve' : ' · ellenőrzés szükséges'}
          </summary>
          <div className="import-preview-body">
            <h3>Megrendelésállomány ellenőrzése · {preview.file.name}</h3>
            <p>
              {preview.file.rows.length} részletes tétel · {preview.detailedOrders} rendelés · eredeti rendelt
              mennyiség: {preview.orderedTotal.toLocaleString('hu-HU')} db
            </p>
            {preview.warnings.map(w => (
              <p className="notice" key={w}>
                {w}
              </p>
            ))}
            {preview.errors.length > 0 && (
              <div className="error" role="alert">
                Az import blokkolva: {preview.errors.slice(0, 12).join(' / ')}
              </div>
            )}
            {preview.reviews.length > 0 && (
              <>
                <h4>Eltérő mennyiségek · {preview.reviews.length} tétel ellenőrzendő</h4>
                <p>
                  Az alábbi soroknál nem döntjük el automatikusan, melyik adat helyes. Add meg a még teljesítendő
                  mennyiséget; mentés előtt minden ilyen sort ellenőrizni kell.
                </p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Rendelés / tétel</th>
                        <th>Termék</th>
                        <th className="num">Rendelt</th>
                        <th className="num">Kiszállított</th>
                        <th className="num">Export szerinti hátralévő</th>
                        <th>Jóváhagyott nyitott igény</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.reviews.map(i => (
                        <tr key={i.index}>
                          <td>
                            {i.order}
                            <small className="block">
                              {i.lineId} · {i.row}. sor
                            </small>
                          </td>
                          <td>{i.name}</td>
                          <td className="num">{i.ordered}</td>
                          <td className="num">{i.shipped ?? '—'}</td>
                          <td className="num">{i.reportedRemaining ?? '—'}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="10000000"
                              step="1"
                              aria-label={`${i.order} ${i.lineId} jóváhagyott nyitott igény`}
                              value={values[String(i.index)] ?? ''}
                              disabled={busy || working}
                              onChange={e => setValues({ ...values, [String(i.index)]: e.target.value })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <details>
              <summary>
                <ChevronDown size={14} />
                Részletes tételek, mennyiségek és határidők
              </summary>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Rendelés / tétel</th>
                      <th>Cikkszám / termék</th>
                      <th className="num">Rendelt</th>
                      <th className="num">Kiszállított</th>
                      <th className="num">Nyitott igény</th>
                      <th>Határidő</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.file.rows.slice(0, 300).map((r, i) => (
                      <tr key={i}>
                        <td>
                          {r.order}
                          <small className="block">{r.lineId}</small>
                        </td>
                        <td>
                          {r.missingSku ? 'Cikkszám nincs megadva' : r.sku}
                          <small className="block">{r.name}</small>
                        </td>
                        <td className="num">{r.orderedQty}</td>
                        <td className="num">{r.shippedQty ?? '—'}</td>
                        <td className="num">
                          {preview.reviews.some(v => v.index === i) ? values[String(i)] || 'Ellenőrizendő' : r.qty}
                        </td>
                        <td>{r.dueDate ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.file.rows.length > 300 && (
                <p>Az első 300 sor látható; minden tétel ellenőrzésre és mentésre kerül.</p>
              )}
            </details>
            <div className="photo-actions">
              <span className="footnote">A jóváhagyást az importcsempén, az Excel importálása gomb alatt találod.</span>
              <button className="button" disabled={busy || working} onClick={() => setPreview(null)}>
                Mégse
              </button>
            </div>
          </div>
        </details>
      )}
    </>
  );
}
