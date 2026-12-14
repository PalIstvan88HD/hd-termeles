import products from '../../../../lib/product-history.json';
import seed from '../../../../lib/seed.json';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { productRange } from '../../../../lib/toplists';
import { productRecords } from '../../../../lib/product-lookup';
import { budapestToday, type Actual } from '../../../../lib/model';

// Terméklekérdezés: egy termék öntött sorai a terméknév-előzményből (2025-től) és a napi importokból.
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const q = new URL(req.url).searchParams,
      name = (q.get('name') ?? '').trim(),
      sku = (q.get('sku') ?? '').trim();
    if (!name || name.length > 500 || sku.length > 100) return Response.json({ error: 'Érvénytelen termék.' }, { status: 400 });
    const state = await readWorkspace(),
      today = budapestToday(),
      rows = productRange(products.records as Actual[], state.imports, '2025-01-01', today, seed.imports.map(b => b.id));
    return Response.json({ records: productRecords({ name, sku }, rows) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A termék statisztikája most nem tölthető be.' }, { status: 500 });
  }
}
