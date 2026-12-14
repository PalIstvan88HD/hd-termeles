'use client';
// Élő kamerás vonalkód-olvasó (csak https-en érhető el a kamera). Ha a böngésző ismeri a beépített olvasót
// (BarcodeDetector – pl. Android Chrome), azt használja, különben a saját Code 128 / EAN-13 dekódert (lib/barcode).
// Csak Code 128 és EAN-13: a többi típusra a beépített olvasó a Code 128 egy részletét is „felismerte” (rossz kód).
// Egy kód csak két egymást követő azonos olvasás után fogadható el. A QR-kódot (ha a böngésző tudja) külön adjuk
// vissza: a címke QR-kódjában lehet a termék egyedi azonosítója.
import { useEffect, useRef, useState } from 'react';
import { decodeGray } from '../lib/barcode';

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string; format: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: {
      new (o: { formats: string[] }): Detector;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}
export const liveScanAvailable = () =>
  typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

export default function LiveScanner({
  onCode,
  onClose,
  onQr,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
  /** a képen látott QR-kód tartalma (a vonalkód elfogadása előtt hívódik) */
  onQr?: (text: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    [error, setError] = useState(''),
    [torch, setTorch] = useState<boolean | null>(null);
  const track = useRef<MediaStreamTrack | null>(null),
    done = useRef(onCode),
    qrDone = useRef(onQr);
  done.current = onCode;
  qrDone.current = onQr;
  useEffect(() => {
    let stop = false,
      stream: MediaStream | null = null,
      timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement('canvas');
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (stop) return stream.getTracks().forEach(t => t.stop());
        track.current = stream.getVideoTracks()[0];
        const caps = (track.current.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setTorch(false);
        video.current!.srcObject = stream;
        await video.current!.play();
      } catch (e) {
        setError(
          (e as Error).name === 'NotAllowedError'
            ? 'A kamera használata nincs engedélyezve. Engedélyezd a böngésző beállításaiban.'
            : 'A kamera nem indítható: ' + (e as Error).message,
        );
        return;
      }
      let detector: Detector | null = null;
      let last = '',
        qr = '';
      if (window.BarcodeDetector) {
        const want = ['code_128', 'ean_13', ...(qrDone.current ? ['qr_code'] : [])];
        const have = (await window.BarcodeDetector.getSupportedFormats?.().catch(() => [])) ?? [];
        const formats = have.length ? want.filter(f => have.includes(f)) : want;
        try {
          if (formats.length) detector = new window.BarcodeDetector({ formats });
        } catch {
          detector = null;
        }
      }
      const tick = async () => {
        if (stop) return;
        const v = video.current;
        if (v && v.readyState >= 2 && v.videoWidth) {
          let code: string | null = null;
          try {
            if (detector) {
              const found = await detector.detect(v);
              const q = found.find(f => f.format === 'qr_code');
              if (q?.rawValue) qr = q.rawValue;
              code = found.find(f => f.format !== 'qr_code')?.rawValue ?? null;
            }
            if (!code) {
              // saját dekóder: a kép középső sávja, kicsinyítve
              const scale = Math.min(1, 1280 / v.videoWidth);
              const w = Math.round(v.videoWidth * scale),
                h = Math.round(v.videoHeight * scale);
              canvas.width = w;
              canvas.height = h;
              const g = canvas.getContext('2d', { willReadFrequently: true })!;
              g.drawImage(v, 0, 0, w, h);
              const rgba = g.getImageData(0, 0, w, h).data;
              const gray = new Uint8ClampedArray(w * h);
              for (let i = 0, j = 0; i < gray.length; i++, j += 4)
                gray[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
              code = decodeGray(gray, w, h);
            }
          } catch {
            code = null;
          }
          // csak két egymás utáni azonos olvasás számít (egy elmosódott képkocka nem ad rossz kódot)
          const confirmed = !!code && code === last;
          last = code ?? '';
          if (confirmed && code && !stop) {
            if (qr) qrDone.current?.(qr.trim());
            navigator.vibrate?.(80);
            stop = true;
            stream?.getTracks().forEach(t => t.stop());
            done.current(code.trim());
            return;
          }
        }
        timer = setTimeout(tick, 220);
      };
      void tick();
    })();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach(t => t.stop());
    };
  }, []);
  return (
    <div className="fx-scanner" role="dialog" aria-label="Vonalkód beolvasása">
      <video ref={video} playsInline muted />
      <div className="fx-scan-frame" aria-hidden="true" />
      <p className="fx-scan-hint">{error || 'Tartsd a vonalkódot a keretbe, vízszintesen.'}</p>
      <div className="fx-scan-actions">
        {torch !== null && (
          <button
            type="button"
            className="fx-btn"
            onClick={async () => {
              try {
                await track.current?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
                setTorch(!torch);
              } catch {
                setTorch(null);
              }
            }}
          >
            {torch ? 'Lámpa ki' : 'Lámpa'}
          </button>
        )}
        <button type="button" className="fx-btn" onClick={onClose}>
          Mégse
        </button>
      </div>
    </div>
  );
}

/** QR-kód egy fotóról a böngésző beépített olvasójával (ha van, pl. Android Chrome); különben null. */
export async function qrFromFile(file: Blob): Promise<string | null> {
  try {
    if (!window.BarcodeDetector) return null;
    const have = (await window.BarcodeDetector.getSupportedFormats?.().catch(() => [])) ?? [];
    if (have.length && !have.includes('qr_code')) return null;
    const img = await createImageBitmap(file);
    const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(img);
    return found[0]?.rawValue ?? null;
  } catch {
    return null;
  }
}
