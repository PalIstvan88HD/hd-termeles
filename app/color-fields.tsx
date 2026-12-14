'use client';
// Termék színösszetétele a szerkesztőkben (Cikkszámok, Terméklekérdezés): soronként szöveges szín + színpaletta
// (kölcsönösen kitöltik egymást: a palettán kattintva a szöveg, a szöveg begépelésekor a paletta jelölése frissül),
// és a mennyisége (kg/db), alapanyagnév nélkül: a rendelési igény színenként számol (az alapanyag színe a nevéből jön).
// Több sor is lehet (pl. fekete termék = natúr + fekete).
import { Plus, X } from 'lucide-react';
import type { State } from '../lib/model';
import type { CatalogItem, ProductColor } from '../lib/catalog';
import { paletteColor, swatchHex } from '../lib/material-lookup';

const palette = Object.entries(swatchHex).filter(([c]) => c !== 'Nincs besorolva');

export default function ColorFields({
  colors = [],
  onChange,
}: {
  colors?: ProductColor[];
  onChange: (colors: ProductColor[] | undefined) => void;
}) {
  const set = (i: number, patch: Partial<ProductColor>) => onChange(colors.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <fieldset className="color-fields">
      <legend>Töltet (szín, súly) · egy termékhez több sor</legend>
      {colors.map((c, i) => {
        const active = paletteColor(c.color);
        return (
          <div key={i} className="color-item">
            <div className="color-row">
              <label className="field">
                <span>Szín</span>
                <input value={c.color} maxLength={100} placeholder="pl. Narancs" onChange={e => set(i, { color: e.target.value })} />
              </label>
              <label className="field">
                <span>Töltősúly (kg/db)</span>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  step="0.001"
                  placeholder="Nincs megadva"
                  value={c.kg ?? ''}
                  onChange={e => set(i, { kg: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </label>
              <button
                type="button"
                className="button color-del"
                aria-label={`${i + 1}. szín törlése`}
                onClick={() => onChange(colors.length > 1 ? colors.filter((_, j) => j !== i) : undefined)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="ml-palette" role="radiogroup" aria-label={`${i + 1}. szín palettája`}>
              {palette.map(([name, hex]) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={active === name}
                  className={'ml-swatch' + (active === name ? ' active' : '')}
                  onClick={() => set(i, { color: name })}
                >
                  <span className="ml-dot big" style={{ background: hex }} /> {name}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <button type="button" className="button" onClick={() => onChange([...colors, { color: '' }])}>
        <Plus size={14} /> Töltet hozzáadása
      </button>
    </fieldset>
  );
}

type TechPatch = Partial<Pick<CatalogItem, 'colors' | 'ovenMinutes' | 'ovenTempC' | 'toolChangeNote'>>;
const numOrNull = (v: string) => (v === '' ? null : Number(v));
/** A termék gyártási adatai a szerkesztőkben: kemencebeállítás, töltet (színsorok), szerszámcsere-megjegyzés. */
export function TechFields({ item, onChange }: { item: CatalogItem; data: State; onChange: (patch: TechPatch) => void }) {
  return (
    <>
      <fieldset className="color-fields">
        <legend>Kemencebeállítás</legend>
        <div className="color-row oven-row">
          <label className="field">
            <span>Kemencében töltött idő (perc)</span>
            <input type="number" min="0" max="1440" step="1" placeholder="Nincs megadva" value={item.ovenMinutes ?? ''} onChange={e => onChange({ ovenMinutes: numOrNull(e.target.value) })} />
          </label>
          <label className="field">
            <span>Hőfok (°C)</span>
            <input type="number" min="0" max="600" step="1" placeholder="Nincs megadva" value={item.ovenTempC ?? ''} onChange={e => onChange({ ovenTempC: numOrNull(e.target.value) })} />
          </label>
        </div>
      </fieldset>
      <ColorFields colors={item.colors} onChange={colors => onChange({ colors })} />
      <label className="field color-fields-note">
        <span>Szerszámcsere megjegyzés (magasítás, plusz súly)</span>
        <textarea rows={2} maxLength={1000} value={item.toolChangeNote ?? ''} placeholder="pl. 10 cm magasítás, +20 kg súly" onChange={e => onChange({ toolChangeNote: e.target.value || undefined })} />
      </label>
    </>
  );
}
