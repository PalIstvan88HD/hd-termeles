'use client';
// Profilkép kivágása: négyzetes keret, húzással mozgatható, csúszkával nagyítható.
// Alapból a kép felső részére áll (álló fotón ott a fej); ha a böngésző ismeri a FaceDetector API-t, az arcra igazít.
import { useEffect, useRef, useState } from 'react';

const FRAME = 280,
  OUT = 512;
type Crop = { cx: number; cy: number; zoom: number };
type Box = { x: number; y: number; width: number; height: number };
type FaceDetectorCtor = new (o?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect: (img: ImageBitmap) => Promise<{ boundingBox: Box }[]>;
};

/** Kezdő kivágás: arc köré (ha van), különben álló képen a felső harmad, fekvőn a közép. */
export function initialCrop(w: number, h: number, face?: Box): Crop {
  const side = Math.min(w, h);
  if (face) {
    // az arc a kivágás kb. felét töltse ki, a fej teteje és a váll is látsszon
    const zoom = Math.max(1, Math.min(4, side / (Math.max(face.width, face.height) * 2.1)));
    return clamp(w, h, { zoom, cx: face.x + face.width / 2, cy: face.y + face.height * 0.55 });
  }
  return clamp(w, h, { zoom: 1, cx: w / 2, cy: h > w ? side / 2 + (h - w) * 0.12 : h / 2 });
}
export function clamp(w: number, h: number, c: Crop): Crop {
  const zoom = Math.max(1, Math.min(4, c.zoom)),
    half = Math.min(w, h) / zoom / 2;
  return { zoom, cx: Math.max(half, Math.min(w - half, c.cx)), cy: Math.max(half, Math.min(h - half, c.cy)) };
}
/** A kivágott négyzet 512×512-es JPEG-ként. */
export async function renderCrop(bitmap: ImageBitmap, c: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('A böngésző nem tudta előkészíteni a képet.');
  const half = Math.min(bitmap.width, bitmap.height) / c.zoom / 2;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, OUT, OUT);
  ctx.drawImage(bitmap, c.cx - half, c.cy - half, half * 2, half * 2, 0, 0, OUT, OUT);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(Error('A kép előkészítése nem sikerült.'))), 'image/jpeg', 0.9),
  );
}

export default function PhotoCropper({
  source,
  name,
  onCancel,
  onSave,
}: {
  source: Blob;
  name: string;
  onCancel: () => void;
  onSave: (blob: Blob) => Promise<void>;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null),
    [url, setUrl] = useState(''),
    [crop, setCrop] = useState<Crop | null>(null),
    [face, setFace] = useState<'searching' | 'found' | 'none' | 'unsupported'>('searching'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const drag = useRef<{ x: number; y: number; c: Crop } | null>(null);
  useEffect(() => {
    let live = true;
    const u = URL.createObjectURL(source);
    setUrl(u);
    void (async () => {
      try {
        const bmp = await createImageBitmap(source);
        if (!live) return bmp.close();
        setBitmap(bmp);
        setCrop(initialCrop(bmp.width, bmp.height));
        const FD = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
        if (!FD) return setFace('unsupported');
        const faces = await new FD({ fastMode: true, maxDetectedFaces: 1 }).detect(bmp).catch(() => []);
        if (!live) return;
        if (faces[0]) {
          setCrop(initialCrop(bmp.width, bmp.height, faces[0].boundingBox));
          setFace('found');
        } else setFace('none');
      } catch {
        setError('A képet a böngésző nem tudja megnyitni.');
      }
    })();
    return () => {
      live = false;
      URL.revokeObjectURL(u);
    };
  }, [source]);
  useEffect(() => () => bitmap?.close(), [bitmap]);

  const w = bitmap?.width ?? 1,
    h = bitmap?.height ?? 1,
    side = Math.min(w, h);
  const scale = crop ? FRAME / (side / crop.zoom) : 1;
  const set = (c: Crop) => setCrop(clamp(w, h, c));
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal photo-crop-modal" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <h2 id="crop-title">Profilkép igazítása · {name}</h2>
        <p className="footnote ld-wrap">
          Húzd a képet úgy, hogy az arc a kör közepén legyen, a csúszkával nagyíts.
          {face === 'found' && ' Az arcot a program megkereste – szükség esetén igazíts rajta.'}
        </p>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div
          className="photo-crop-frame"
          style={{ width: FRAME, height: FRAME }}
          onPointerDown={e => {
            if (!crop) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, c: crop };
          }}
          onPointerMove={e => {
            const d = drag.current;
            if (d) set({ ...d.c, cx: d.c.cx - (e.clientX - d.x) / scale, cy: d.c.cy - (e.clientY - d.y) / scale });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={e => crop && set({ ...crop, zoom: crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) })}
        >
          {crop && url && (
            <img
              src={url}
              alt=""
              draggable={false}
              style={{ width: w * scale, height: h * scale, left: FRAME / 2 - crop.cx * scale, top: FRAME / 2 - crop.cy * scale }}
            />
          )}
          <span className="photo-crop-ring" aria-hidden="true" />
        </div>
        <label className="field photo-crop-zoom">
          <span>Nagyítás</span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={crop?.zoom ?? 1}
            disabled={!crop}
            onChange={e => crop && set({ ...crop, zoom: Number(e.target.value) })}
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="button" disabled={busy} onClick={onCancel}>
            Mégse
          </button>
          <button
            type="button"
            className="button"
            disabled={!bitmap || busy}
            onClick={() => bitmap && setCrop(initialCrop(bitmap.width, bitmap.height))}
          >
            Alaphelyzet
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!bitmap || !crop || busy}
            onClick={async () => {
              if (!bitmap || !crop) return;
              setBusy(true);
              setError('');
              try {
                await onSave(await renderCrop(bitmap, crop));
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Mentés…' : 'Mentés'}
          </button>
        </div>
      </div>
    </div>
  );
}
