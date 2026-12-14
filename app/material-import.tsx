'use client';
import { useRef, useState } from 'react';
import { approvedMaterialNames } from '../lib/material-names';
import ImportSuccess from './import-success';
import ImportRevokeDialog from './import-revoke-dialog';
import { revokeImportedFile } from '../lib/import-revocation';
import { Upload } from 'lucide-react';
import type { State } from '../lib/model';
import { addMaterialBatch, MaterialImportSkipped } from '../lib/materials';
import MaterialChoices from './material-choices';
import type { parseMaterialWorkbook } from '../lib/material-import';
export default function MaterialImport({
  data,
  save,
  busy,
  onSuccess,
  onStart,
}: {
  onStart?: () => void;
  onSuccess?: (message: string) => void;
  data: State;
  save: (s: State, message: string, revision?: number, onFailure?: (message: string) => void) => Promise<boolean>;
  busy: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ReturnType<typeof parseMaterialWorkbook> | null>(null),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    [success, setSuccess] = useState('');
  const [revokeId, setRevokeId] = useState<string | null>(null),
    [revokeError, setRevokeError] = useState(''),
    [successTitle, setSuccessTitle] = useState('Sikeres importálás');
  const revokeLock = useRef(false);
  async function revoke() {
    if (!revokeId || busy || working || revokeLock.current) return;
    revokeLock.current = true;
    setRevokeError('');
    setSuccess('');
    try {
      const message = await revokeImportedFile(data, 'material', revokeId, async (next, message) => {
        let failure = 'A visszavonás mentése nem sikerült. Próbáld újra.';
        if (
          !(await save(next, message, undefined, message => {
            failure = message;
          }))
        )
          throw Error(failure);
      });
      setSuccessTitle('Sikeres visszavonás');
      setSuccess(message);
      setRevokeId(null);
    } catch (e) {
      setRevokeError((e as Error).message);
    } finally {
      revokeLock.current = false;
    }
  }
  async function read(file: File) {
    onStart?.();
    setSuccessTitle('Sikeres importálás');
    setSuccess('');
    setError('');
    setPreview(null);
    setWorking(true);
    try {
      if (file.size > 25000000) throw Error('Legfeljebb 25 MB-os Excel választható.');
      const bytes = await file.arrayBuffer(),
        hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
          .map(v => v.toString(16).padStart(2, '0'))
          .join('');
      const { parseMaterialWorkbook } = await import('../lib/material-import');
      const parsed = parseMaterialWorkbook(bytes, file.name, hash);
      setPreview({
        ...parsed,
        batch: {
          ...parsed.batch,
          ...(file.lastModified > 0 ? { exportedAt: new Date(file.lastModified).toISOString() } : {}),
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="panel material-import">
      {success && <ImportSuccess title={successTitle} message={success} onDismiss={() => setSuccess('')} />}
      <div className="panel-head">
        <div>
          <h2>Alapanyag-felhasználás Excel-import</h2>
          <p>
            Natúr, fekete és színes polietilén, valamint a jóváhagyott habosító alapanyagok, raktári költségként
            könyvelve. Az árakat és az egyéb alkatrészeket nem használjuk.
          </p>
        </div>
        <button className="button primary" disabled={busy || working} onClick={() => fileRef.current?.click()}>
          <Upload size={15} />
          {working ? 'Feldolgozás…' : 'Alapanyag Excel importálása'}
        </button>
        <input
          ref={fileRef}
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
      <MaterialChoices data={data} save={save} busy={busy || working} />
      <details>
        <summary>Alapértelmezetten felismert alapanyagok · natúr, fekete és 26 jóváhagyott megnevezés</summary>
        <p>
          A 101… cikkszámú polietiléncsoportok mellett az alábbi megnevezéseket is elfogadjuk. A szóköz, kis- és
          nagybetű, kötőjel vagy aláhúzás eltérése nem számít.
        </p>
        <ul>
          {approvedMaterialNames.map(name => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </details>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {preview && (
        <section className="mrp-preview">
          <h3>{preview.batch.name}</h3>
          <p>
            {preview.batch.sourceRows} forrássor · {preview.batch.materialRows} alapanyagsor ·{' '}
            {preview.batch.excludedRows} egyéb sor kihagyva
          </p>
          <p>
            <strong>
              {preview.batch.records
                .filter(r => !r.off)
                .reduce((n, r) => n + r.kg, 0)
                .toLocaleString('hu-HU', { maximumFractionDigits: 2 })}{' '}
              kg
            </strong>{' '}
            nettó felhasználás. {preview.corrections} negatív korrekció levonva.
          </p>
          <div className="form-grid">
            <label className="field">
              <span>Teljes exportidőszak kezdete</span>
              <input
                type="date"
                value={preview.batch.from}
                onChange={e => setPreview({ ...preview, batch: { ...preview.batch, from: e.target.value } })}
              />
            </label>
            <label className="field">
              <span>Teljes exportidőszak vége</span>
              <input
                type="date"
                value={preview.batch.to}
                onChange={e => setPreview({ ...preview, batch: { ...preview.batch, to: e.target.value } })}
              />
            </label>
          </div>
          <p>
            Csak teljes időszaki exportot ments. Az új import az átfedő napok korábbi alapanyagadatait lecseréli.
            Ugyanannak a fájlnak az ismételt feltöltése nem növeli az összeget.
          </p>
          {preview.errors.length > 0 && <div className="error">{preview.errors.slice(0, 12).join(' / ')}</div>}
          {preview.partial && (
            <div className="error">
              Szűrt (pl. egy színre vagy vevőre leválogatott) exportnak tűnik: kevés sor jut egy napra. Nem menthető,
              mert felülírná a teljes alapanyag-adatot.
            </div>
          )}
          {preview.headerless && (
            <p className="notice">Fejléc nélküli lap: az oszlopokat a tartalmuk alapján ismertem fel.</p>
          )}
          <details>
            <summary>Beszámított alapanyagok</summary>
            {[...new Set(preview.batch.records.filter(r => !r.off).map(r => r.group || r.sku))].map(group => (
              <p key={group}>
                {group} ·{' '}
                {preview.batch.records
                  .filter(r => !r.off && (r.group || r.sku) === group)
                  .reduce((n, r) => n + r.kg, 0)
                  .toLocaleString('hu-HU')}{' '}
                kg
              </p>
            ))}
          </details>
          <details>
            <summary>Kihagyott termékcsoportok ({Object.keys(preview.excluded).length})</summary>
            {Object.entries(preview.excluded).map(([name, v]) => (
              <p key={name}>
                {name} · {v.rows} sor
              </p>
            ))}
          </details>
          <div className="photo-actions">
            <button
              className="button primary"
              disabled={
                busy ||
                working ||
                !!preview.errors.length ||
                preview.partial ||
                !preview.batch.from ||
                !preview.batch.to ||
                preview.batch.from > preview.batch.to ||
                preview.batch.records.some(r => r.date < preview.batch.from || r.date > preview.batch.to)
              }
              onClick={async () => {
                let next: State;
                try {
                  next = addMaterialBatch(data, preview.batch);
                } catch (e) {
                  if (!(e instanceof MaterialImportSkipped)) throw e;
                  setError(e.message);
                  setPreview(null);
                  return;
                }
                if (await save(next, 'Alapanyag-felhasználás importálva: ' + preview.batch.name)) {
                  const message = `${preview.batch.name} · ${preview.batch.materialRows} alapanyagsor · ${preview.batch.records
                    .filter(r => !r.off)
                    .reduce((n, r) => n + r.kg, 0)
                    .toLocaleString('hu-HU', {
                      maximumFractionDigits: 2,
                    })} kg · ${preview.batch.from} – ${preview.batch.to}.`;
                  if (onSuccess) onSuccess(message);
                  else setSuccess(message);
                  setPreview(null);
                }
              }}
            >
              Teljes időszak ellenőrzött mentése
            </button>
            <button className="button" onClick={() => setPreview(null)}>
              Mégse
            </button>
          </div>
        </section>
      )}
      <details>
        <summary>Korábbi alapanyag-importok és visszavonás · {data.materialImports?.length ?? 0}</summary>
        {data.materialImports?.map(b => (
          <div className="material-batch" key={b.id}>
            <span>
              {b.name} · {b.from} – {b.to} · {b.materialRows} alapanyagsor
            </span>
            <button
              type="button"
              className="button danger"
              disabled={busy || working}
              onClick={() => {
                setRevokeError('');
                setRevokeId(b.id);
              }}
            >
              Import visszavonása
            </button>
          </div>
        ))}
      </details>
      {revokeId && (
        <ImportRevokeDialog
          kind="material"
          name={data.materialImports?.find(b => b.id === revokeId)?.name ?? 'Korábbi alapanyag-import'}
          period={
            (data.materialImports?.find(b => b.id === revokeId)?.from ?? '—') +
            ' – ' +
            (data.materialImports?.find(b => b.id === revokeId)?.to ?? '—')
          }
          busy={busy || working}
          error={revokeError}
          onCancel={() => setRevokeId(null)}
          onConfirm={revoke}
        />
      )}
    </section>
  );
}
