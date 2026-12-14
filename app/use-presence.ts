'use client';
// Jelenlét-jelzés a központi gép felé (Áttekintés → Aktív felhasználók): melyik részét használja a program,
// félpercenként; a válaszban kért távoli frissítésre az oldal újratölt (TV is, rejtett lapon nem jelez).
// Csak a szerveren / asztali programban van ilyen végpont; helyi fejlesztésnél a hiba csendben elmarad.
import { useEffect } from 'react';

export function usePresence(place: string | null) {
  useEffect(() => {
    if (place === null) return; // beágyazott előnézet (pl. TV a beállítás alatt): nem jelez
    const send = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('/_hd/jelen', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hol: place }),
        keepalive: true,
      })
        // Aktív felhasználók → „Frissítés”: a szerver jelzésére az oldal újratölt
        .then(r => (r.status === 200 ? (r.json() as Promise<{ reload?: boolean }>) : null))
        .then(j => j?.reload && location.reload())
        .catch(() => {});
    };
    send();
    const t = setInterval(send, 30_000);
    document.addEventListener('visibilitychange', send);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', send);
    };
  }, [place]);
}
