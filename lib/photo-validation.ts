export const MAX_PHOTO_BYTES = 2_000_000;
export function photoContentType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length < 16 || bytes.length > MAX_PHOTO_BYTES) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) return 'image/png';
  const text = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  return null;
}
/**
 * A kérés törzse legfeljebb `max` bájtig (folyamként számolva, így a content-length nélküli, darabolt küldés sem
 * kerülheti meg); fölötte null. A formData-s végpontok ebből építenek új kérést.
 */
export async function readLimited(req: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null;
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}
/** Korlátos méretű multipart űrlap (null = túl nagy). */
export async function limitedForm(req: Request, max: number) {
  const body = await readLimited(req, max);
  if (!body) return null;
  return new Request(req.url, { method: 'POST', headers: req.headers, body }).formData();
}
