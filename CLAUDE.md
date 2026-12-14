# HD-Termelés · szabályok a tárolóban dolgozóknak (ember és Claude)

Magyar nyelvű termelés-, raktár-, MEO- és karbantartás-kezelő alkalmazás (React/Vinext, D1/SQLite). Az éles példány a
gyár belső szerverén fut; a kiadás (aláírt szervercsomag) **csak a tulajdonos** (Pál István) gépéről történik.

## Munkamenet

- A `main` ágra közvetlenül nem dolgozunk. Saját ág (pl. `karbantartas`), a kész munka pull requestként megy, a
  tulajdonos nézi át és olvasztja be.
- Válaszok, kódkommentek, felületi szövegek: magyarul.
- Minden változáshoz bejegyzés a `VALTOZASOK.md` tetejére (legújabb elöl, következő sorszám, verziót a kiadó írja).
- Új vagy módosított logikához teszt a `scripts/test-*.ts` + `.mjs` párban (lásd a meglévőket).

## Ellenőrzés beküldés előtt

```
npx prettier --write <módosított fájlok>
npx tsc --noEmit -p .
for t in scripts/test-*.mjs; do node "$t" || echo "HIBA: $t"; done
node scripts/run-framework.mjs build
```

Helyi futtatás: `node scripts/run-framework.mjs dev` — saját, üres/teszt adatbázissal.

## Tilos

- Az éles szervert (192.168.11.14) tesztelésre használni vagy éles adatot módosítani.
- Jelszót, kulcsot, tokent a tárolóba tenni vagy kódba írni (`.env*`, `*.pem` ki van zárva).
- Bér-, bank-, TAJ-, adó-, lakcím-, család- és figyelmeztetés-adatot bevinni a rendszerbe vagy a tárolóba.
- A régi „Gyártandó” / „Utómunka tervező” menüket visszaállítani.

## Területek

- **Karbantartás:** `lib/field.ts` (`MaintenanceTicket`), `lib/field-store.ts`, `lib/field-plan.ts`,
  `app/api/field/*`, `app/field-boards.tsx`, `app/field-ui.tsx`, PDA: `app/m/page.tsx`, TV: `lib/tv-field.ts`
  (`tvMaintItems`), `app/tv/*` (`MaintSlide`). Tesztek: `scripts/test-field.ts`, `scripts/test-maint-delete.ts`.
- Közös, ütközésveszélyes fájlok (csak egyeztetve): `lib/model.ts`, `app/api/state/route.ts`, `app/page.tsx`,
  `app/m/page.tsx`, `db/`, `drizzle/`.
