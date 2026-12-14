// A telefonos űrlapok törzsadatai egy kis válaszban (a teljes munkaterület-állapot letöltése nélkül):
// mai csapatok, aktív kollégák munkakörrel, termékek cikkszámmal (vonalkódhoz), szerszámok, öntőkarok.
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { activeEmployees } from '../../../../lib/employee-directory';
import { employeeProfile } from '../../../../lib/employee-profiles';
import { teamOn } from '../../../../lib/production-teams';
import { budapestToday, arms } from '../../../../lib/model';

const today = budapestToday;

export async function GET() {
  const user = await siteUser();
  if (!user) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  try {
    const state = await readWorkspace(),
      day = today();
    const catalog = state.catalog ?? [];
    return Response.json(
      {
        me: user.displayName,
        teams: (state.productionTeams ?? [])
          .filter(t => teamOn(t, day))
          .map(t => ({ name: t.name, machine: t.machine, members: t.members })),
        employees: activeEmployees(state)
          .map(name => ({ name, role: employeeProfile(state, name).role ?? '' }))
          .sort((a, b) => a.name.localeCompare(b.name, 'hu')),
        // a törzsadat termékei + a készlet-Excel törzsadatban nem szereplő cikkei (a keresés mindent találjon)
        products: [
          ...catalog.filter(p => p.kind === 'product').map(p => ({ sku: p.sku, name: p.name })),
          ...(state.manufacturing?.stock?.rows ?? [])
            .filter(r => r.sku && !catalog.some(p => p.kind === 'product' && p.sku === r.sku))
            .map(r => ({ sku: r.sku, name: r.name })),
        ].filter((p, i, all) => (p.sku || p.name) && (!p.sku || all.findIndex(x => x.sku === p.sku) === i)),
        tools: catalog.filter(p => p.kind === 'tool').map(p => ({ sku: p.sku, name: p.name })),
        arms: arms.map(a => ({ id: a.id, machine: a.machine })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A törzsadatok nem tölthetők be.' }, { status: 500 });
  }
}
