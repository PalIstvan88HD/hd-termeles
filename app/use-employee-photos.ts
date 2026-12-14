'use client';
// Kollégafotók a kimutatásokhoz (egyszer töltjük le, a komponensek megosztják).
import { useEffect, useState } from 'react';
import type { EmployeePhotos } from '../lib/employees';

let cache: Promise<EmployeePhotos> | null = null;
export function useEmployeePhotos(): EmployeePhotos {
  const [photos, setPhotos] = useState<EmployeePhotos>({});
  useEffect(() => {
    let alive = true;
    cache ??= fetch('/api/employees/photos')
      .then(r => (r.ok ? r.json() : { photos: {} }))
      .then(j => (j as { photos?: EmployeePhotos }).photos ?? {})
      .catch(() => {
        cache = null;
        return {};
      });
    cache.then(p => alive && setPhotos(p));
    return () => {
      alive = false;
    };
  }, []);
  return photos;
}
