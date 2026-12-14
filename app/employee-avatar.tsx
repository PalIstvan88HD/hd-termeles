'use client';
import { employeeKey, type EmployeePhotos } from '../lib/employees';
export default function EmployeeAvatar({
  name,
  photos,
  size = 'small',
}: {
  name: string;
  photos: EmployeePhotos;
  size?: 'small' | 'medium' | 'large';
}) {
  const photo = photos[employeeKey(name)];
  const initials =
    name
      .trim()
      .split(/\s+/)
      .map(n => n[0])
      .slice(0, 2)
      .join('') || '—';
  return (
    <span className={'employee-avatar employee-avatar-' + size} aria-hidden="true">
      <span>{initials}</span>
      {photo && (
        <img
          key={photo.updatedAt}
          src={
            '/api/employees/photo?employee=' +
            encodeURIComponent(photo.key) +
            '&v=' +
            encodeURIComponent(photo.updatedAt)
          }
          alt=""
          onError={e => {
            e.currentTarget.style.display = 'none';
          }}
        />
      )}
    </span>
  );
}
