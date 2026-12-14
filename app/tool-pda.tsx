'use client';
// PDA › Karbantartás › Öntőszerszám létrehozása: formaszám (4 jegy), késztermék-cikkszámok, fotó, tárhely, súly, megjegyzés.
import { useEffect, useRef, useState } from 'react';
import { prepareCatalogImage } from '../lib/catalog-image';
import SuggestInput, { suggestionHits } from './suggest-input';

type Meta = {
  locations: string[];
  products: { sku: string; name: string }[];
  tools: { number: string; name: string; skus: string[] }[];
};

export default function ToolPda() {
  const [meta, setMeta] = useState<Meta | null>(null),
    [number, setNumber] = useState(''),
    [sku, setSku] = useState(''),
    [skus, setSkus] = useState<string[]>([]),
    [photo, setPhoto] = useState<File | null>(null),
    [preview, setPreview] = useState(''),
    [location, setLocation] = useState(''),
    [weight, setWeight] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(''),
    [error, setError] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  const load = () =>
    fetch('/api/catalog/pda-tool', { cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as Meta & { error?: string };
        if (!r.ok) throw Error(j.error);
        setMeta(j);
      })
      .catch(e => setError((e as Error).message));
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const existing = meta?.tools.find(t => t.number === number.trim());
  const productOf = (s: string) => meta?.products.find(p => p.sku.toLowerCase() === s.trim().toLowerCase());
  function addSku(raw = sku) {
    // vonalkódolvasóból „cikkszám · név” formában is jöhet
    const s = raw.split(' · ')[0].trim();
    if (!s) return;
    // pontos cikkszám, különben név / cikkszámrész, ha egyetlen termékre illik
    const hits = suggestionHits(
      (meta?.products ?? []).map(p => ({ value: p.sku, hint: p.name })),
      s,
      2,
    );
    const p = productOf(s) ?? (hits.length === 1 ? productOf(hits[0].value) : undefined);
    if (!p)
      return setError(
        hits.length
          ? `Több termék illik erre: ${s}. Válaszd ki a listából.`
          : `A(z) ${s} nincs a Termékek között.`,
      );
    setError('');
    setSkus(list => (list.includes(p.sku) ? list : [...list, p.sku]));
    setSku('');
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!/^\d{4}$/.test(number.trim())) return setError('Az öntőforma száma 4 jegyű szám legyen.');
    if (!skus.length) return setError('Adj hozzá legalább egy késztermék-cikkszámot.');
    if (!photo) return setError('Készíts fényképet a szerszámról.');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('number', number.trim());
      form.append('skus', skus.join(','));
      form.append('location', location);
      form.append('weight', weight);
      form.append('note', note);
      form.append('file', await prepareCatalogImage(photo), 'szerszam.jpg');
      const r = await fetch('/api/catalog/pda-tool', { method: 'POST', body: form });
      const j = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!r.ok) throw Error(j.error || 'A mentés nem sikerült.');
      setMsg(j.message ?? 'Mentve.');
      setNumber('');
      setSkus([]);
      setPhoto(null);
      setPreview('');
      setLocation('');
      setWeight('');
      setNote('');
      void load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!meta) return <p className="fx-pad">{error || 'Betöltés…'}</p>;
  return (
    <form className="fx-form" onSubmit={submit}>
      {msg && <p className="fx-ok fx-pad">{msg}</p>}
      {error && <p className="fx-error fx-pad">{error}</p>}
      <section className="fx-card">
        <label className="fx-label" htmlFor="tp-number">
          Öntőforma száma (4 jegy)
        </label>
        <input
          id="tp-number"
          className="fx-input"
          inputMode="numeric"
          maxLength={4}
          required
          value={number}
          onChange={e => setNumber(e.target.value.replace(/\D/g, ''))}
        />
        {existing && (
          <small>
            Már nyilvántartott forma: {existing.name}
            {existing.skus.length ? ' · cikkszámok: ' + existing.skus.join(', ') : ''}. A mentés kiegészíti.
          </small>
        )}
      </section>
      <section className="fx-card">
        <label className="fx-label" htmlFor="tp-sku">
          Késztermék cikkszáma (több is lehet)
        </label>
        <div className="fx-row">
          <SuggestInput
            id="tp-sku"
            className="fx-input"
            options={meta.products.map(p => ({ value: p.sku, hint: p.name }))}
            onPick={addSku}
            placeholder="Vonalkód, cikkszám vagy név"
            value={sku}
            onChange={e => setSku(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSku();
              }
            }}
          />
          <button type="button" className="fx-btn" onClick={() => addSku()}>
            Hozzáad
          </button>
        </div>
        {skus.map(s => (
          <div key={s} className="fx-row tp-sku">
            <span>
              <b>{s}</b> · {productOf(s)?.name}
            </span>
            <button type="button" className="fx-btn" aria-label={s + ' eltávolítása'} onClick={() => setSkus(skus.filter(x => x !== s))}>
              ✕
            </button>
          </div>
        ))}
      </section>
      <section className="fx-card">
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setPhoto(f);
            setPreview(URL.createObjectURL(f));
          }}
        />
        <button type="button" className="fx-btn" onClick={() => camera.current?.click()}>
          📷 {photo ? 'Új fénykép' : 'Fénykép a szerszámról'}
        </button>
        {preview && <img className="tp-preview" src={preview} alt="A szerszám fényképe" />}
      </section>
      <section className="fx-card">
        <label className="fx-label" htmlFor="tp-loc">
          Tárhely, ahova a szerszám került
        </label>
        <SuggestInput
          id="tp-loc"
          className="fx-input"
          options={meta.locations.map(l => ({ value: l }))}
          onPick={setLocation}
          placeholder="pl. A-01"
          value={location}
          onChange={e => setLocation(e.target.value)}
        />
        <label className="fx-label" htmlFor="tp-weight">
          Súly (kg)
        </label>
        <input
          id="tp-weight"
          className="fx-input"
          inputMode="decimal"
          value={weight}
          onChange={e => setWeight(e.target.value)}
        />
        <label className="fx-label" htmlFor="tp-note">
          Megjegyzés
        </label>
        <textarea id="tp-note" className="fx-input" rows={3} maxLength={1500} value={note} onChange={e => setNote(e.target.value)} />
      </section>
      <button className="fx-btn fx-primary" disabled={busy}>
        {busy ? 'Mentés…' : existing ? 'Öntőszerszám kiegészítése' : 'Öntőszerszám létrehozása'}
      </button>
    </form>
  );
}
