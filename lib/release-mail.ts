import { env } from 'cloudflare:workers';
import { parseRecipients } from './mail-recipients';
import { getRelease, releaseSnapshot, mailReady, mailConfiguration, base64 } from './release-store';
import { releaseLabel, releaseFilename, type ReleaseMeta, type ReleaseSnapshot } from './releases';
export function message(s: ReleaseSnapshot) {
  return {
    subject: `${releaseLabel(s.kind)} elkészült · ${s.week} · v${s.version}`,
    text: `Elkészült a ${s.week} kezdetű hét ${s.kind === 'plan' ? 'öntésterve' : 'műszakbeosztása'}.\n\nKiadás: ${s.createdAt}\nVerzió: ${s.version}\nKiadta: ${s.actor}\n\nA kiadott terv PDF-mellékletként csatolva.${s.changes.length ? '\n\nVáltozások az előző kiadáshoz képest:\n' + s.changes.join('\n') : ''}\n\nHD-ROTATECH KFT.`,
  };
}
export async function sendReleaseEmail(r: ReleaseMeta) {
  if (r.emailStatus === 'accepted') return r;
  if (r.emailStatus === 'sending') {
    if (!r.emailAt || Date.now() - Date.parse(r.emailAt) < 60000) return r;
    await env
      .DB!.prepare("UPDATE plan_releases SET email_status='uncertain' WHERE id=? AND email_status='sending'")
      .bind(r.id)
      .run();
    r = { ...r, emailStatus: 'uncertain' };
  }
  const recipients = parseRecipients(r.recipient);
  if (!recipients.length) throw Error('A kiadáshoz nincs e-mail-cím megadva.');
  if (!mailReady()) {
    await env
      .DB!.prepare(
        "UPDATE plan_releases SET email_status='not_configured',email_error=? WHERE id=? AND email_status!='accepted'",
      )
      .bind('A levélküldés nincs beállítva.', r.id)
      .run();
    return (await getRelease(r.id))!;
  }
  if (r.emailStatus === 'uncertain' && r.emailAt && Date.now() - Date.parse(r.emailAt) > 23 * 3600000)
    throw Error(
      'A korábbi küldés eredménye bizonytalan. Előbb a levelező szolgáltatónál kell ellenőrizni; az automatikus újraküldés blokkolva.',
    );
  const claimed = await env
    .DB!.prepare(
      "UPDATE plan_releases SET email_status='sending',email_error=NULL,email_at=COALESCE(email_at,?) WHERE id=? AND email_status NOT IN ('accepted','sending')",
    )
    .bind(new Date().toISOString(), r.id)
    .run();
  if (!claimed.meta.changes) return (await getRelease(r.id))!;
  let acceptedId: string | null = null;
  let status = 'uncertain',
    error = 'A küldés eredménye nem igazolható. Ellenőrizd a szolgáltatónál.';
  try {
    const s = await releaseSnapshot(r),
      file = await env.BUCKET!.get(r.objectKey + '.pdf');
    if (!file) throw Error('Hiányzó PDF-melléklet.');
    const c = mailConfiguration(),
      m = message(s);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + c.key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'rotatech-release/' + r.id,
      },
      body: JSON.stringify({
        from: c.from,
        to: recipients,
        subject: m.subject,
        text: m.text,
        attachments: [{ filename: releaseFilename(s), content: base64(new Uint8Array(await file.arrayBuffer())) }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json()) as { id?: string; message?: string };
    if (response.ok && result.id) {
      acceptedId = result.id;
      status = 'accepted';
      error = '';
    } else {
      status = response.status >= 500 || response.status === 409 ? 'uncertain' : 'failed';
      error = 'A szolgáltató nem igazolta a küldést (HTTP ' + response.status + ').';
    }
  } catch (e) {
    console.error('Release email failed', r.id, (e as Error).name);
  }
  await env
    .DB!.prepare('UPDATE plan_releases SET email_status=?,email_id=?,email_error=? WHERE id=?')
    .bind(status, acceptedId, error || null, r.id)
    .run();
  return (await getRelease(r.id))!;
}
export function emailDraft(r: ReleaseMeta, s: ReleaseSnapshot, pdf: Uint8Array) {
  const m = message(s);
  return emlDraft(parseRecipients(r.recipient), m.subject, m.text, releaseFilename(s), pdf, 'rotatech-' + r.id);
}
/** Outlookban megnyitható, el nem küldött levél (X-Unsent) PDF-melléklettel: a felhasználó küldi el a saját fiókjából. */
export function emlDraft(
  to: string[],
  subject: string,
  text: string,
  filename: string,
  pdf: Uint8Array,
  boundary = 'rotatech-' + crypto.randomUUID(),
) {
  const enc = (t: string) => '=?UTF-8?B?' + base64(new TextEncoder().encode(t)) + '?=';
  const chunks = (t: string) => t.match(/.{1,76}/g)?.join('\r\n') ?? '';
  return [
    'X-Unsent: 1',
    'To: ' + to.join(', '),
    'Subject: ' + enc(subject),
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    '',
    '--' + boundary,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    chunks(base64(new TextEncoder().encode(text))),
    '--' + boundary,
    'Content-Type: application/pdf; name="' + filename + '"',
    'Content-Disposition: attachment; filename="' + filename + '"',
    'Content-Transfer-Encoding: base64',
    '',
    chunks(base64(pdf)),
    '--' + boundary + '--',
    '',
  ].join('\r\n');
}
