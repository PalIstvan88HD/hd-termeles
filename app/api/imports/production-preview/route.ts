import { siteUser } from '../../../../lib/server-workspace';
import { parseProductionWorkbook } from '../../../../lib/excel';
export async function POST(req: Request) {
  if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return Response.json({ error: 'Érvénytelen kérés.' }, { status: 403 });
  if (Number(req.headers.get('content-length')) > 51_000_000)
    return Response.json({ error: 'Legfeljebb 50 MB-os Excel-fájl tölthető fel.' }, { status: 413 });
  try {
    const form = await req.formData(),
      file = form.get('file');
    if (!(file instanceof File)) return Response.json({ error: 'Válassz termelési Excel-fájlt.' }, { status: 400 });
    if (file.size > 50_000_000)
      return Response.json({ error: 'Legfeljebb 50 MB-os Excel-fájl tölthető fel.' }, { status: 413 });
    const result = parseProductionWorkbook(await file.arrayBuffer(), file.name);
    return Response.json({ result }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : 'A termelési Excel nem olvasható be.' },
      { status: 422 },
    );
  }
}
