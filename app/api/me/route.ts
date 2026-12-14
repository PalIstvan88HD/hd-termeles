import { siteUser } from '../../../lib/server-workspace';

/** A bejelentkezett felhasználó neve az oldalsávhoz. */
export async function GET() {
  const user = await siteUser();
  return Response.json(
    { name: user?.displayName ?? null },
    { status: user ? 200 : 401, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
