'use client';
import { useState, useEffect, useRef } from 'react';
import { Camera, Upload, Trash2, Check, Plus, X } from 'lucide-react';
import { cleanEmployeeName, employeeKey, type EmployeePhotos, type EmployeePhoto } from '../lib/employees';
import {
  defaultJobRoles,
  managerRoleFor,
  emptyEmployeeProfile,
  employeeShiftGroup,
  profileForGroup,
  profileForRole,
  profileForShiftCount,
  type EmployeeProfile,
  type ShiftGroup,
} from '../lib/employee-profiles';
import EmployeeAvatar from './employee-avatar';
import { SICK_LEAVE, prorate, statutoryLeave } from '../lib/leave-rules';
import PhotoCropper from './photo-cropper';
const noEmployeeProfiles: Record<string, EmployeeProfile> = {};
export default function EmployeePhotosManager({
  employees,
  photos,
  onChange,
  loadError,
  saving = false,
  onAdd,
  onRemove,
  profiles = noEmployeeProfiles,
  onProfileChange,
  roles = defaultJobRoles,
}: {
  employees: string[];
  photos: EmployeePhotos;
  onChange: (photos: EmployeePhotos) => void;
  loadError: string;
  saving?: boolean;
  onAdd: (name: string, profile?: EmployeeProfile) => Promise<boolean>;
  onRemove: (name: string) => Promise<boolean>;
  profiles?: Record<string, EmployeeProfile>;
  roles?: string[];
  onProfileChange?: (name: string, profile: EmployeeProfile) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [cropping, setCropping] = useState<{ name: string; source: Blob } | null>(null);
  const [newProfile, setNewProfile] = useState<EmployeeProfile>({ ...emptyEmployeeProfile });
  const [adding, setAdding] = useState(false),
    [newName, setNewName] = useState(''),
    [removing, setRemoving] = useState<string | null>(null),
    [profileDraft, setProfileDraft] = useState<EmployeeProfile>(
      profiles[employeeKey(employees[0] ?? '')] ?? emptyEmployeeProfile,
    );
  const [profileName, setProfileName] = useState(employees[0] ?? '');
  const dialog = useRef<HTMLElement>(null),
    profileSaveLock = useRef(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const locked = busy || saving || profileSaving;
  useEffect(() => {
    if (!adding && !removing) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('input,button')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !locked) {
        setAdding(false);
        setRemoving(null);
      }
      if (e.key === 'Tab') {
        const controls = dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [adding, removing, locked]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const name = cleanEmployeeName(newName);
      if (await onAdd(name, newProfile)) {
        setSelected(name);
        setNewName('');
        setAdding(false);
        setMessage(name + ' felvéve. Most képet is csatolhatsz hozzá.');
      } else setError('A kolléga mentése nem sikerült. A megadott adatok megmaradtak.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function deleteEmployee() {
    if (!removing) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (await onRemove(removing)) {
        setSelected('');
        setMessage(removing + ' eltávolítva az aktív listából. A korábbi adatok megmaradtak.');
        setRemoving(null);
      } else setError('A mentés nem sikerült. Próbáld újra.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const name = (employees.includes(selected) ? selected : employees[0]) || '',
    key = employeeKey(name),
    photo = photos[key];
  const storedRole = profiles[key]?.role ?? emptyEmployeeProfile.role,
    storedShift = profiles[key]?.shiftCount ?? emptyEmployeeProfile.shiftCount,
    storedManagerRole = managerRoleFor({ employeeProfiles: profiles }, profiles[key] ?? emptyEmployeeProfile),
    storedGroup = profiles[key]?.shiftGroup,
    storedBirthday = profiles[key]?.birthday ?? '',
    storedJoined = profiles[key]?.joined ?? '',
    storedChildren = profiles[key]?.children,
    storedDisabled = profiles[key]?.disabledChildren,
    storedExtra = JSON.stringify(profiles[key]?.extraLeave ?? null),
    storedTvHidden = profiles[key]?.tvHidden;
  const year = new Date().getFullYear().toString();
  // a Szabadság és betegállomány fülön kézzel átírt keretek (üresen a törvényi számít)
  const [manual, setManual] = useState<{ leave: Record<string, number>; sick: Record<string, number> } | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/lead?view=absences&month=' + year + '-01', { cache: 'no-store' })
      .then(r =>
        r.ok ? (r.json() as Promise<{ manual?: Record<string, number>; manualSick?: Record<string, number> }>) : null,
      )
      .then((j: { manual?: Record<string, number>; manualSick?: Record<string, number> } | null) => {
        if (live && j) setManual({ leave: j.manual ?? {}, sick: j.manualSick ?? {} });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [year]);
  // Only reload when the selected employee or their saved values change. A new
  // profiles object (including an absent map) must never erase the current draft.
  useEffect(() => {
    setProfileDraft({
      role: storedRole,
      shiftCount: storedShift,
      ...(storedManagerRole || profiles[key]?.managerRole !== undefined ? { managerRole: storedManagerRole } : {}),
      ...(storedGroup !== undefined ? { shiftGroup: storedGroup } : {}),
      ...(storedBirthday ? { birthday: storedBirthday } : {}),
      ...(storedJoined ? { joined: storedJoined } : {}),
      ...(storedChildren !== undefined ? { children: storedChildren } : {}),
      ...(storedDisabled !== undefined ? { disabledChildren: storedDisabled } : {}),
      ...(storedExtra !== 'null' ? { extraLeave: JSON.parse(storedExtra) } : {}),
      ...(storedTvHidden !== undefined ? { tvHidden: storedTvHidden } : {}),
    });
    setProfileName(name);
  }, [
    name,
    key,
    storedRole,
    storedShift,
    storedManagerRole,
    storedGroup,
    storedBirthday,
    storedJoined,
    storedChildren,
    storedDisabled,
    storedExtra,
    storedTvHidden,
  ]);
  const calc = statutoryLeave({ ...profileDraft, hr: profiles[key]?.hr }, year),
    manualLeave = manual?.leave[name],
    sickDays = manual?.sick[name] ?? prorate(SICK_LEAVE, profileDraft.joined, year);
  const extra = profileDraft.extraLeave?.[year] ?? { days: 0, note: '' };
  const num = (v: string) => (v === '' ? undefined : Math.max(0, Math.round(Number(v))));
  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !onProfileChange || locked || profileName !== name || !profileDraft.role || profileSaveLock.current)
      return;
    profileSaveLock.current = true;
    setProfileSaving(true);
    setError('');
    setMessage('');
    try {
      if (await onProfileChange(name, { ...profileDraft })) setMessage(name + ' adatai mentve.');
      else setError('A törzsadat mentése nem sikerült. A választott beállítások megmaradtak; próbáld újra.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      profileSaveLock.current = false;
      setProfileSaving(false);
    }
  }

  function upload(file: File) {
    setError('');
    setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
      return setError('JPEG, PNG vagy WebP képet válassz.');
    if (file.size > 10_000_000) return setError('Legfeljebb 10 MB-os eredeti képet válassz.');
    if (name) setCropping({ name, source: file });
  }
  /** A meglévő profilkép újra kivágása (csak a már tárolt 512×512-es képből; ha a fej nem látszik, az eredetit kell újra feltölteni). */
  async function recrop() {
    if (!photo) return;
    setError('');
    try {
      const r = await fetch(
        '/api/employees/photo?employee=' + encodeURIComponent(photo.key) + '&v=' + encodeURIComponent(photo.updatedAt),
      );
      if (!r.ok) throw Error('A kép nem tölthető be.');
      setCropping({ name, source: await r.blob() });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function saveCrop(target: string, blob: Blob) {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('name', target);
      form.append('photo', blob, 'dolgozo.jpg');
      const res = await fetch('/api/employees/photo', { method: 'POST', body: form });
      const result = (await res.json()) as { photo?: EmployeePhoto; error?: string };
      if (!res.ok || !result.photo) throw Error(result.error || 'A feltöltés nem sikerült.');
      onChange({ ...photos, [result.photo.key]: result.photo });
      setMessage(target + ' képe mentve.');
      setCropping(null);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!photo || !confirm('Eltávolítod a képet ebből a névhez rendelésből?')) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/employees/photo?employee=' + encodeURIComponent(key), { method: 'DELETE' });
      const result = (await res.json()) as { error?: string };
      if (!res.ok) throw Error(result.error || 'Nem sikerült eltávolítani.');
      const next = { ...photos };
      delete next[key];
      onChange(next);
      setMessage('A névhez rendelt kép eltávolítva.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel employee-photo-manager">
      <div className="panel-head">
        <div>
          <h2>Dolgozói képek és munkakörök</h2>
          <p>A kolléga csempéjét kiválasztva megadhatod a munkakörét, műszakrendjét és fényképét.</p>
        </div>
        <button
          type="button"
          className="button primary"
          disabled={locked}
          onClick={() => {
            setAdding(true);
            setNewName('');
            setNewProfile({ ...emptyEmployeeProfile });
            setError('');
          }}
        >
          <Plus size={17} />
          Új kolléga
        </button>
      </div>
      {loadError && (
        <div className="error" role="alert">
          {loadError}
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="photo-success" role="status">
          <Check size={16} />
          {message}
        </div>
      )}
      <div className="photo-editor">
        <EmployeeAvatar name={name} photos={photos} size="large" />
        <div className="photo-fields">
          <label className="field">
            <span>Dolgozó</span>
            <select
              aria-label="Fényképhez választott dolgozó"
              disabled={locked}
              value={name}
              onChange={e => {
                setSelected(e.target.value);
                setError('');
                setMessage('');
              }}
            >
              {employees.map(n => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {onProfileChange && (
            <form className="employee-profile-form" onSubmit={saveProfile}>
              <label className="field">
                <span>Munkakör</span>
                <select
                  aria-label="Kolléga munkaköre"
                  required
                  disabled={locked || !name}
                  value={profileDraft.role}
                  onChange={e => setProfileDraft(profileForRole(profileDraft, e.target.value))}
                >
                  <option value="">Válassz munkakört…</option>
                  {roles.map(role => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Műszakrend</span>
                <select
                  aria-label="Kolléga műszakrendje"
                  disabled={locked || !name}
                  value={profileDraft.shiftCount}
                  onChange={e => setProfileDraft(profileForShiftCount(profileDraft, Number(e.target.value) as 1 | 2))}
                >
                  <option value={1}>1 műszak · mindig délelőtt</option>
                  <option value={2}>2 műszak · hetente váltásban</option>
                </select>
              </label>
              <label className="field">
                <span>Műszakcsoport</span>
                <select
                  aria-label="Kolléga műszakcsoportja"
                  disabled={locked || !name}
                  value={employeeShiftGroup(profileDraft)}
                  onChange={e => setProfileDraft(profileForGroup(profileDraft, e.target.value as ShiftGroup | ''))}
                >
                  <option value="">Nincs beállítva</option>
                  <option value="A">A műszak</option>
                  <option value="B">B műszak</option>
                  <option value="C">C műszak · fix délelőtt (gépkezelők), munkakör marad</option>
                  <option value="D">D műszak · fix délelőtt, munkakör marad</option>
                </select>
              </label>
              <label className="field">
                <span>Születési dátum (az Üzemi TV köszönti, kiírja hány éves lesz)</span>
                <input
                  type="date"
                  aria-label="Kolléga születésnapja"
                  disabled={locked || !name}
                  value={
                    !profileDraft.birthday
                      ? ''
                      : profileDraft.birthday.length === 10
                        ? profileDraft.birthday
                        : '2000-' + profileDraft.birthday
                  }
                  onChange={e => setProfileDraft({ ...profileDraft, birthday: e.target.value })}
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  aria-label="Személyes adatok elrejtése az Üzemi TV-n"
                  disabled={locked || !name}
                  checked={!!profileDraft.tvHidden}
                  onChange={e => setProfileDraft({ ...profileDraft, tvHidden: e.target.checked })}
                />
                <span>Ne jelenjen meg a TV-n (születésnap, évforduló, szabadság, műszakbeosztás)</span>
              </label>
              <label className="field">
                <span>Belépés napja (üresen: az első beosztott nap)</span>
                <input
                  type="date"
                  aria-label="Kolléga belépésének napja"
                  disabled={locked || !name}
                  value={profileDraft.joined ?? ''}
                  onChange={e => setProfileDraft({ ...profileDraft, joined: e.target.value })}
                />
              </label>
              <label className="field">
                <span>16 év alatti gyermekek száma (pótszabadság)</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  aria-label="Gyermekek száma"
                  disabled={locked || !name}
                  value={profileDraft.children ?? ''}
                  placeholder={
                    calc.child && profileDraft.children === undefined ? 'HR-tábla: ' + calc.child + ' nap' : ''
                  }
                  onChange={e => setProfileDraft({ ...profileDraft, children: num(e.target.value) })}
                />
              </label>
              <label className="field">
                <span>Ebből fogyatékos gyermek (+2 nap / fő)</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  aria-label="Fogyatékos gyermekek száma"
                  disabled={locked || !name}
                  value={profileDraft.disabledChildren ?? ''}
                  onChange={e => setProfileDraft({ ...profileDraft, disabledChildren: num(e.target.value) })}
                />
              </label>
              <label className="field">
                <span>Plusz szabadság {year}-ben (nap)</span>
                <input
                  type="number"
                  min={0}
                  max={366}
                  step={0.5}
                  aria-label="Plusz szabadság napjai"
                  disabled={locked || !name}
                  value={extra.days || ''}
                  onChange={e =>
                    setProfileDraft({
                      ...profileDraft,
                      extraLeave: {
                        ...profileDraft.extraLeave,
                        [year]: { ...extra, days: Math.max(0, Number(e.target.value) || 0) },
                      },
                    })
                  }
                />
              </label>
              <label className="field">
                <span>Plusz szabadság oka (temetés, beteg gyermek, szülési stb.)</span>
                <input
                  aria-label="Plusz szabadság oka"
                  maxLength={300}
                  disabled={locked || !name}
                  value={extra.note}
                  onChange={e =>
                    setProfileDraft({
                      ...profileDraft,
                      extraLeave: { ...profileDraft.extraLeave, [year]: { ...extra, note: e.target.value } },
                    })
                  }
                />
              </label>
              <p className="employee-leave">
                <strong>
                  {year}. évi szabadság: {(manualLeave ?? calc.days) + extra.days} nap · betegszabadság: {sickDays} nap
                </strong>
                <span className="muted">
                  {manualLeave !== undefined
                    ? `kézzel megadott alap ${manualLeave} nap`
                    : `törvényi ${calc.days} nap (alap ${calc.base}` +
                      (calc.age === null ? ', születési év nélkül' : `, ${calc.age} éves: +${calc.ageExtra}`) +
                      (calc.young ? `, fiatal: +${calc.young}` : '') +
                      (calc.child ? `, gyermek: +${calc.child}` : '') +
                      (calc.prorated ? ', belépés miatt időarányos' : '') +
                      ')'}
                  {extra.days ? ` + plusz ${extra.days} nap` : ''}. Január 1-jén újraindul; a Műszak és személyzet →
                  Szabadság és betegállomány fülön átírható.
                </span>
              </p>
              <label className="field">
                <span>Közvetlen felettes munkaköre</span>
                <select
                  aria-label="Kolléga közvetlen felettese"
                  disabled={locked || !name || profileDraft.role === 'Tulajdonos'}
                  value={profileDraft.managerRole ?? ''}
                  onChange={e => setProfileDraft({ ...profileDraft, managerRole: e.target.value })}
                >
                  <option value="">Nincs felettes / még nincs besorolva</option>
                  {roles
                    .filter(role => role !== profileDraft.role)
                    .map(role => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className="button primary"
                aria-busy={profileSaving}
                disabled={locked || !name || !profileDraft.role || profileName !== name}
              >
                {profileSaving ? 'Mentés…' : 'Adatlap mentése'}
              </button>
              <p className="footnote">
                Az automatikus beosztás ezeket a beállításokat használja. A munkakör nélküli kollégákat kézzel tudod
                beosztani.
              </p>
            </form>
          )}
          {profiles[key]?.hr && Object.keys(profiles[key].hr!).length > 0 && (
            <details className="employee-hr" open>
              <summary>HR-adatok (a személyzeti adattáblából)</summary>
              <dl>
                {Object.entries(profiles[key].hr!).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <div className="photo-actions">
            <label className={'button primary file-button ' + (busy ? 'disabled' : '')}>
              <Upload size={16} />
              {busy ? 'Kép mentése…' : photo ? 'Kép cseréje' : 'Kép feltöltése'}
              <input
                type="file"
                aria-label="Dolgozó fényképének feltöltése"
                disabled={locked || !name}
                accept="image/jpeg,image/png,image/webp"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) upload(f);
                  e.target.value = '';
                }}
              />
            </label>
            {photo && (
              <button type="button" className="button" disabled={locked || busy} onClick={() => void recrop()}>
                <Camera size={15} />
                Kivágás igazítása
              </button>
            )}
            {photo && (
              <button className="button danger" disabled={locked} onClick={remove}>
                <Trash2 size={15} />
                Hozzárendelés eltávolítása
              </button>
            )}
          </div>
          <p className="footnote">
            JPEG, PNG vagy WebP · legfeljebb 10 MB. Feltöltéskor kijelölöd az arcot (húzás, nagyítás); ebből 512 × 512
            képpontos profilkép készül. Ha a mostani képen a fej nem látszik, töltsd fel újra az eredeti fotót.
          </p>
        </div>
      </div>
      <div className="employee-photo-list">
        <button
          type="button"
          className="employee-add-tile"
          aria-label="Új kolléga felvétele"
          disabled={locked}
          onClick={() => {
            setAdding(true);
            setNewName('');
            setNewProfile({ ...emptyEmployeeProfile });
            setError('');
            setMessage('');
          }}
        >
          <Plus size={34} />
          <strong>Új kolléga</strong>
          <span>Kattints az adatok megadásához</span>
        </button>
        {employees.map(n => (
          <div className="employee-photo-tile" key={employeeKey(n)}>
            <button
              type="button"
              className={employeeKey(n) === key ? 'employee-photo-choice selected' : 'employee-photo-choice'}
              disabled={locked}
              onClick={() => {
                setSelected(n);
                setError('');
                setMessage('');
              }}
            >
              <EmployeeAvatar name={n} photos={photos} />
              <span>
                <strong>{n}</strong>
                <small>
                  {profiles[employeeKey(n)]?.role || 'Munkakör nincs megadva'} ·{' '}
                  {profiles[employeeKey(n)]?.shiftCount === 1
                    ? '1 műszak · DE' +
                      (employeeShiftGroup(profiles[employeeKey(n)])
                        ? ' · ' + employeeShiftGroup(profiles[employeeKey(n)]) + ' műszak'
                        : '')
                    : profiles[employeeKey(n)]
                      ? '2 műszak · váltás' +
                        (profiles[employeeKey(n)]?.shiftGroup
                          ? ' · ' + profiles[employeeKey(n)].shiftGroup + ' műszak'
                          : '')
                      : 'műszakrend beállítandó'}
                </small>
              </span>
              {photos[employeeKey(n)] && <Camera size={13} />}
            </button>
            <button
              type="button"
              className="employee-remove"
              disabled={locked}
              title="Kolléga eltávolítása az aktív listából"
              aria-label={n + ' eltávolítása az aktív dolgozói listából'}
              onClick={() => {
                setRemoving(n);
                setError('');
              }}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      {!employees.length && <p>Nincs aktív kolléga. Az „Új kolléga” gombbal vehetsz fel dolgozót.</p>}
      {(adding || removing) && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget && !locked) {
              setAdding(false);
              setRemoving(null);
            }
          }}
        >
          <section
            ref={dialog}
            className="modal"
            role={removing ? 'alertdialog' : 'dialog'}
            aria-modal="true"
            aria-labelledby="employee-directory-dialog"
          >
            <h2 id="employee-directory-dialog">{adding ? 'Új kolléga felvétele' : 'Kolléga eltávolítása?'}</h2>
            {adding ? (
              <form onSubmit={add}>
                <label className="field">
                  <span>Kolléga teljes neve</span>
                  <input
                    value={newName}
                    maxLength={150}
                    disabled={locked}
                    required
                    onChange={e => setNewName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Munkakör</span>
                  <select
                    aria-label="Új kolléga munkaköre"
                    required
                    disabled={locked}
                    value={newProfile.role}
                    onChange={e => setNewProfile(profileForRole(newProfile, e.target.value))}
                  >
                    <option value="">Válassz munkakört…</option>
                    {roles.map(role => (
                      <option key={role}>{role}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Műszakrend</span>
                  <select
                    aria-label="Új kolléga műszakrendje"
                    disabled={locked}
                    value={newProfile.shiftCount}
                    onChange={e => setNewProfile(profileForShiftCount(newProfile, Number(e.target.value) as 1 | 2))}
                  >
                    <option value={1}>1 műszak · mindig délelőtt</option>
                    <option value={2}>2 műszak · hetente váltásban</option>
                  </select>
                </label>
                <label className="field">
                  <span>Műszakcsoport</span>
                  <select
                    aria-label="Új kolléga műszakcsoportja"
                    disabled={locked}
                    value={employeeShiftGroup(newProfile)}
                    onChange={e => setNewProfile(profileForGroup(newProfile, e.target.value as ShiftGroup | ''))}
                  >
                    <option value="">Nincs beállítva</option>
                    <option value="A">A műszak</option>
                    <option value="B">B műszak</option>
                    <option value="C">C műszak · fix délelőtt (gépkezelők), munkakör marad</option>
                    <option value="D">D műszak · fix délelőtt, munkakör marad</option>
                  </select>
                </label>
                <label className="field">
                  <span>Közvetlen felettes munkaköre</span>
                  <select
                    aria-label="Új kolléga közvetlen felettese"
                    disabled={locked || newProfile.role === 'Tulajdonos'}
                    value={newProfile.managerRole ?? ''}
                    onChange={e => setNewProfile({ ...newProfile, managerRole: e.target.value })}
                  >
                    <option value="">Nincs felettes / még nincs besorolva</option>
                    {roles
                      .filter(role => role !== newProfile.role)
                      .map(role => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                  </select>
                </label>
                <p className="footnote">
                  A kolléga megjelenik a képek és a műszakbeosztás választható nevei között. Korábban eltávolított név
                  megadásával újra aktiválható.
                </p>
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <div className="photo-actions">
                  <button type="button" className="button" disabled={locked} onClick={() => setAdding(false)}>
                    Mégse
                  </button>
                  <button className="button primary" disabled={locked || !newName.trim() || !newProfile.role}>
                    {locked ? 'Mentés…' : 'Kolléga felvétele'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>
                  <strong>{removing}</strong> eltűnik az aktív dolgozói csempékből és az új beosztások névválasztójából.
                  A korábbi termelési adatai, beosztásai és képe megmaradnak.
                </p>
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <div className="photo-actions">
                  <button type="button" className="button" disabled={locked} onClick={() => setRemoving(null)}>
                    Mégse
                  </button>
                  <button type="button" className="button danger" disabled={locked} onClick={deleteEmployee}>
                    {locked ? 'Mentés…' : 'Kolléga eltávolítása'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      <p className="footnote">
        A képek külön tárolódnak; a JSON-adatmentés nem tartalmazza a képfájlokat. Az adatmentés visszatöltése a
        képhozzárendeléseket nem módosítja.
      </p>
      {cropping && (
        <PhotoCropper
          source={cropping.source}
          name={cropping.name}
          onCancel={() => setCropping(null)}
          onSave={blob => saveCrop(cropping.name, blob)}
        />
      )}
    </section>
  );
}
