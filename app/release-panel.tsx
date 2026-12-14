'use client';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Printer, Send } from 'lucide-react';
import { releaseKey, releaseLabel, type ReleaseKind, type ReleaseMeta } from '../lib/releases';
import type { Plan, Shift } from '../lib/model';
import { parseRecipients, type SavedRecipient } from '../lib/mail-recipients';
const statuses: Record<string, string> = {
  not_requested: 'E-mail nincs kérve',
  not_configured: 'Levélküldés nincs beállítva',
  sending: 'Küldés folyamatban',
  accepted: 'Átadva a levelezőnek',
  failed: 'Küldés sikertelen',
  uncertain: 'Küldés eredménye bizonytalan',
};
type Latest = { version: number; createdAt: string; actor: string; items: (Plan | Shift)[] };
/**
 * Kiadás egy helyen, a tervező tetején: állapot (piszkozat / kiadva / kiadás óta módosult), PDF, kiadás a TV-re.
 * Lenyitva: PDF-beállítások, e-mail a kiadáskor és a korábbi kiadott változatok.
 */
export default function ReleasePanel({
  kind,
  week,
  revision,
  disabled,
  onIssued,
  weekend,
  current,
  issueRef,
}: {
  /** a kiadás indítása máshonnan (pl. a terv feletti Kiadás gomb) */
  issueRef?: MutableRefObject<(() => void) | null>;
  weekend?: { saturday: boolean; sunday: boolean };
  kind: ReleaseKind;
  week: string;
  revision: number;
  disabled: boolean;
  onIssued: () => Promise<void>;
  /** a hét piszkozat tételei: ebből látszik, hogy a kiadás óta módosult-e */
  current: (Plan | Shift)[];
}) {
  const [releases, setReleases] = useState<ReleaseMeta[]>([]),
    [latest, setLatest] = useState<(Omit<Latest, 'items'> & { key: string }) | null>(null),
    [recipient, setRecipient] = useState(''),
    [recipientName, setRecipientName] = useState(''),
    [ready, setReady] = useState(false),
    [send, setSend] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [size, setSize] = useState(kind === 'shifts' ? 'A4' : 'A3'),
    [layout, setLayout] = useState('one-page'),
    [separate, setSeparate] = useState(true),
    [loaded, setLoaded] = useState(false),
    [open, setOpen] = useState(false);
  const [contacts, setContacts] = useState<SavedRecipient[]>([]),
    [chosen, setChosen] = useState<string[]>([]);
  const pending = useRef<Record<string, unknown> | null>(null);
  const refresh = useCallback(async () => {
    const r = await fetch(`/api/releases?week=${week}&latest=${kind}`, { cache: 'no-store' });
    const j = (await r.json()) as {
      releases: ReleaseMeta[];
      mailReady: boolean;
      latest?: Latest | null;
      error?: string;
    };
    if (!r.ok) throw Error(j.error);
    setReleases(j.releases.filter(r => r.kind === kind));
    setLatest(
      j.latest
        ? {
            version: j.latest.version,
            createdAt: j.latest.createdAt,
            actor: j.latest.actor,
            key: releaseKey(j.latest.items),
          }
        : null,
    );
    setReady(j.mailReady);
    setLoaded(true);
  }, [kind, week]);
  useEffect(() => {
    setLoaded(false);
    setReleases([]);
    setLatest(null);
    setError('');
    setMessage('');
    pending.current = null;
    refresh().catch(e => setError(e.message));
  }, [refresh]);
  useEffect(() => {
    fetch('/api/releases/settings', { cache: 'no-store' })
      .then(async r => {
        const j = (await r.json()) as {
          settings: { recipient: string; recipientName: string };
          recipients?: SavedRecipient[];
          error?: string;
        };
        if (!r.ok) throw Error(j.error);
        const saved = j.recipients ?? [];
        setContacts(saved);
        const defaults = parseRecipients(j.settings.recipient);
        // alapból minden mentett címzett ki van jelölve (ha nincs külön alapértelmezett címzett)
        const preset = saved.filter(c => defaults.some(address => address.toLowerCase() === c.recipient.toLowerCase()));
        const pick = (preset.length ? preset : saved).map(c => c.id);
        setChosen(pick);
        if (pick.length) setSend(true);
        setRecipient(
          defaults.filter(address => !saved.some(c => c.recipient.toLowerCase() === address.toLowerCase())).join(', '),
        );
        setRecipientName(saved.length ? '' : j.settings.recipientName);
      })
      .catch(e => setError(e.message));
  }, []);
  const label = releaseLabel(kind);
  const state = !loaded ? 'loading' : !latest ? 'draft' : latest.key === releaseKey(current) ? 'released' : 'changed';
  const opts = `size=${size}&layout=${layout}${kind === 'plan' ? '&saturday=' + (weekend?.saturday ? '1' : '0') + '&sunday=' + (weekend?.sunday ? '1' : '0') : ''}&separate=${separate ? '1' : '0'}`;
  const preview = `/api/releases/preview?kind=${kind}&week=${week}&revision=${revision}&${opts}`;
  const file = (r: ReleaseMeta, download = false) =>
    `/api/releases/file?id=${r.id}&${opts}${download ? '&download=1' : ''}`;
  async function issue() {
    if (busy || disabled || !current.length) return;
    if (
      !pending.current &&
      !confirm(
        `${label} kiadása (v${(latest?.version ?? 0) + 1}).\n\nA kiadott változat rögzítve lesz, PDF készül róla, és ez jelenik meg az üzemi TV-n. A későbbi módosítások csak újrakiadás után kerülnek ki.${send ? (ready ? '\n\nA PDF e-mailben is elmegy a kijelölt címzetteknek.' : '\n\nUtána letöltődik az Outlook e-mail-piszkozat a kijelölt címzettekkel és a PDF-fel.') : ''}\n\nKiadod?`,
      )
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      pending.current ??= {
        requestId: crypto.randomUUID(),
        kind,
        week,
        revision,
        recipient: parseRecipients(
          [recipient, ...contacts.filter(c => chosen.includes(c.id)).map(c => c.recipient)].join(', '),
        ).join(', '),
        recipientName: [recipientName, ...contacts.filter(c => chosen.includes(c.id)).map(c => c.recipientName)]
          .filter(Boolean)
          .join(', ')
          .slice(0, 150),
        // beállított levélküldő nélkül: Outlook-piszkozat (lent letöltődik és megnyílik)
        sendEmail: send && ready,
      };
      const r = await fetch('/api/releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending.current),
      });
      const j = (await r.json()) as { release?: ReleaseMeta; error?: string };
      if (!r.ok) {
        if (r.status < 500) pending.current = null;
        throw Error(j.error);
      }
      pending.current = null;
      if (send && !ready && j.release) location.href = `/api/releases/file?id=${j.release.id}&${opts}&format=eml`;
      setMessage(
        `${label} kiadva · v${j.release?.version}.` +
          (send
            ? ready
              ? ` ${statuses[j.release?.emailStatus ?? 'not_requested']}.`
              : ' Az e-mail-piszkozat letöltődött: nyisd meg (Outlook), és kattints a Küldésre.'
            : '') +
          ' A TV egy percen belül átveszi.',
      );
      await refresh();
      await onIssued();
    } catch (e) {
      setError((e as Error).message);
      refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (issueRef) issueRef.current = () => void issue();
  });
  async function resend(r: ReleaseMeta) {
    if (!confirm(`A v${r.version} kiadás PDF-jét elküldöd erre a címre: ${r.recipient}?`)) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/releases/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.id }),
      });
      const j = (await response.json()) as { release: ReleaseMeta; error?: string };
      if (!response.ok) throw Error(j.error);
      setMessage(statuses[j.release.emailStatus]);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={'release-bar ' + state} aria-label={label + ' kiadása'}>
      <div className="release-bar-main">
        <span className="release-state" role="status">
          {state === 'released' ? (
            <CheckCircle2 size={19} />
          ) : state === 'changed' ? (
            <AlertTriangle size={19} />
          ) : (
            <Send size={19} />
          )}
          <span>
            <strong>
              {state === 'loading'
                ? 'Kiadási állapot betöltése…'
                : state === 'draft'
                  ? 'Piszkozat · még nincs kiadva'
                  : state === 'released'
                    ? `Kiadva · v${latest!.version} · ez látszik a TV-n`
                    : `Kiadás óta módosult · a TV a v${latest!.version} változatot mutatja`}
            </strong>
            {latest && (
              <small>
                {new Date(latest.createdAt).toLocaleString('hu-HU')} · {latest.actor}
              </small>
            )}
          </span>
        </span>
        <div className="release-bar-actions">
          <a className="button" href={preview} target="_blank" rel="noreferrer" title="A mostani piszkozat PDF-ben">
            <Printer size={15} />
            PDF
          </a>
          <button
            type="button"
            className="button primary"
            disabled={disabled || busy || !loaded || !current.length}
            title={current.length ? '' : 'Az üres hét nem adható ki.'}
            onClick={() => void issue()}
          >
            <Send size={15} />
            {busy
              ? 'Kiadás…'
              : pending.current
                ? 'Kiadás újrapróbálása'
                : (latest ? 'Újrakiadás' : 'Kiadás') + (send ? ' és e-mail' : ' a TV-re')}
          </button>
          <button
            type="button"
            className="button ghost"
            aria-expanded={open}
            onClick={() => setOpen(o => !o)}
            title="PDF-beállítások, e-mail a kiadáskor és a korábbi változatok"
          >
            Kiadások és e-mail
            <ChevronDown size={15} className={open ? 'flip' : undefined} />
          </button>
        </div>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      {open && (
        <div className="release-body">
          <div className="release-print-controls">
            <label className="field">
              <span>Papírméret</span>
              <select
                value={kind === 'shifts' ? 'A4' : size}
                disabled={kind === 'shifts'}
                onChange={e => setSize(e.target.value)}
              >
                {kind === 'plan' && <option>A3</option>}
                <option>A4</option>
              </select>
            </label>
            <label className="field">
              <span>PDF elrendezés</span>
              <select value={layout} onChange={e => setLayout(e.target.value)}>
                <option value="one-page">
                  {kind === 'shifts' ? 'Teljes heti beosztás 1 A4 lapon' : 'Heti terv 1 lapon'}
                </option>
                {kind === 'plan' && <option value="detailed">Részletes terv és előkészítési lista</option>}
              </select>
            </label>
            {layout === 'detailed' && (
              <label className="check-field">
                <input type="checkbox" checked={separate} onChange={e => setSeparate(e.target.checked)} />
                Gépenként külön lap
              </label>
            )}
          </div>
          <h3>E-mail a kiadáskor</h3>
          {contacts.length > 0 && (
            <fieldset className="saved-recipient-picker">
              <legend>Mentett címzettek · több is kijelölhető</legend>
              {contacts.map(c => (
                <label className="check-field" key={c.id}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={chosen.includes(c.id)}
                    onChange={e => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter(id => id !== c.id))}
                  />
                  {c.recipientName || c.recipient}
                  <small>{c.recipientName ? c.recipient : ''}</small>
                </label>
              ))}
            </fieldset>
          )}
          <div className="form-grid">
            <label className="field">
              <span>További címzett neve (nem kötelező)</span>
              <input
                value={recipientName}
                maxLength={150}
                disabled={busy}
                onChange={e => setRecipientName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>További e-mail-címek (vesszővel vagy pontosvesszővel)</span>
              <input
                type="text"
                inputMode="email"
                maxLength={13000}
                value={recipient}
                disabled={busy}
                onChange={e => setRecipient(e.target.value)}
                placeholder="nev@ceg.hu; masik@ceg.hu"
              />
            </label>
          </div>
          <label className="check-field">
            <input type="checkbox" checked={send} disabled={busy} onChange={e => setSend(e.target.checked)} />A
            következő kiadáskor {ready ? 'e-mail' : 'Outlook e-mail-piszkozat'} a kijelölt címzetteknek,{' '}
            {kind === 'shifts' ? 'az A4-es beosztás PDF-fel' : 'az egyoldalas heti PDF-fel'}
            {ready ? '' : ' (a piszkozat letöltődik; megnyitás után Küldés)'}
          </label>
          <h3>Kiadott változatok</h3>
          {!loaded ? (
            <p>A kiadások betöltése…</p>
          ) : !releases.length ? (
            <p className="footnote">Erre a hétre még nincs kiadott változat.</p>
          ) : (
            <div className="release-list">
              {releases.map(r => (
                <div key={r.id}>
                  <div>
                    <strong>
                      v{r.version} · {new Date(r.createdAt).toLocaleString('hu-HU')}
                    </strong>
                    <small>
                      {r.actor} · {statuses[r.emailStatus]}
                      {r.recipient ? ' · ' + r.recipient : ''}
                    </small>
                    {r.emailError && <small className="release-error">{r.emailError}</small>}
                  </div>
                  <div className="release-actions">
                    <a className="button" href={file(r)} target="_blank" rel="noreferrer">
                      PDF
                    </a>
                    <a className="button" href={file(r, true)}>
                      Letöltés
                    </a>
                    <a className="button" href={`/api/releases/file?id=${r.id}&${opts}&format=eml`}>
                      E-mail-piszkozat
                    </a>
                    {ready &&
                      r.recipient &&
                      r.emailStatus !== 'accepted' &&
                      (r.emailStatus !== 'sending' || (!!r.emailAt && Date.now() - Date.parse(r.emailAt) > 60000)) && (
                        <button className="button" disabled={busy} onClick={() => resend(r)}>
                          E-mail {['failed', 'uncertain'].includes(r.emailStatus) ? 'újrapróbálása' : 'küldése'}
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
export function ReleaseSettings() {
  const [recipients, setRecipients] = useState<SavedRecipient[]>([]),
    [recipient, setRecipient] = useState(''),
    [name, setName] = useState(''),
    [editing, setEditing] = useState<string | null>(null),
    [sender, setSender] = useState(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  async function refresh() {
    const r = await fetch('/api/releases/settings', { cache: 'no-store' }),
      j = (await r.json()) as { error?: string; recipients?: SavedRecipient[]; mailReady: boolean; sender: string };
    if (!r.ok) throw Error(j.error || 'A címzettek nem tölthetők be.');
    setRecipients(j.recipients ?? []);
    setReady(j.mailReady);
    setSender(j.sender);
  }
  useEffect(() => {
    refresh().catch(e => setError(e.message));
  }, []);
  async function update(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const r = await fetch('/api/releases/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        j = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(j.error || 'A címzett nem menthető.');
      await refresh();
      setMessage(body.action === 'remove' ? 'Címzett törölve.' : 'Címzett mentve.');
      setRecipient('');
      setName('');
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Tervkiadás és e-mailes értesítés</h2>
          <p>Mentett címzettek · kiadáskor többen is kijelölhetők.</p>
          <p>{ready ? 'Levélküldés beállítva · ' + sender : 'Az automatikus levélküldés még nincs beállítva.'}</p>
        </div>
      </div>
      <form
        onSubmit={e => {
          e.preventDefault();
          update({
            action: 'save',
            ...(editing ? { id: editing } : {}),
            recipient: recipient.trim(),
            recipientName: name.trim(),
          });
        }}
      >
        <div className="form-grid">
          <label className="field">
            <span>Címzett neve / megnevezése</span>
            <input
              maxLength={150}
              value={name}
              disabled={busy}
              onChange={e => setName(e.target.value)}
              placeholder="Például: Termelésvezető"
            />
          </label>
          <label className="field">
            <span>E-mail-címe</span>
            <input
              required
              type="email"
              maxLength={254}
              value={recipient}
              disabled={busy}
              onChange={e => setRecipient(e.target.value)}
            />
          </label>
        </div>
        <div className="photo-actions">
          <button disabled={busy || !recipient.trim()} className="button primary">
            {editing ? 'Címzett módosítása' : 'Új címzett mentése'}
          </button>
          {editing && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setRecipient('');
                setName('');
              }}
            >
              Mégse
            </button>
          )}
        </div>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="photo-success">
          {message}
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Megnevezés</th>
              <th>E-mail-cím</th>
              <th>Műveletek</th>
            </tr>
          </thead>
          <tbody>
            {recipients.map(c => (
              <tr key={c.id}>
                <td>{c.recipientName || '—'}</td>
                <td>{c.recipient}</td>
                <td>
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      setEditing(c.id);
                      setRecipient(c.recipient);
                      setName(c.recipientName);
                      setMessage('');
                      setError('');
                    }}
                  >
                    Szerkesztés
                  </button>
                  <button
                    type="button"
                    className="text-button danger"
                    disabled={busy}
                    onClick={() => update({ action: 'remove', id: c.id })}
                  >
                    Törlés
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!recipients.length && <p>Nincs mentett címzett. A fenti mezőkben vehetsz fel új címzettet.</p>}
      <p className="footnote">
        A címzettlista mentése nem küld levelet. A korábban kiadott változatok címzettjei megmaradnak; új kiadásnál
        kiválaszthatod az aktuális címzetteket.
      </p>
      {!ready && (
        <p className="footnote">
          A küldéshez hitelesített feladó és levélküldő-kapcsolat szükséges. Addig PDF-mellékletes e-mail-piszkozat
          tölthető le.
        </p>
      )}
    </section>
  );
}
