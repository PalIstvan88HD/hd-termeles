import { z } from 'zod';
import { siteUser } from '../../../lib/server-workspace';
import { writeCastingChecks } from '../../../lib/casting-checks-store';
const schema = z.object({
  marks: z.record(z.boolean()).refine(m => {
    const keys = Object.keys(m);
    return keys.length > 0 && keys.length <= 50 && keys.every(k => k.startsWith('casting:') && k.length <= 600);
  }),
});
export async function PATCH(req: Request) {
  if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return Response.json({ error: 'Érvénytelen kérés.' }, { status: 403 });
  try {
    const text = await req.text();
    if (text.length > 64000) return Response.json({ error: 'Túl sok jelölés egy kérésben.' }, { status: 413 });
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return Response.json({ error: 'Érvénytelen jelölés.' }, { status: 400 });
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success) return Response.json({ error: 'Érvénytelen jelölések.' }, { status: 400 });
    await writeCastingChecks(parsed.data.marks);
    return Response.json({ checked: parsed.data.marks }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A jelölések mentése nem sikerült. Próbáld újra.' }, { status: 500 });
  }
}
