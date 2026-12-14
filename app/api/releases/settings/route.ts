import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { siteUser } from '../../../../lib/server-workspace';
import { mailConfiguration, mailReady } from '../../../../lib/release-store';
import type { SavedRecipient } from '../../../../lib/mail-recipients';
export async function GET() {
  if (!(await siteUser())) return new Response(null, { status: 401 });
  const rows = await env
    .DB!.prepare(
      'SELECT id,recipient,recipient_name AS recipientName FROM communication_settings ORDER BY recipient_name,id',
    )
    .all<SavedRecipient>();
  const legacy = rows.results.find(r => r.id === 'default');
  return Response.json(
    {
      settings: legacy ?? { recipient: '', recipientName: '' },
      recipients: rows.results.filter(r => !!r.recipient),
      mailReady: mailReady(),
      sender: mailConfiguration().from ?? '',
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
export async function POST(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    if (req.headers.get('origin') !== new URL(req.url).origin) return new Response(null, { status: 403 });
    const input = (await req.json()) as Record<string, unknown>;
    if (input.action === 'remove') {
      const id = z
        .string()
        .regex(/^(?:default|contact:[0-9a-f-]{36})$/)
        .parse(input.id);
      await env.DB!.prepare('DELETE FROM communication_settings WHERE id=?').bind(id).run();
      return Response.json({ removed: id });
    }
    const b = z
      .object({
        id: z
          .string()
          .regex(/^(?:default|contact:[0-9a-f-]{36})$/)
          .optional(),
        recipient: z.union([z.literal(''), z.string().email().max(254)]),
        recipientName: z.string().max(150),
      })
      .safeParse(input);
    if (!b.success) return Response.json({ error: 'Érvénytelen e-mail-cím vagy címzettnév.' }, { status: 400 });
    const id = b.data.id ?? (input.action === 'save' ? 'contact:' + crypto.randomUUID() : 'default'),
      recipient = b.data.recipient.trim();
    if (input.action === 'save' && !recipient)
      return Response.json({ error: 'Adj meg egy e-mail-címet.' }, { status: 400 });
    const duplicate = recipient
      ? await env
          .DB!.prepare('SELECT id FROM communication_settings WHERE lower(recipient)=lower(?) AND id!=?')
          .bind(recipient, id)
          .first()
      : null;
    if (duplicate)
      return Response.json({ error: 'Ez az e-mail-cím már szerepel a mentett címzettek között.' }, { status: 400 });
    const count = await env
        .DB!.prepare('SELECT COUNT(*) AS total FROM communication_settings')
        .first<{ total: number }>(),
      exists = await env.DB!.prepare('SELECT id FROM communication_settings WHERE id=?').bind(id).first();
    if (!exists && (count?.total ?? 0) >= 100)
      return Response.json({ error: 'Legfeljebb 100 címzett menthető.' }, { status: 400 });
    await env
      .DB!.prepare(
        'INSERT INTO communication_settings (id,recipient,recipient_name) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET recipient=excluded.recipient,recipient_name=excluded.recipient_name',
      )
      .bind(id, recipient, b.data.recipientName.trim())
      .run();
    return Response.json({
      settings: { recipient, recipientName: b.data.recipientName.trim() },
      recipient: { id, recipient, recipientName: b.data.recipientName.trim() },
    });
  } catch {
    return Response.json({ error: 'A címzett nem menthető. Ellenőrizd az adatokat.' }, { status: 400 });
  }
}
