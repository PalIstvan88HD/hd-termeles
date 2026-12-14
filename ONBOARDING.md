# Bevezető: fejlesztés a HD-Termelés programon

## 1. Hozzáférés

1. Legyen GitHub-fiókod, és küldd el a felhasználóneved Pál Istvánnak. Ő hív meg a privát tárolóba; a meghívót
   e-mailben kapod, fogadd el.
2. Telepítsd: [Git](https://git-scm.com/download/win), [Node.js 22 LTS](https://nodejs.org/), és a Claude Code-ot
   (Claude asztali alkalmazás, Code fül) a céges Claude-fiókoddal.

## 2. Letöltés és indítás

Ne a OneDrive-ba töltsd le, hanem helyi mappába (pl. `C:\fejlesztes`):

```
git clone https://github.com/PalIstvan88HD/hd-termeles.git C:\fejlesztes\hd-termeles
cd C:\fejlesztes\hd-termeles
npm install
git switch karbantartas
node scripts/run-framework.mjs dev
```

A helyi példány saját, üres adatbázissal indul. Az éles szervert (192.168.11.14) fejlesztéshez és teszteléshez ne
használd.

## 3. Munka

- A te területed a karbantartás. A fájlok listáját és a szabályokat a `CLAUDE.md` tartalmazza; a Claude Code ezt
  automatikusan beolvassa.
- A `karbantartas` ágon dolgozz. A kész részt töltsd fel (`git push`), majd nyiss pull requestet a `main` ágra.
- Beküldés előtt fusson le minden ellenőrzés (`CLAUDE.md` → „Ellenőrzés beküldés előtt”), és írj bejegyzést a
  `VALTOZASOK.md` tetejére.
- A közös fájlokhoz (`lib/model.ts`, `app/api/state/route.ts`, `app/page.tsx`, `app/m/page.tsx`, adatbázis-séma) csak
  egyeztetés után nyúlj.

## 4. Kiadás

Élesre csak Pál István ad ki, a beolvasztott és átnézett kódból. Szerverjelszót, aláírókulcsot nem kapsz és nem is
kell.
