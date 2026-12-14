import { env } from 'cloudflare:workers';
import type { ReleaseMeta, ReleaseSnapshot } from './releases';
export const releaseColumns =
  'id,kind,week,version,created_at AS createdAt,actor,source_revision AS sourceRevision,object_key AS objectKey,recipient,recipient_name AS recipientName,email_status AS emailStatus,email_id AS emailId,email_error AS emailError,email_at AS emailAt';
export async function getRelease(id: string) {
  return env.DB!.prepare(`SELECT ${releaseColumns} FROM plan_releases WHERE id=?`).bind(id).first<ReleaseMeta>();
}
export async function releaseSnapshot(r: ReleaseMeta) {
  const object = await env.BUCKET!.get(r.objectKey + '.json');
  if (!object) throw Error('A kiadott terv nem érhető el.');
  return object.json<ReleaseSnapshot>();
}
export async function issuedWeeks<T extends { weeks: Record<string, { status: string; at: string }> }>(
  state: T,
): Promise<T> {
  const rows = await env
    .DB!.prepare(
      'SELECT p.kind,p.week,p.created_at AS at FROM plan_releases p WHERE p.version=(SELECT MAX(version) FROM plan_releases WHERE kind=p.kind AND week=p.week)',
    )
    .all<{ kind: string; week: string; at: string }>();
  const weeks = { ...state.weeks };
  for (const r of rows.results)
    weeks[(r.kind === 'shifts' ? 'shifts:' : '') + r.week] = { status: 'Kiadott', at: r.at };
  return { ...state, weeks };
}
export const mailConfiguration = () => {
  const runtime = env as unknown as Record<string, string | undefined>;
  return {
    key: runtime.MAIL_RESEND_API_KEY ?? process.env.MAIL_RESEND_API_KEY,
    from: runtime.MAIL_FROM ?? process.env.MAIL_FROM,
  };
};
export const mailReady = () => {
  const c = mailConfiguration();
  return !!(c.key && c.from && !/[\r\n]/.test(c.from));
};
export function base64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
