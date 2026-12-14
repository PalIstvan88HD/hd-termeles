'use client';
import { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { employeeKey, type EmployeePhotos } from '../lib/employees';
import { activeEmployees } from '../lib/employee-directory';
import { employeeShiftGroup, type ShiftGroup } from '../lib/employee-profiles';
import { moveEmployeeGroup } from '../lib/shift-groups';
import type { State } from '../lib/model';
import EmployeeAvatar from './employee-avatar';
export default function EmployeeGroupBoard({
  data,
  extra = [],
  photos = {},
  busy = false,
  save,
}: {
  data: State;
  extra?: string[];
  photos?: EmployeePhotos;
  busy?: boolean;
  save?: (state: State, message: string) => Promise<boolean>;
}) {
  const people = activeEmployees(data, extra),
    [dragged, setDragged] = useState(''),
    [over, setOver] = useState<ShiftGroup | '' | null>(null),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    lock = useRef(false),
    locked = busy || working;
  async function move(name: string, group: ShiftGroup | '') {
    if (
      !save ||
      locked ||
      lock.current ||
      !people.some(n => employeeKey(n) === employeeKey(name)) ||
      employeeShiftGroup(data.employeeProfiles?.[employeeKey(name)]) === group
    )
      return;
    lock.current = true;
    setWorking(true);
    setError('');
    setMessage('');
    setDragged('');
    setOver(null);
    try {
      const next = moveEmployeeGroup(data, name, group, extra);
      if (!(await save(next, name + ' · ' + (group ? group + ' műszak' : 'műszakcsoport nélkül') + ' beállítva')))
        throw Error('Az áthelyezés mentése nem sikerült. A korábbi besorolás megmaradt.');
      setMessage(name + ' besorolása mentve. A dolgozói adatlap és a szervezeti fa frissült.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  return (
    <div className="employee-group-board">
      <p className="footnote">
        Húzd a csempét a kívánt műszakba, vagy válassz csoportot a csempén. A/B: kétműszakos, heti váltás. C: jellemzően
        gépkezelő, egy műszak, mindig délelőtt. D: nem gépkezelő, mindig délelőtt. A csoport egyik esetben sem
        változtatja a munkakört. Az áthelyezés azonnal mentődik; a már kiadott napi beosztások megmaradnak.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {(message || working) && (
        <div className={working ? 'notice' : 'photo-success'} role="status">
          {working ? 'Besorolás mentése…' : message}
        </div>
      )}
      <div className="employee-group-columns">
        {(['A', 'B', 'C', 'D', ''] as const).map(group => {
          const members = people.filter(n => employeeShiftGroup(data.employeeProfiles?.[employeeKey(n)]) === group);
          return (
            <section
              key={group}
              aria-label={group ? group + ' műszak' : 'Csoport nélkül'}
              className={'employee-group-column group-' + (group || 'none') + (over === group ? ' drag-over' : '')}
              onDragOver={e => {
                if (save && !locked && dragged) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setOver(group);
                }
              }}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={e => {
                e.preventDefault();
                const name = e.dataTransfer.getData('application/x-rotatech-employee');
                setOver(null);
                if (name && dragged === name) void move(name, group);
              }}
            >
              <h4>
                {group ? group + ' műszak' : 'Csoport nélkül'}
                <small>{members.length} fő</small>
              </h4>
              {group === 'C' && <p className="footnote">Fix délelőtt · gépkezelők, munkakör marad</p>}
              {group === 'D' && <p className="footnote">Fix délelőtt · nem gépkezelők, munkakör marad</p>}
              {members.map(name => (
                <article
                  key={employeeKey(name)}
                  className="employee-group-tile"
                  draggable={!!save && !locked}
                  aria-label={name + ' · ' + (group ? group + ' műszak' : 'csoport nélkül')}
                  onDragStart={e => {
                    if (locked) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.setData('application/x-rotatech-employee', name);
                    e.dataTransfer.effectAllowed = 'move';
                    setDragged(name);
                  }}
                  onDragEnd={() => {
                    setDragged('');
                    setOver(null);
                  }}
                >
                  <div>
                    <EmployeeAvatar name={name} photos={photos} />
                    <span>
                      <strong>{name}</strong>
                      <small>{data.employeeProfiles?.[employeeKey(name)]?.role || 'Munkakör nincs megadva'}</small>
                    </span>
                    {save && <GripVertical size={16} aria-hidden="true" />}
                  </div>
                  {save && (
                    <select
                      aria-label={name + ' műszakcsoportja'}
                      value={group}
                      disabled={locked}
                      onChange={e => void move(name, e.target.value as ShiftGroup | '')}
                    >
                      <option value="">Csoport nélkül</option>
                      <option value="A">A műszak</option>
                      <option value="B">B műszak</option>
                      <option value="C">C műszak · fix délelőtt</option>
                      <option value="D">D műszak · fix délelőtt</option>
                    </select>
                  )}
                </article>
              ))}
              {!members.length && <p className="group-drop-hint">{save ? 'Húzd ide a kollégát' : 'Nincs kolléga'}</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
