import { env } from 'cloudflare:workers';
import archive from '../../../../lib/employee-history.json';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { seniorityPDF } from '../../../../lib/seniority-pdf';
import { budapestToday } from '../../../../lib/model';
export async function GET() {
  try {
    if (!(await siteUser())) return new Response('Bejelentkezés szükséges.', { status: 401 });
    const photos = await env
      .DB!.prepare('SELECT key,name,object_key,content_type FROM employee_photos')
      .all<{ key: string; name: string; object_key: string; content_type: string }>();
    const bytes = await seniorityPDF(
      await readWorkspace(),
      budapestToday(),
      [...archive.names, ...photos.results.map(p => p.name)],
      async key => {
        const photo = photos.results.find(p => p.key === key);
        if (!photo) return;
        const object = await env.BUCKET!.get(photo.object_key);
        if (!object) return;
        return { bytes: new Uint8Array(await object.arrayBuffer()), type: photo.content_type };
      },
    );
    return new Response(new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="rotatech-ki-miota.pdf"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A Ki mióta PDF nem készíthető el. Próbáld újra.', { status: 500 });
  }
}
