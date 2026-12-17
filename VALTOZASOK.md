# Változások a v65 (e9ec36cf) óta

Ez a forrás még nincs Git alatt, ezért itt vezetjük a módosításokat. Az eredeti v65 forrás: `../../03_Forraskod_v65.zip`, a takarítás előtti állapot: `../../07_Forras_v65_gyorsitassal_takaritas_elott.zip`.

## 1. Gyorsítás – betöltés
- `GET /api/state` már nem küldi a `history.json`-t (~1,1 MB). Új végpont: `GET /api/history`, ETag-gel (ismételt betöltéskor 304).
- Új végpont: `GET /api/state/revision` – revízió + gyors jelölések bélyege. Az Öntéstervező 30 mp-es frissítése először ezt kéri, és csak változáskor tölti újra a teljes állapotot.
- A kezdő seed csak akkor íródik az adatbázisba, ha még nincs munkaterület.
- `app/page.tsx`: 16 nézet `React.lazy` lusta betöltéssel; az Áttekintés havi számításai `useMemo`-val.

## 2. Gyorsítás – részleges mentés
- A kliens a `PUT /api/state` kérésben `patch: true` mellett csak a megváltozott felső szintű kulcsokat küldi. A szerver a tárolt, azonos revíziójú állapotból egészíti ki, majd a teljes validáció változatlanul fut.
- Részleges kérésre a válasz `patch` (változott kulcsok) + `append` (új napló- és célváltozás-bejegyzések). A kliens a saját alapállapotára fésüli.
- Eltérő revíziónál a kliens a régi, teljes mentést használja; a teljes formátum továbbra is támogatott.

## 3. Takarítás
- Törölve (nem volt sehonnan betöltve; a döntéslista szerint megszüntetett funkciók): `app/orders-panel.tsx` (régi Gyártandó), `app/afterwork-planner.tsx`, `app/afterwork-editor.tsx` (Utómunka tervező), `app/demand-number.tsx`, `examples/d1`.
- A hozzájuk tartozó felületi tesztek törölve (`test-afterwork-events`, `test-demand-number`, `test-orders-page`); a vegyes tesztekből (`test-afterwork-plan`, `test-material-stock-customers`) csak a törölt felületre vonatkozó ellenőrzések kerültek ki.
- Megtartva a tervezett felületfrissítéshez: `components/ui/*` (shadcn), `lib/utils.ts`, `hooks/use-mobile.ts`.
- Prettier 3.6.2 (`.prettierrc.json`, `.prettierignore`); `npm run format` és `npm run format:check`. Az `app`, `lib`, `components`, `hooks`, `worker`, `db` mappák formázva; az adatfájlok (`lib/*.json`, `lib/fonts`) érintetlenek.

## 4. Kimutatások (Havi kimutatás → Termelés nézet)
- Új számítási modul: `lib/report-analytics.ts` (tiszta függvények), felület: `app/report-analytics.tsx` + `.css`.
- **Gyors időszakválasztók:** Legutóbbi hónap, Utolsó 3 hónap, Év eleje óta (a legfrissebb adatnaphoz igazítva).
- **Összehasonlítás a főmutató-csempéken:** változás %-ban az előző időszakhoz (hónapon belüli 1-jétől induló időszaknál az előző hónap azonos napjai, egyébként a megelőző azonos hosszú időszak) és a tavalyi azonos időszakhoz. Hiányzó adat „nincs adat”, ha az összevetett időszakban kevesebb mint feleannyi adatnap van: „kevés adat”.
- **Terv–tény összevetés:** az öntésterv napi céljai a NormaX leöntött darabszámához mérve, öntőkaronként (sáv = tény, függőleges jel = cél) és hetente. Csak a céllal és betöltött tényadattal rendelkező karnapok számítanak; a cél nélküli és a még be nem töltött napokat külön jelzi.
- **Minőség és selejt:** havi selejtarány a NormaX „Selejt” oszlopából (legfrissebb hónap balra), és a Minőségügy menü kézi hibabejegyzései hibaok szerint összevonva, Pareto-sorrendben, halmozott aránnyal.
- Minden diagramhoz egérrel/billentyűzettel elérhető részletek és pontos értékeket tartalmazó táblázat tartozik.
- Teszt: `scripts/test-report-analytics.ts` (+ `.mjs` futtató).

## 5. Szerszámraktár (asztali program 2.1.0)
- Új menüpont: **Szerszámraktár**, három almenüvel:
  - **Raktárak és tárhelyek:** raktárak felvétele, átnevezése és törlése. Tárhelyek sorozatban vehetők fel (pl. `A-` + 1–20 → A-01 … A-20), férőhellyel vagy korlátlanul. A tárhelytérkép mutatja, mi van az egyes helyeken; egy tárhelyre kattintva oda lehet betárolni, onnan kivenni, vagy módosítani a tárhely adatait.
  - **Szerszámok helye:** minden öntőszerszám aktuális helye (tárhelyen / gépen, karral / javításon / kiadva / nincs helye). Van benne keresés, raktár- és állapotszűrő, áthelyezés, Excel-export, valamint elhelyezés Excelből (Szerszám, Raktár, Tárhely oszlopok; a hiányzó raktár és tárhely magától létrejön).
  - **Mozgásnapló:** minden áthelyezés „honnan → hová”, időponttal, a mozgató nevével és megjegyzéssel. Az utolsó 5000 bejegyzés marad meg.
- A **Termékek és szerszámok → Öntőszerszámok** listában új oszlop mutatja a szerszám helyét.
- Védelmek a szerveren: egy szerszámnak egyszerre csak egy helye lehet; a tárhely kapacitása nem léphető túl; foglalt tárhely és szerszámot tartalmazó raktár nem törölhető. A mozgató nevét a szerver tölti ki.
- Az adatok a munkaterület `toolStorage` kulcsába kerülnek, így a mentés és visszatöltés is tartalmazza őket.
- Fájlok: `lib/tool-storage.ts`, `app/tool-storage.tsx`, `app/tool-storage.css`, `scripts/test-tool-storage.*`.

## 6. Megújult menü
- Az oldalsáv négy csoportba rendezve: Termelés · Adatok és kimutatások · Készlet és szerszámok · Beállítások.
- A menüpontok ikoncsempét kaptak, az aktív pont kiemelt. Az almenük animáltan nyílnak, az aktív almenüpontot jelölő pont mutatja.
- Új almenük:
  - Termékek és szerszámok → Termékek / Öntőszerszámok;
  - Szerszámraktár → 3 nézet;
  - Törzsadatok → a 9 szakasz közvetlenül megnyitható és odagörget.
- A felső sáv (morzsamenü) az almenüt is mutatja. Keskeny kijelzőn az aktív almenü a vízszintes menüsávban jelenik meg.
- A szegmentált váltók (pl. Áttekintés → Termelés / Személyzet) modernebb kinézetet kaptak.

## 7. Almenü-csempék és témaválasztó (asztali program 2.2.0)
- Az oldalsávban **nincs több lenyíló almenü**, csak a főmenüpontok.
- Az almenük az oldal címe alatt **csempékként** jelennek meg: ikon és rövid felirat. Ha az egeret a csempére viszed, egy info buborék mutatja, mit tartalmaz.
  - Áttekintés: Termelés · Személyzet;
  - Havi kimutatás: Termelés · Piac · Részletek (a korábbi nagy gombsor helyett);
  - Termékek és szerszámok: Termékek · Szerszámok;
  - Szerszámraktár: Tárhelyek · Szerszámok · Napló;
  - Törzsadatok: 9 csempe, kattintásra kinyitja a szakaszt és odagörget.
  - Fájl: `app/sub-tiles.tsx`.
- **Témaválasztó** a felső sávban: Automatikus (a Windows beállítását követi) / Fényes / Sötét.
  - A választás gépenként megmarad.
  - A téma már az első kirajzolás előtt érvényes, így nincs villanás.
  - Az üzemi TV-nézet a saját megjelenését tartja.
  - Fájlok: `lib/theme.ts`, `app/theme-picker.tsx`, `app/theme.css` (színtokenek és kézi kiegészítések).
- A **sötét téma** a világos stíluslapokból generálódik: `node scripts/build-dark-theme.mjs` → `app/theme-dark.css`.
  - Stílusmódosítás után ezt újra kell futtatni.
  - A világos felületek sötétek, a sötét szövegek világosak lesznek. A gomb-, állapot- és diagramszínek maradnak.
  - Korlát: a komponensekbe közvetlenül (inline) írt színek nem fordulnak át; ilyen 41 van, főleg diagramokban.

## 8. Vezetői kimutatás (asztali program 2.3.0)
- **Havi kimutatás → Vezetői:** az alapértelmezett nézet, 7 diából áll:
  1. Összefoglaló: főmutatók az előző időszakhoz és a tavalyihoz képest, főbb megállapítások szövegesen;
  2. 13 havi trend;
  3. Hatékonyság: darab/kar, kar/nap, kg/darab, kg/kar, gépek megoszlása;
  4. Top 10 termék: részesedés, változás, havi trend, várható jövő havi darab, legnagyobb növekedés és csökkenés;
  5. Kollégák egyéni teljesítménye: darab, darab/nap vagy karszám szerint;
  6. Csapatok normateljesítése;
  7. 6 havi előrejelzés: karszám, darab és alapanyag-igény, bizonytalansági sávval.
- **Prezentáció mód:** teljes képernyő, nyilakkal lapozható. **Nyomtatás / PDF:** diánként egy oldal.
- Fájlok: `lib/executive-report.ts` (számítás), `lib/executive-server.ts`, `app/api/reports/executive`, `app/executive-report.tsx` és `.css`, teszt: `scripts/test-executive-report.*`.

## 9. Szűrők, csempék, letisztult ablakok
- **Szűrők:**
  - Időszak gyorsválasztóval: Előző hónap (alapértelmezett), Ez a hónap, 3 hónap, Idén, Tavaly, Teljes; egyedi dátum kérésre.
  - Gép- és karválasztó chipekkel.
- **13 lenyíló lista chipekre cserélve** (nézet, mutató, rendezés, papírméret, gép, kar, műszak, állapot stb.). A hosszú listák (dolgozók, termékek) lenyílók maradtak, modern kinézettel.
- **A teljes szélességű, lenyíló szakaszsorok csempék lettek** (Áttekintés, Havi kimutatás, Törzsadatok, kimutatásrészek):
  - csukva ikonos csempe, a leírás info buborékban;
  - nyitva teljes szélességű panel, bezáró gombbal;
  - a Törzsadatok szakaszai csukáskor is megőrzik a még nem mentett adatot.
- **Kevesebb szöveg:**
  - az oldalcímek leírása info buborékba került;
  - a hosszú magyarázatok egy sorra rövidülnek, ráállva teljesek.
- Fájlok: `app/choice.tsx`, `app/period-picker.tsx`, `app/tile-section.tsx`, `app/info-dot.tsx`.

## 10. Üzemi TV
- **Új, sötét, nagy kontrasztú megjelenés:**
  - minden méret a képernyőhöz igazodik;
  - nagy óra, diaváltás-jelző sáv, pöttyös lapozó;
  - a vezérlősáv csak egérmozgásra jelenik meg.
- **Új diák:**
  - **Kiírások:** nagy betűs cím és szöveg, 4 színnel, érvényességi dátummal;
  - **Képdiák:** pl. PowerPoint-diák képként mentve, JPEG/PNG/WebP, legfeljebb 10 MB;
  - **Vezetői összefoglaló:** az előző teljes hónap főmutatói, top termékek, előrejelzés.
- Az üres diák (pl. csapat nélkül) nem jelennek meg.
- **Üzemi TV menü:**
  - a tartalmak csempékkel kapcsolhatók;
  - a kiírás-szerkesztő élő előnézettel működik;
  - sorrendezés, ki/be kapcsolás, diaváltás chipekkel.
- Fájlok: `app/tv/page.tsx`, `app/tv/tv.css`, `app/tv-settings.tsx`, `lib/tv-content.ts`, `app/api/tv/image`.

## 11. Adatimport és automatikus import mappából
- **Adatimport:**
  - importtípusonként csempe az utolsó import idejével;
  - a kiválasztottnál fájlbehúzás vagy -választás, eredményjelzés, valamint az adott típus előzményei és speciális beállításai.
- **Automatikus import (asztali program):**
  - típusonként figyelt mappa adható meg;
  - az oda kerülő új Excel-fájlok 15–30 mp-en belül maguktól betöltődnek;
  - részletek: `09_Asztali_alkalmazas/OLVASS_EL.md`.
- A kézi és az automatikus import ugyanazt a kódot használja (`lib/import-actions.ts`).

## 12. Javítások és bővítések (asztali program 2.4.0)
- **Letisztult mezők:**
  - kisebb, egységes beviteli mezők;
  - a hosszú magyarázat egy sorban marad, nem lóg ki a keretből (ráállva teljes);
  - a gépnorma 3 mezője kompakt, egy sorban a dátummal és a mentéssel.
- **Törzsadatok:** a csempére kattintva **külön oldal** nyílik (← Törzsadatok gombbal vissza), nem lenyíló panel.
- **Minőségügy** a Termelés menücsoportba került.
- **Csapatok:**
  - nincs gépre kiosztás; a páros bármelyik gépen együtt dolgozik;
  - új csapat mentésekor a tagok korábbi csapata a kezdőnap előtti nappal lezárul;
  - azonos kezdőnapú csapat lecserélődik; később induló csapattal ütközésnél hibaüzenet jelenik meg;
  - csapat törölhető, ha nem tartozik hozzá bejegyzés.
  - A csapatteljesítmény a Havi kimutatás → Termelés nézetbe került; a Törzsadatokban csak a beállítás maradt.
- **Vezetői kimutatás:** minden dia mellett „Bemutatóban / Kihagyva” kapcsoló van.
  - A kihagyott dia összecsukódik.
  - A prezentációban és a PDF-ben csak a kiválasztott diák szerepelnek.
  - A választást a program gépenként megjegyzi.
- **Üzemi TV:** a vezetői összefoglaló minden diája megjelenik (főmutatók, 13 havi trend, hatékonyság és gépek, top termékek, kollégák, csapatok, előrejelzés). Az adat nélküli dia nem jelenik meg.
- **Szerszámraktár három termékkörrel:**
  - öntőszerszám (a törzsből), **formaszerszám** és **kézi szerszám** (saját cikkszám, sorozatszám, megjegyzés);
  - mindhárom raktár/tárhely szerint tárolható, és szűrhető;
  - új **Összeállítás** nézet: mely formaszerszám-darabokból rakható össze egy öntőszerszám (egy darab több öntőszerszámhoz is tartozhat), a darabok helyével és az „Összerakható” jelzéssel.

## 13. Mappa tartalmának beolvasása (asztali program 2.4.1)
- Az Adatimportban a beállított figyelt mappa alatt látszik a benne lévő Excel-fájlok száma, és van egy **Mappa tartalmának beolvasása** gomb.
  - Megerősítés után a mappában lévő összes Excel-fájlt betölti, a legrégebbi módosításútól a legújabbig.
  - A már betöltött fájlokat is újra feldolgozza.
  - Beolvasás közben a gomb mutatja, hány fájl van hátra; az eredmény a mappa alatti listában látszik.
- Teszt: `09_Asztali_alkalmazas/scripts/test-auto-import.mjs` (sorrend, újraolvasás, utána érkező új fájl, mappa nélküli hiba).

## 14. Importhibák javítása (asztali program 2.4.2)
- **Régi termelési exportok fejlécsor nélkül:** a program felismeri a szabványos NormaX-oszlopsorrendet. Két változatot ismer: 14 oszlopost, és „Munka vége” nélküli 13 oszlopost. A dátumot a „Munka kezdete” oszlopból veszi.
  - A felhasználó termelési mappájának 50 fájljából eddig 8 volt beolvasható, most mind az 50 (teszt: `scripts/test-import-formats.*`).
- **Rendelések:** ha a fájl nem a szokásos rendelési export, a program a tagolt „Beérkezett megrendelés” formátummal is megpróbálja beolvasni. Ha kézi döntést igénylő eltérés van benne, érthető hibaüzenetet ad.
- **Adatimport:** a figyelt mappa alatt összesítő jelenik meg (betöltve / nem sikerült). A sikertelen fájlok alatt piros szöveg mutatja az okot, és van „Összes megjelenítése” gomb.
- Az automatikus import naplója az utolsó 500 eseményt őrzi (eddig 50 volt).
- Nem támogatott formátum: a 2023 márciusa és szeptembere közötti, „Rendelt / Gyártott / Szállított / Kell” oszlopos, régi tagolt rendelés-export (58 fájl). → 2.4.3-ban megoldva.

## 15. Régi rendelésexportok (asztali program 2.4.3)
- **2023-as tagolt „Beérkezett megrendelések” export** (`parseLegacyOrderWorkbook`, `lib/backlog-import.ts`): rendelésfejléc + „Tételszám · Megnevezés · Darabszám · Kiszállított db” tételek.
  - A felső fejléc kézzel átírt feliratait nem használja; a rendelésfejlécet az „ÉÉÉÉ/szám” rendelési kód ismeri fel.
  - Mennyiség: Darabszám − Kiszállított db, ha ismert; különben a teljes darabszám. Cikkszám nincs: név szerinti belső azonosító.
  - Hiányos vagy ismétlődő tételsor kimarad (figyelmeztetés), nem akasztja meg az importot.
- **Tételes export „Rendelt” felirattal** („Rendelési darabszám” helyett) is beolvasható.
- **Rendelési trend:** ha a fájl egy korábbi nap exportja, a trend-pillanatkép a fájl módosítási dátumához kerül, így egy mappa régi fájljainak beolvasása valódi előzményt ad. Az automatikus import ehhez átadja a fájl módosítási idejét.
- A felhasználó rendelésmappáján (csak olvasva): 272 fájlból 265 beolvasható (eddig 210). A maradék 7: 4 más típusú fájl rossz mappában, 1 kézi ellenőrzést igényel, 2-ben hibás tételsorok vannak.
- Ismételt beolvasás nem duplikál (lásd lent).

## 16. Havi kimutatás egy oldalon (asztali program 2.4.4)
- **Kategória-csempék** az oldal tetején (`lib/report-views.ts`): Összefoglaló, Termelés, Minőség, Kollégák, Termékek, Piac, Prezentáció.
- **Minden kimutatás egyszer szerepel.** A vezetői diák a saját kategóriájukban jelennek meg (`ExecutiveReport` `only` / `mode`):
  - Összefoglaló: főmutatók és megállapítások.
  - Termelés: havi diagramok (4 mutató), hatékonyság és gépmegoszlás, gépek és öntőkarok, top öntőkarok, terv–tény, utómunka.
  - Minőség: selejt és hibaokok.
  - Kollégák: egyéni teljesítmény, csapatok, utómunka dolgozónként, csapatok napi bontásban.
  - Termékek: top 10 termék (növekedés/csökkenés), utómunka-termékek, fedelek.
  - Piac: előrejelzés, rendelések és termékkilátások, rendelésállomány.
  - Prezentáció: diaválasztó csempék, vetítés, PDF (nyomtatáskor a kiválasztott diák teljes tartalommal).
- Megszűnt duplikációk: külön „Termelési főmutatók” (= összefoglaló), „Karszám megoszlása” kördiagram (= gépmegoszlás), „Havi összesítő” tábla (= a havi diagramok pontos értékei), toplisták öntött termékei és kollégái (= vezetői diák), a trendoldal termelési trendje és előrejelzése (= vezetői diák).
- **Kevesebb szöveg:** a magyarázatok info buborékba kerültek (`ReportBlock`, diafejlécek, rendelésállomány-csempék).
- Ellenőrzés: tsc hibátlan, tesztek a korábbi állapottal azonosak (49-ből ugyanaz a 12 régi hiba), helyi fejlesztői szerveren mind a 7 kategória hibátlanul betölt asztali és mobil szélességben.

## 17. D műszak és függőleges szervezeti fa (asztali 2.4.5)
- **D műszak:** fix délelőttös, egyműszakos csoport a nem gépkezelő kollégáknak. A munkakört nem módosítja, és munkakörváltáskor sem törlődik (a C műszak továbbra is gépkezelővé állít).
  - Választható: dolgozói adatlap, új kolléga, műszakösszeállító tábla (5. oszlop), létszámkártya.
  - Kétműszakosra állítva a D megszűnik; a mentés D-t csak egyműszakos kollégánál fogad el; régebbi kliens mentése nem törli.
  - Közös profilszabályok: `profileForGroup`, `profileForRole`, `profileForShiftCount` (`lib/employee-profiles.ts`).
- **Szervezeti fa:** az azonos munkakörű, beosztott nélküli kollégák egy oszlopban, egymás alatt jelennek meg (`stackLayout`); a testvérek munkakör szerint rendezve. A D műszak saját színes ágat kap a fában és a PDF-ben.
- Új teszt: `test-shift-group-d`. Ellenőrzés: tsc hibátlan, 50 tesztből ugyanaz a 12 régi hiba; a fa mintaadatokkal vizuálisan ellenőrizve.
- **Figyelem:** a 2.4.5 telepítő a webes program újrafordítása nélkül készült, ezért ezek a változások csak a 2.4.6-tal jutottak ki. Kiadás előtt mindig: `npm run build` a webes mappában (`kiadas.mjs` csak a meglévő `dist` mappát csomagolja).

## 18. Üzemi TV, Áttekintés-csempék, betöltött adatok (asztali 2.4.6)
- **Üzemi TV:** az Öntésterv és a Műszakbeosztás kapcsolható csempe lett (eddig fixen be). Új dia: **Szerszámcserék a héten** (napra bontva, öntőkar, termék, forma, előkészítési állapot; 8 tétel/dia). Új kapcsoló: **Nem kiadott terv is** – ha a hétre nincs kiadott terv/beosztás, a szerkesztés alatti változat jelenik meg „nem kiadott” jelöléssel (alapból ki). Beállítások: `castingPlan`, `shiftPlan`, `toolChanges`, `unreleased` (`TvSettings`, `/api/tv`).
- **Áttekintés:** a csempékre kattintva a hozzájuk tartozó helyre jutsz (Termelés-/Alapanyag-import, Öntéstervező, Forma-előkészítés, Törzsadatok › műszakok / dolgozók). `SettingsPages` és `ImportHub` kezdő oldalt kaphat.
- **Alapanyag a készletcsempéken:** készletlista (készlet-import) hiányában a Fekete/Fehér/Színes csempe a hónap alapanyag-felhasználását mutatja az alapanyag-importból (natúr = fehér), és az alapanyag-importhoz visz. A valós adatbázisban eddig nem volt készletpillanatkép, ezért voltak üresek.
- **Adatimport · Betöltött adatok:** a kiválasztott importtípus betöltött sorai egy görgethető ablakban (fájlválasztó, keresés, legfeljebb 500 sor látszik) – `app/imported-data.tsx`.
- **Szervezeti fa:** a valós adatokon ellenőrizve – a raktárosok, utómunkások és karbantartók egymás alatt jelennek meg.
- Ellenőrzés: tsc hibátlan, 50 tesztből ugyanaz a 12 régi hiba; helyi szerveren mintaadatokkal kipróbálva (csempe-navigáció, betöltött adatok, TV-beállítás, szerszámcsere-dia).

## 19. C műszak munkakör nélkül, vezetők műszakcsoportban (asztali 2.4.7 – 2.4.8)
- **C műszak:** a C-be helyezés sem írja át a munkakört (eddig gépkezelővé állította). C és D is csak az egyműszakos (fix délelőtt) beállítást kapja; munkakörváltáskor a csoport megmarad.
- **Szervezeti fa:** ha egy vezetői munkakört egy ember tölt be, minden beosztott hozzá kerül, a műszakcsoporttól függetlenül. Eddig a D műszakba tett vezetők (tulajdonos, termelésvezető, műszakvezető) miatt az A/B/C ágak „Vezetői ág pontosítandó” helyőrzőkre szakadtak szét. Több betöltőnél továbbra is az azonos csoportú vezető kapja a kollégát.
- Valós adatokon ellenőrizve: egy gyökér, nincs helyőrző ág. `test-shift-group-d` bővítve. tsc hibátlan, 50 tesztből ugyanaz a 12 régi hiba.

## 20. Alapanyag-import duplázás nélkül, alapanyag-választó (asztali 2.4.9)
- **Legfrissebb export nyer:** ugyanarra a napra mindig a legkésőbbi exportidejű (fájldátum, `exportedAt`) fájl adata számít, a betöltési sorrendtől függetlenül. Ugyanaz a fájl nem kerül be kétszer; a teljesen lefedett régebbi export kiesik, a frissebb által lefedett régebbit nem vesszük fel. Exportidő nélküli régi betöltés a legrégebbinek számít (a mappa újraolvasása pótolja az exportidőt).
  - Ok: ugyanannak a hónapnak a később készült exportja teljesebb (pl. 2026. május: 67 456 → 70 221 → 97 686 kg). Eddig a betöltés ideje döntött, ezért több hónapban a régebbi, kisebb export számított.
- **Szűrt export tiltva:** ha egy napra átlagosan 15-nél kevesebb sor jut (pl. egy színre / vevőre leválogatott export: `ajg antracit`, `ajg narancs`, `boschung`), nem töltjük be, mert felülírná a teljes adatot.
- **Más lap / fejléc nélkül:** bármelyik munkalapon megtalálja a költségexportot; fejléc hiányában az oszlopokat a tartalom alapján ismeri fel (dátum, típus, termékcsoport, cikkszám, mennyiség, megnevezés).
- **Alapanyag-választó** (Adatimport › Alapanyag): az exportokban látott összes alapanyag-jelölt pipálható listája. Alapból a korábbi szabály szerinti anyagok vannak bepipálva; új anyag kipipálásakor a meglévő és a későbbi importokban is beszámít (`materialSelection`, sorok `off` jelzője).
- Valós mappán szimulálva (a valós adatbázis másolatán): előre és visszafelé betöltve is azonos eredmény; 2025-06 (teszt.xls) bekerül, 2026 jan–júl a teljesebb exportokra javul. A `CSVExportKöltségek` CSV-k nem használhatók (az egyik üres, a másikban elcsúsznak az oszlopok).
- Új teszt: `test-material-merge`. tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba.

## 126. Ki mióta: fénykép és PDF (szervercsomag 1.4.51, 2026-12-17)
- A Ki mióta lista a kollégák fényképét is mutatja, és PDF-be exportálható (A4 álló, fényképpel, oldaltöréssel): `GET /api/reports/seniority`, `lib/seniority-pdf.ts`. Teszt: `scripts/test-organization.ts`.

## 125. Ki mióta dolgozik a Rotatechnél (szervercsomag 1.4.50, 2026-12-17)
- Műszak és személyzet → új „Ki mióta” csempe: minden aktív kolléga belépésének napja és a nálunk töltött idő (év, hónap), a legrégebbi elöl.
- Belépés: a Kollégák adatlapján (HR-import) megadott nap; ha hiányzik, az első beosztott nap dőlten, ha az sincs, a lista végén. Új: `seniorityList` (`lib/employee-directory.ts`), `app/seniority-list.tsx`; teszt: `scripts/test-employee-directory.ts`.

## 124. Cikktörzs-mappa, új cikkek felvétele (szervercsomag 1.4.49, 2026-12-17)

- A cikkszám-import (Cikktörzs → „Cikkszám-import · cikktörzs”) a még nem szereplő gyártott cikkeket (2-essel kezdődő cikkszám) új termékként felveszi, súllyal és cikktörzs-adatokkal; a 3-as, 4-es (kész- és kereskedelmi) cikkek kimaradnak. Eddig csak a meglévő termékeket egészítette ki, az új cikkek csendben elvesztek (pl. Test VARIO XL 5M3 START).
- Új importtípus és figyelt mappa: Adatimport → „Cikktörzs” (`catalog`, Dockerben `/import/cikktorzs`, vagyis `\\192.168.11.14\hd-import\cikktorzs`; `HD_MAPPA_CATALOG`). A mappába tett cikktörzs-exportot a szerver magától betölti.
- Az automatikusan felvett új cikkekhez a szerver háttérben képet (webáruház cikkszám szerint, weboldalak név szerint), árat és súlyt keres (`lib/catalog-enrich.ts`, `enrichNew` a server.js-ben); a bizonytalan névtalálat jóváhagyásra vár (piros sor).

## 123. Ki dolgozik ma: szabadságnaptár (szervercsomag 1.4.48, 2026-12-09)

- A „Ki dolgozik ma” a jóváhagyott szabadságokat is figyelembe veszi (`/api/lead?view=leaves`): aki ma szabadságon van, a Szabadságon csoportba kerül akkor is, ha nincs a beosztásban, vagy dolgozóként van beosztva (kivéve, ha a PDA-n időben / késve jelenlévőnek rögzítették). Eddig csak a beosztás „Szabadság” sorai számítottak.

## 122. MEO: selejtsúly a rendszerben (szervercsomag 1.4.48, 2026-12-09)

- A SharePoint „SelejtSuly” (kg) mező a MEO-pulton is látszik: új „Súly (kg)” oszlop a MEO-tételeknél, „Hibás súly” csempe az összesítőben, és súlyoszlop a termékenkénti hibatáblában (`meoSummary` `kg`, termékenként is).

## 121. MEO-hibatábla javítása (szervercsomag 1.4.47, 2026-12-09)

- A TV-végpont MEO-része akkor is lefut, ha csak a hibatábla (`meoBoard`) van bekapcsolva (eddig csak a régi MEO-diák bármelyikével).

## 120. TV: MEO-hibatábla (szervercsomag 1.4.46, 2026-12-09)

- Új TV-dia „MEO · hibatábla” (`meoBoard` beállítás, alapból be; `lib/meo-board.ts`, `MeoBoardSlide`): a hónap (üres hónap elején az előző) hibás darabjai, selejtsúly (SharePoint „SelejtSuly”, kg), érték (cikktörzs nettó ára × db), megfelelt %; a legutóbbi 6 hiba termékképpel, minősítéssel, hibával, valószínű gyártóval; személyes rangsor (db, kg, Ft), leggyakoribb hiba.
- Gyártó: a SharePoint-adatban nincs, ezért a gyártási adatokból (history + importok): a termék (TEST előtag nélkül egyeztetve) utolsó gyártása az ellenőrzés napján vagy az előtte lévő 7 napban; a gyártási sor kollégája, ennek hiányában a kar aznapi dolgozói (employee-history). Gyártási adat nélkül „nincs gyártási adat”, a darabszám a dián.
- A MEO-tétel új mezője: `scrapKg`.

## 119. MEO-szinkron javítása (szervercsomag 1.4.45, 2026-12-09)

- Az első letöltés lapozott listaolvasással (mezőkkel) történik, a változáskövetés kezdőpontja `delta?token=latest`; a delta-lapok mezők nélkül jönnek, ezért a korábbi tételenkénti lekérés helyett csak a későbbi néhány változást kérjük le egyenként.
- Nincs a kérés után futó háttérmunka (az összekötés utáni háttér-letöltés befagyott, és a „csak egy fut” zár minden további frissítést megállított); a kérés kivárja a frissítést, a beragadt futás 3 perc után eldobódik. Időkorlát a token-kérésen is; a MEO-nézet kiírja, ha az első letöltés még tart.
- Adatjavítás (élő, mentéssel): 14 „TEST …” cikkszám nélküli terméktétel összevonva a SharePointban azonos nevű, cikkszámos párjával (hiányzó gyártási adatok átvéve, öntésterv 18 tétele átállítva); CS-650/850 spoiler cikkszáma pótolva (302040003).

## 118. MEO a SharePoint-listákból, TV-s műszakbeosztás szűrése (szervercsomag 1.4.44, 2026-12-09)

- A MEO forrása a SharePoint „Minőségirányítás – Dabas” webhely két listája: **JavSelAzonosito** (gyártott termékek ellenőrzése) és **UtomunkaEsJavitas** (utómunka és javítás); a termékneveket a „felkesz-kesz termeknev es cikkszam” keresőlista adja (Title = cikkszám, field_0 = megnevezés).
- Összekötés eszközkóddal (Minőségügy → MEO-ellenőrzés → „SharePoint összekötése”): a felhasználó a Microsoft oldalán lép be, a szerver csak a frissítő tokent tárolja (`sp_meta`). A Microsoft saját nyilvános kliensét használja (Microsoft Graph Command Line Tools), külön alkalmazás-regisztráció nem kell. Csak olvas (Sites.Read.All).
- Frissítés: olvasáskor, ha az adat 20 mp-nél régebbi, a szerver csak a változásokat kéri le (Graph delta), és az `sp_items` táblába menti (`lib/sp-meo.ts`). A TV 30 mp-enként frissít.
- A JavSelAzonosito-sorok a meglévő MEO-tétel alakjára képezve (`lib/sp-meo-map.ts`), így a TV MEO-diái, a havi kimutatás, az áttekintés kártyája és a termékkarton változatlan számítással működik. A számlálósor és a „Nem ellenőrzött” kimarad; az „Értékcsökkent” a javítandók között.
- Új MEO-nézet (`app/meo-desk.tsx`): összekötés állapota, időszak, keresés, összesítő, a két lista táblázata. A TV MEO-diáin és a kimutatásban utómunka-összesítő (darab, munkaidő, eredmény).
- A PDA-n a MEO-ellenőrzés, az utómunka- és a selejtgyűjtő csempe kikerült (a SharePoint-listák váltják ki). A régi tételek az adatbázisban maradnak.
- TV: a „Ne jelenjen meg a TV-n” jelölésű kollégák a TV-s műszakbeosztásban sem szerepelnek (nem csak a szabadságuk).

## 117. Üzemi TV: személyes adatok elrejtése kollégánként (szervercsomag 1.4.43, 2026-12-09)

- Kolléga adatlapján új jelölőnégyzet (`tvHidden`): bejelölve a születésnapja, évfordulója, új-kolléga köszöntése és szabadsága (a műszakbeosztás „Szabadság” cellája) nem kerül a TV-re.
- A szűrés a szerveren (`app/api/tv/route.ts`) történik, az adat nem jut el a TV-hez.

## 116. PDA-gyűjtő, korrekció, leltár, termékkarton, tárhely-matrica, műszakcsempék (szervercsomag 1.4.42, 2026-12-09)
- **PDA-gyűjtő (Betárolás, Áttárolás, Kiadás, Felhasználás, Selejt, Visszatárolás):**
  - Felül a beolvasó mező, alatta a raktárválasztó.
  - Betárolásnál és áttárolásnál az alapértelmezett cél a Késztermékraktár (`KESZ`).
  - Soronként termékkép, kis darabszámmező (a `.fx-row .fx-input` `flex: 1` szabálya eddig felülírta a szélességet). A raklap/sarzs mező a sor alatt van, nem kötelező.
  - Nincs Összesítés és második jóváhagyás: a Jóváhagyás gomb azonnal könyvel.
- **Betárolás:** csak szabad betárolás. A Várt beérkezés és az Úton fül megszűnt. Az „Indítás, átvétel később” áttárolás is megszűnt. A már úton lévő áru átvétele link addig látszik, amíg van ilyen.
- **Készletkorrekció:** két fül.
  - Egyesével: beolvasás.
  - Teljes raktár: egy raktár minden tétele képpel, ±.
  - A nyilvántartott darabszám nagy betűvel látszik.
- **Leltár (gép):**
  - Új leltár nyitható raktárra vagy tárhelyre.
  - A nem jóváhagyott leltár törölhető (`count-delete`, jóváhagyó szerepkör). A jóváhagyott, könyvelt leltár nem törölhető.
  - A PDA Leltár menüje 10 másodpercenként frissül.
- **Termékkészlet (gép):**
  - Rövidebb sorok több oszlopban, Lista/Rács váltó; a rács nagy képet mutat.
  - Kattintásra termékkarton (`app/stock-product-card.tsx`): Excel-készlet, PDA-készlet raktáranként és tárhelyenként, minden raktári mozgás, MEO-ellenőrzések, öntésterv (mától, nem kész) és nyitott rendelések.
  - A 2xxx és a 3xxx cikkszámpár együtt számít, a név ékezettől függetlenül.
- **Alapanyag:** a „Készlet anyagonként” grafikon és a „Megjelenített alapanyagok” lista összecsukható. A listán „0 készletűek elrejtése” kapcsoló. A böngésző megjegyzi.
- **Szerszámok › Tárhelyek: matricanyomtatás** (`app/location-labels.ts`):
  - 90 × 25 mm-es címke, Code 128 vonalkód a tárhely kódjával.
  - Tárhelyenként külön matrica a vonalkódnak és a névnek, vagy egy matricán mindkettő.
  - Több tárhely kijelölhető (Mind / Egyik sem / kattintás).
  - A nyomtató a böngésző nyomtatási ablakában választható.
- **Műszakvezetés › Napi áttekintés:** területenként kártya, kollégánként csempe.
  - Színes állapotjelzés: jelen, késett, beteg/hiányzott, nincs rögzítve.
  - Külön címke a védőeszköznek, a gépindítónak és az átadónak.
  - Jelenlét-számláló, műszakátadás-jelvény, üres műszaknál „Nincs adat”.
- Tesztek: `test-tool-storage` (a vonalkód visszaolvasható, a matrica-HTML helyes). tsc hibátlan, build sikeres.

## 115. PDA-keresés: minden tétel, szórészre (szervercsomag 1.4.41, 2026-12-08)
- **Hiba:** a Készletlekérdezésben külön olvasó- és szűrőmező volt, és csak a raktárhelyes (WMS) készletben keresett; a készlet-Excelben szereplő tételek (pl. DN400X1500) és a nulla készletűek nem jöttek fel.
- **Egy kereső (`searchMatch`):** a beírt szavak mind szerepeljenek, sorrendtől, ékezettől, kis/nagybetűtől, szóköztől és írásjeltől függetlenül („dn400x1500”, „dn 400 1500”, „tiszt akna”). Használja: Raktár PDA minden művelete, Készletlekérdezés, MEO termékmező, MEO-gyűjtők keresője, a mező alatti javaslatlisták (öntőszerszám, műszakvezetés).
- **Készletlekérdezés:** egy mező (olvasó + kamera + beírás). Találat a raktárhelyes készletből és minden termékből (törzsadat + készlet-Excel), a nulla készletűekkel együtt; ezeknél „Nincs raktárhelyen nyilvántartva · készlet (Excel): N db”.
- **Raktári műveletek:** a törzsadat / Excel tételei minden műveletnél listázódnak; ha nincs a forráskészletben, a PDA ezt kiírja.
- `GET /api/wms?view=meta`: a termékek mellett a készlet-Excel mennyisége (`stock`); `GET /api/field/meta`: a készlet-Excel törzsadatban nem szereplő cikkei is. Teszt: `test-field` (keresési esetek).

## 114. PDA-keresés egy mezőből (szervercsomag 1.4.40, 2026-12-08)
- **Hiba:** a Raktár PDA kereső „Kézi keresés” nélkül csak pontos egyezést keresett (pl. „Boschung” → nincs találat), a kézi módot külön be kellett kapcsolni.
- **Raktár PDA (minden művelet):** egy mező a vonalkódnak és a beírt cikkszámnak / névnek / raklapnak. Beírás közben azonnal listáz (ékezet- és kisbetűfüggetlen részleges egyezés, a pontos elöl); Enter: egyetlen találatnál magától választ. A „Kézi keresés” kapcsoló és a „Keresés” gomb megszűnt. A kézi olvasót a gépelés sebességéből ismeri fel; a lassan beírt tétel a mozgáson továbbra is „kézi” jelölést kap. Beolvasott kódnál csak pontos egyezés választódik magától.
- **MEO ellenőrzés:** a külön „Keresés terméknévre” mező megszűnt; a termékmező név- és cikkszámrészre is listáz, Enter egyetlen találatnál kiválaszt.
- **Öntőszerszám létrehozása:** a cikkszám mezőbe név vagy cikkszámrész is írható, ha egyetlen termékre illik.
- Szerver: `GET /api/wms?view=lookup` mindig részleges, normalizált keresés (`normText`); a `manual` paraméter már nem kell. Teszt: `test-wms` kiegészítve.

## 113. Tárhelykód csarnok–rendszer–oszlop–polc szerint (szervercsomag 1.4.39, 2026-12-08)
- **Szerszámok › Tárhelyek › Tárhelyek felvétele:** az „Előtag / Tól / Ig” helyett Csarnok, Raktárrendszer, Oszlop tól–ig, Polc tól–ig mező. A kód `<csarnok><rendszer>-<oszlop>-<polc>`, kétjegyű számokkal, pl. 2A-01-01, 2A-01-02 … (`shelfCodes`). Egyszerre legfeljebb 500 tárhely; a meglévő tárhelyek nem változnak.
- Teszt: `test-tool-storage` kiegészítve. Helyi szerveren kipróbálva (2A-01-01 … 2A-01-05 létrejött).

## 112. Önfrissítés induláskori hibájának javítása (szervercsomag 1.4.38, 2026-12-08)
- **Hiba (1.4.37):** az önfrissítés-figyelő egy változót a deklarálása előtt használt (`signed`), ezért induláskor kivételt dobott. A szerver ezt megelőzően „sikeresen indultnak” jelölte magát (`markStarted`), így az indító nem tért vissza a kép változatára: a konténer újraindulási körbe került, és távolról sem volt frissíthető.
- **Javítás:** a változó a használat előtt kap értéket; a figyelő hibája csak naplóbejegyzés, nem állítja le a szervert; a `markStarted` a figyelő indítása után fut. Új teszt: `10_Szerver/scripts/test-self-update.cjs`.
- **Helyreállítás:** a hibás 1.4.37 nem tud önfrissülni, ezért az 1.4.38-at Portainerben, képújraépítéssel kell feltenni.
- **Új szervercím (2026-12-08):** a szerver mostantól `192.168.11.14` (korábban .141). Átírva: leírások (`10_Szerver/OLVASS_EL.md`, `TAILSCALE.md`, `CLOUDFLARE_ALAGUT.md`, `docker-compose.yml`, `portainer-stack.yml`), `mentes-letoltese.ps1`, `tailscale-serve.json`, megjegyzések. A programban nincs beégetett cím; a HTTPS-tanúsítvány az új címet magától felveszi. A fenti, korábbi bejegyzések a régi címet őrzik.

## 111. Mélyátnézés javításai: biztonság, adatvédelem, stabilitás (szervercsomag 1.4.37, 2026-12-08)
- **WMS jóváhagyás PIN-nel:** a hét jóváhagyói művelet (`requireApprover`) a szerepkör mellett érvényes műszakvezetői jegyet (`hd_lead` süti) is kér; hiányában 403 + `locked`, az asztali és a PDA-felület bekéri a PIN-t, majd egyszer újrapróbálja.
- **WMS mozgás-köteg atomi:** a `postMoves` egyetlen tranzakcióban ír, záró ellenőrző utasítással; hiánynál a teljes köteg visszagördül (a régi utólagos törlés helyett), a hibaüzenet megnevezi a hiányzó sort.
- **Feltöltési korlátok:** a fotó- és képfeltöltések (PDA-fotó, PDA-szerszám, terepi fotó, dolgozói fotó, TV-kép) streamelve, méretkorláttal olvassák a törzset (`readLimited`, `limitedForm`); a túl nagy kérés nem tölti fel a memóriát.
- **Fotó-gyorsítótár:** a `photoInUse` pozitív találatait megjegyzi (legfeljebb 20 000), nem olvassa újra az állapotot minden fotókérésnél.
- **Import „vékony nap” védelem:** többnapos termelési fájlban, ha egy napra a meglévő sorok felénél kevesebb jön, a meglévőket megtartja, csak az új (nem ismétlődő) sorokat adja hozzá, és az importüzenet jelzi.
- **Állapot:** a `readPayload` revízió szerint gyorsítótárazza az összefűzött részeket; az állapotméret-korlát 8 M helyett 32 M karakter (az importok napi ~56 k-val nőnek).
- **Offline PDA, javítás:** a 401 csak a háttérbeli újraküldést állítja meg (`queued`), az élő kérés újra a belépésre irányít (1.4.36-ban a WMS PDA nem dobott vissza a belépéshez).
- **Aláírt önfrissítés:** a frissítőcsomag mellé `.sig` (ed25519) kerül; a szerver csak érvényes aláírású csomagot telepít (az első aláírt csomag még aláírás nélkül települ). A titkos kulcs csak a kiadó gépen van.
- **Kimenő kapcsolat:** a köztes tanúsítványt a gyökerek alapján ellenőrzi, `rejectUnauthorized: true`.
- **Belépés (proxy):** 30 nap inaktivitás után a munkamenet lejár; jelszócsere után a régi munkamenetek törlődnek (felületről, parancssorból vagy beállításfájlból is); a hibás-jelszó számláló párhuzamos kéréssel sem kerülhető meg, plusz IP-független korlát (20 hiba / 5 perc); `X-Forwarded-For` csak a `HD_PROXY_IP`-ben megadott proxytól; a belépés utáni visszairányítás csak helyi útvonalra; `/api` kérés legfeljebb 25 MB, állapotmentés 40 MB (413).
- **Tesztek:** mind zöld (68 + 4 SKIP). `test-order-api`: a trend-pillanatkép dátum szerint keresve (a korábbi lépések mai dátummal mentenek); `test-period-reports`: a megszűnt 2025 előtti dátumtilalom esete kivéve; `test-production-preview`: a futtató Windows-útvonalon is a böngészős dekódoló helyettesítőjét tölti.

## 110. Szerszámcsere-kör lezárása, közös segédfüggvények, takarítás, tesztek (szervercsomag 1.4.36, 2026-12-08)
- **Karbantartói elutasítás** visszajut a Forma-előkészítésbe: a tervtétel `prepRejected` mezőt kap az indoklással, a listán piros „Karbantartás elutasította: …” felirat. Új előkészítési állapotnál (gépen vagy karbantartótól) törlődik.
- **Visszaírási hiba nem vész el:** a `writeBackPrep` / `hidePlanPrep` közös `patchPlan` ciklust használ, 3 ütközés után hibát dob; a `PATCH /api/field` válasza `warning` mezőt kap, a telefon felugró üzenetben jelzi („A feladat mentve, de a Forma-előkészítés nem frissült”).
- **MEO első darab:** a Forma-előkészítésből levett cserék kimaradnak (közös `activeToolChanges`, `toolChangeWindow` a `lib/preparation.ts`-ben; a karbantartói feladat, a MEO-lista és a statisztika ugyanazt használja).
- **Automatikus „Csere elvégezve”:** termelési import után (`confirmToolChanges`) a NormaX „Szerszámcsere” sora ugyanarra a napra, karra és termékre (`productKey`: TEST előtag, ékezet, írásjel nélkül) bejelöli a cserét. Csak bejelöl; az importüzenet jelzi a darabszámot. Régebbi napokra a következő importjukkor fut.
- **Statisztika-feliratok:** „Szerszámcsere a hónapban (terv szerint)” és „Szerszámcserék (tény, NormaX)”.
- **Közös segédfüggvények:** `budapestToday()` és UTC-déli `dateAdd()` a `lib/model.ts`-ben (29 fájl saját változata helyett); `lib/format.ts`: `MONTHS`, `MONTHS_SHORT` (egységesen „febr”), `num()`. A szerszámraktár Excel-fájlneve és a termékriport mai napja budapesti dátum (UTC helyett).
- **Műszakvezetői PIN:** beállított PIN cseréje vagy kikapcsolása csak a jelenlegi PIN megadásával (5 hibás próbálkozás után 5 perc szünet); a gépi PIN-beállításban új „Jelenlegi PIN-kód” mező. Eddig bármely belépett telefon kikapcsolhatta.
- **Offline PDA-sor:** lejárt belépés (401), túlterhelés (408/429) és szerverhiba (500) esetén a rögzített tétel és fotó a telefonon marad, később újraküldjük (azonosítóval, duplikálás nélkül); eddig ilyenkor elveszett.
- **Normák:** üres délutáni norma = a délelőtti (eddig üres délutáni norma mentődött).
- **Holt kód törölve:** Utómunka-tervező függvényei (`setAfterworkWorkday`, `afterworkFor`, `newAfterworkTask`, `saveAfterworkTask`, `removeAfterworkTask`) és tesztjük; „Terv igazítása” logika (`planActualMismatches`, `applyAlignProposals`); `components/connector-error.tsx`; `productionWorkbookInfo`. Az adat és a mentéskori ellenőrzés marad.
- **Tesztek:** a hook-gazdás futtatók Windows-útvonalon is működnek (casting-events, material-stock-card, profile-editor); `test-orders` esbuild-futtatóval; új futtató a `test-group-drag` és `test-machine-norm-form` tesztnek; a felületi szövegek és a TV szervezeti dia igazítva; a hiányzó régi mintafájlra épülő 4 teszt (backlog, management, manufacturing, report-insights) „SKIP” üzenettel lép ki. `test-plan-align` most a termékkulcsot, az öntési sort és a csere-visszaigazolást teszteli. Nyitott: `test-order-api` (rendelési trend 30≠20), `test-period-reports`, `test-production-preview`.

## 109. TV: lezárt szerszámcserék nélkül; legközelebbi születésnap, köszöntő, legrégebbi kollégák (szervercsomag 1.4.35, 2026-12-08)
- **Szerszámcserék dia** (`app/api/tv/route.ts`): a lezárt (Előkészítve + Csere elvégezve, `preparationFinished`) és a forma-előkészítési listáról levett (`prepHidden`) cserék nem kerülnek a TV-re.
- **Kollégáink dia** (`tvCelebrations`, `CelebrationSlide`): ha a következő 7 napban nincs születésnap, a legközelebbi (azonos napon mindenki) „N nap múlva” felirattal. A születésnap napján: „Boldog 37. születésnapot, Név!” (életkor csak teljes születési dátumnál). Új panel: a 6 legrégebbi kolléga az adatlapon megadott belépés alapján, „X év Y nap” (az utolsó évforduló óta; 02-29 → 03-01).
- Tesztek: `test-tv-field` kiegészítve (legközelebbi születésnap évfordulón át, régiség).

## 108. PDA Feladatlista › Áttárolásra vár: sorok nem csúsznak össze (szervercsomag 1.4.34, 2026-12-07)
- Keskeny kijelzőn a termékrész összenyomódott a célraktár és az „Átvitt” mező mellett. Most a termék (név, cikkszám, raktárak, ellenőrzött darab) teljes szélességű első sor, alatta a célraktár és a mennyiség (`field.css`: `.wms-agg .wms-agg-pick { flex: 1 1 100% }`, hosszú szöveg tördelése).

## 107. PDA: Napi feladataim a MEO alatt; javaslatlisták telefonon is (szervercsomag 1.4.33, 2026-12-07)
- **Napi feladataim** a főoldali külön csempe helyett a MEO feladatok csoport első menüpontja (vissza gomb a MEO-ra visz). A MEO csempe számlálója tartalmazza; a szerszámcserék első darabja (`toolchg`) a `daily`-ben már benne van, ezért a csoportban egyszer számít.
- **Legördülő javaslatok:** a `<datalist>` telefonon nem nyílt le, asztalon a lap szélére lógott. Helyette közös `app/suggest-input.tsx` (`SuggestInput`, `suggestionHits`): a mező alatt, a lap folyamában legfeljebb 8 koppintható találat, ékezet- és kisbetű-független, termékeknél cikkszámra is. Érintett: névváltás (👤), Műszakvezetés termékválasztó, Öntőszerszám létrehozása (cikkszám – koppintásra azonnal hozzáadja – és tárhely), raktári tárhelymező.
- **Beugró kolléga** (Műszakbeosztás és átadás): natív választólista, a kiválasztott kolléga azonnal a listába kerül; a már listázottak nem szerepelnek benne.
- Tesztek: `test-pda-tool` kiegészítve a szűrővel. tsc hibátlan.

## 106. PDA: egyesített „Műszakbeosztás és átadás”; asztali „Szabadságos beosztás” sor (szervercsomag 1.4.32, 2026-12-07)
- **PDA Műszakvezetés:** a külön Műszakbeosztás menü megszűnt (régi `l-roster` hivatkozás az egyesített nézetre visz). Gép/terület fülön csak az oda beosztott kollégák; mindenki más az összecsukott „Többi kolléga” listában. Kollégánként egy sor: név, műszak, alapból „Időben”; az „Eltérés ▾” nyitja a jelenlét-jelölőket és az áthelyezést.
- **Áthelyezés a PDA-ról** (`POST /api/lead` `op:'move'`, PIN-nel): a kolléga aznapi beosztása másik gépre/munkakörre (Ferry, Orex, RisingSun, Utómunka, Raktár, Karbantartás, Műszakvezető) és délelőtt/délután közé kerül, az első szabad sorba, `moved` jelöléssel; beosztás nélküli kolléga új „Beosztva” rekordot kap (beugró). Csapattagságot (`productionTeams`) nem módosít.
- **Alapértelmezett „Időben”:** lezárt műszakátadásnál az átadók közül akinek nincs jelenléte, „ontime” rekordot kap.
- **Asztali Műszakbeosztás:** a „Szabadságon / betegen ezen a héten” mező törölve (sötét témában olvashatatlan volt). Helyette a tábla alján „Szabadságos beosztás” sor: naponként a jóváhagyott szabadságon lévők zöld, a betegek sárga mezőben, automatikusan.
- Tesztek: `test-lead` kiegészítve (automatikus „Időben”, áthelyezés, beugró, hibás terület). tsc hibátlan.

## 105. Műszakbeosztás: szabadságon lévők, 1/2 műszak, utómunka; minőségügyi feladatlista, PDA Napi feladataim és szerszámcserék; Outlook e-mail-piszkozat; PDA öntőszerszám-felvitel (szervercsomag 1.4.31, 2026-12-07)
- **Műszakbeosztás – szabadságon lévők:** összecsukható mező a kiadási sáv alatt: a héten szabadságon / betegen lévők naponként (jóváhagyott kérelmek a Műszakvezetésből + a beosztásban így jelölt napok). Az automatikus tervezés őket aznapra nem osztja be (korábban zöld „Szabadság” csempeként helyet foglaltak).
- **Kézi mozgatás bármelyik pozícióba:** a munkakör már csak az automatikus tervezést köti (`shiftEligibility` munkakör-szabálya törölve; az „1 műszakos · csak délelőtt” és az „Iroda · csak délelőtt” megmaradt). A szerver sem utasítja el a más munkakörbe áthelyezést.
- **1 vagy 2 műszak** (heti választó, `shiftModes[hét]`): 1 műszaknál mindenki délelőtt. Aki a saját munkakörében nem fér el, az automatikus tervezés az **Utómunka** szakaszba teszi (szükség szerint új sorral; `overflow` a jelentésben). Irodai munkakör nem kerül utómunkára.
- **Minőségügy › Feladatok** (`state.qualityTasks`, `lib/quality-tasks.ts`, `app/quality-tasks-desk.tsx`): feladat, kinek, prioritás (színkód: sürgős piros, magas narancs, normál kék, alacsony szürke), határidő, megjegyzés; prioritás és kiosztás módosítható, kész/újranyitás, törlés. Alatta a szerszámcserék első darabjának ellenőrzése.
- **PDA „Napi feladataim”** (külön csempe a kezdőlapon) és **MEO › Szerszámcserék**: az öntéstervben jelölt cserék tegnaptól egy hétig, betervezett nap, első darab ideje a NormaX munkakezdési idejéből (`Actual.start`). A mai és korábbi, nem ellenőrzött első darab legelöl (legmagasabb prioritás), utána a saját és kiosztatlan feladatok. Készre jelentés megjegyzéssel: `POST /api/quality-tasks` (állapot-PUT-on át, napló). Csempeszámláló: `daily`, `toolchg`.
- **E-mail:** a szerveren nincs levélküldő beállítva (Resend kulcs hiányzott), ezért a kiadás nem küldött. Most beállítatlan küldőnél a kiadáskor letöltődik az **Outlook e-mail-piszkozat** (.eml, X-Unsent) a kijelölt címzettekkel és a PDF-fel; alapból minden mentett címzett ki van jelölve. Forma-előkészítés (szerszámcserék): új „E-mail (Outlook)” gomb a mentett címzettekkel (`/api/reports/preparation?format=eml`). Közös `emlDraft` a `lib/release-mail.ts`-ben.
- **PDA › Karbantartás › Öntőszerszámok létrehozása** (`lib/pda-tool.ts`, `/api/catalog/pda-tool`, `app/tool-pda.tsx`): 4 jegyű formaszám, egy vagy több késztermék-cikkszám (a termékek `toolIds`-éhez kapcsolva), kötelező fotó, tárhely (a szerszám-tárhelykezelés meglévő tárhelyei, kód vagy „Raktár · kód”), súly, megjegyzés. Meglévő formaszámnál kiegészít. Asztali: Szerszámtárolás › Öntőszerszám listában késztermékek és súly, szerkesztőben súly mező.
- Tesztek: új `test-quality-tasks`, `test-pda-tool`; `test-auto-shifts` és `test-hr-import` az új szabályokhoz igazítva. tsc hibátlan; a teljes készletben ugyanaz a 12 régi hiba.

## 104. PDA termékfotó a raktári készletlekérdezésből; képcsere csak a gépen engedélyezve (szervercsomag 1.4.30, 2026-12-03)
- **PDA (Raktár › Készletlekérdezés):** minden találati kártyán a termék képe és fotógomb (`capture="environment"`, a PDA kamerája). Készlet nélküli, de törzsadatban lévő cikkszámnál is megjelenik. A kép 1200 px-re, JPEG-be tömörítve megy fel (`prepareCatalogImage`).
- **Új útvonal `POST /api/catalog/pda-photo`** (multipart `file` + `sku`): kép nélküli cikknél a fotó azonnal a cikk fő képe lesz; meglévő képnél nem cserél, hanem jóváhagyásra váró javaslatot ír (`webSuggestion`, `source: 'pda'`). Ismeretlen cikkszám: 404. A mentés az állapot-PUT-on megy át (revízióvédelem, napló).
- **Gép (Termékek lista):** „Képcsere kérése a PDA-ról (ki, mikor)” sor; Elfogad = az új fotó lesz a fő kép (a régi csatolmány megmarad), Elutasít = a kérés törlődik. A PDA a `meta` `photoPending` jelzőjéből kiírja, hogy csere vár.
- Teszt: `test-wms` bővítve (ismeretlen cikk, első kép, csere-kérés). tsc hibátlan.

## 103. Öntéstervező: Kiadás gomb a terv felett; termékképek a meghajtókról (szervercsomag 1.4.29, 2026-12-03)
- **Kiadás gomb** a heti terv feletti sorban (Előző hét másolása előtt): ugyanazt a kiadást indítja, mint a fenti kiadási sáv (megerősítés, PDF, TV); az eredmény a fenti sávban látszik. `ReleasePanel` új `issueRef` propja, `app/page.tsx` `issuePlan`. Üres hétnél tiltva.
- **Termékképek (adatbetöltés, revízió 2277):** a 110 kép nélküli cikkből 56 kapott képet. Forrás főleg `T:\quality\Ellenőrzési dokumentációk\<cikknév>_<cikkszám>` (termékfotók), néhány HD-render/rajz az U: (`\\192.168.10.1\TERMEKEK`) és R: (`\\192.168.11.1\RAJZOK`) meghajtóról. Párosítás cikkszám, név vagy méretkód + szó szerint; címke-, képernyőkép-, öntőforma-, selejt- és reklamációs fotók kizárva, minden képet kézzel átnézve. 1600 px-re kicsinyítve (max 254 KB), EXIF-forgatással. Csak kép nélküli cikkhez csatolva. A neten nem volt egyező kép (saját/vevői cikkek; a tartalydepo.hu képeit a program már korábban betöltötte).
  - Előnézet és a kép nélkül maradt 54 cikk: `HD-Termelés/Kepkereses_2026-12-03/` (`kontakt-1..3.jpg`, `pick.tsv`, `nincskep.txt`). Betöltés előtti mentés: `HD-Termelés/Mentesek/rotatech-mentes-kepfeltoltes-elott-rev2276.json`.
- **Teszt:** tsc hibátlan, `test-releases` rendben.

## 102. Gyártandó = rendelt − Kész (rendelés-Excel Munka1), alapanyagrendelés PDF (szervercsomag 1.4.28, 2026-12-03)
- **Kész darab a rendelés-Excelből:** a Rendelések import (Adatimport, illetve a `rendelesek` mappa) a fájl Munka1 lapjáról a **Kész** oszlopot (megszámolt késztermék) is elmenti név szerint (`orders.ready`; üres Kész = 0). A Tervező igénylistájában ez a készlet (elsőbb a SharePoint-készletnél), így gyártandó = rendelt − kész; több kész = többlet, gyártandó 0. Azonos nevű, több cikkszámú tételeknél a Kész sorban oszlik el (a rendelt db-ig, a maradék az utolsóé). A Kell oszlopot ez nem használja. Kézi készletmódosítás továbbra is felülírja.
  - Csak az új verzió utáni rendelésimporttól él. 1.4.28 után a `rendelés 12.03.xls` újraimportálva (fájldátum frissítve), élőben 120 termék Kész-adata (revízió 2253).
  - Az öntéstervező jóváhagyott listája (Gyártási lista, Munka1 IGEN sorok) változatlanul a Kell oszlopot használja.
- **Alapanyagrendelés (PDF)** gomb (Terméklekérdezés → Alapanyag): külön ablakban nyomtatható jelentés („Mentés PDF-ként”). Színenként: rendelthez és gyártandóhoz kell kg, készlet kg, különbözet mindkettőhöz, rendelni kell kg; alatta színenként az alapanyagok készlete és a tételek (töltet, rendelt, kész, gyártandó db és kg); a töltet nélküli termékek listája. `app/material-order-print.ts`, `materialOrderReport` (lib/material-lookup.ts).
- Valós adaton (mentés 10:33 + `rendelés 12.03.xls`): 120 tételből 108 kapott Kész-adatot; Narancs: gyártandóhoz 2962 kg, készlet 2500 kg → rendelni 462 kg; Szürke: 105 kg, készlet 0. Minta: `HD-Termelés/Alapanyagrendeles_minta_2026-12-03.html`.
- **Teszt:** `test-product-lookup` bővítve (Munka1 Kész beolvasás, gyártandó, többlet, jelentés). tsc hibátlan. `test-manufacturing` a hiányzó `rendelés 11.12.xls` mintafájl miatt hibás (régi).

## 101. Alapanyag-lekérdezés: összecsukható rendelések és bontás (szervercsomag 1.4.27, 2026-12-03)
- Az Éves és havi bontás összecsukott blokkban („Éves és havi bontás”), kattintásra nyílik.
- Új összecsukott „**Rendelések**” blokk a csempék alatt: a kiválasztott színű töltettel rendelkező rendelt tételek (a Tervező igénylistája, termékenként). Három jelölő: **Rendelt**, **Készleten**, **Gyártandó** (rendelt − SharePoint-készlet); a bejelöltekhez db és kg oszlop (db × a termék kiválasztott színű töltete), alul összesen. Alapból csak a Rendelt. Készletadat nélkül „—”.
- `lib/material-lookup.ts`: `orderLines(state, színek)`; a töltet kg/db számítása közös (`colorKg`) az `orderNeed`-del.
- Valós adaton (mentés 2026-12-03 10:33): Narancs 4 tétel, rendelt 3290 kg; Szürke 4 tétel, 1430 kg (egyezik a csempével). A 2xxx-es Sószóró tételekhez a Tervező nem talál készletsort, ezért ott a készlet és a gyártandó „—”.
- **Teszt:** `test-product-lookup` bővítve (rendelt / készlet / gyártandó, töltet). tsc hibátlan. A felület helyben nem nézve (a helyi adatbázis üres).

## 100. Mentés másolata a megosztáson, helyi letöltés; töltet a porkiadásokból (szervercsomag 1.4.26, 2026-12-03)
- **Mentés a megosztásra:** a szerver minden mentés után (minden induláskor 2 perccel, utána naponta) a `\\192.168.11.141\hd-import\mentes` mappába másolja a `rotatech-mentes-*.json` mentéseket (az utolsó 30) és a teljes `adatok\adatbazis`, `adatok\kepek` mappát. Más mappa: `HD_MENTES_MAPPA` környezeti változó. Hiba esetén csak naplóz, a mentés maga megvan.
- **Helyi másolat:** `10_Szerver\mentes-letoltese.ps1` a megosztásról a OneDrive-os `HD-Termelés\Mentesek` mappába tölti (robocopy, csak az újabb). Visszaállítás új szerveren: `mentes\adatok` → `hd-import\atkoltozes\adatok`, vagy JSON-mentés visszatöltése. Leírás: `10_Szerver\OLVASS_EL.md` → Mentés.
- **Adatbetöltés (revízió 2251):** 99 termék töltete (szín + kg/töltés) a NormaX porkiadásaiból (2025–2026, munkalaponként egy töltés; elírt munkalapnevek összevonva), a fekete/natúr töltet mező is; 11 terméknél NormaX-cikkszám a `Törzsadat.xlsx`-ből (TEST-név → 2xxx, sima név → 3xxx). Kézzel megadott adat (4 Sószóró) nem íródott felül. Betöltés előtti mentés: `HD-Termelés\Mentesek\rotatech-mentes-import-elott-rev2250.json`. Lista: `HD-Termelés\Toltet_betoltes_vegleges.xlsx` (ismétlődő cikkek és bizonytalan cikkszámok külön lapon, nem módosítva).

## 99. Töltet színenként, rendelési igény és különbözet színenként (szervercsomag 1.4.26, 2026-12-03)
- Termékszerkesztő → Töltet: soronként csak **szín** (palettával) és **töltősúly kg/db**, alapanyagnév (fajta) nélkül. A korábban megadott alapanyag-cikkszám megmarad az adatban, de nem számít.
- Alapanyag-lekérdezés: az „Aktív rendelésekhez kell” **színenként** (a kiválasztott alapanyagok színe a megnevezésből): nyitott rendelési darab × a termék adott színű töltetsorainak kg-ja; töltetsor nélküli terméknél Feketére/Natúrra a régi fekete/natúr töltet mező. Egy függvény (`orderNeed(state, szín)`), a korábbi `colorNeed` és a fekete/natúr külön számítás megszűnt.
- Új „**Különbözet**” csempe színenként: a kiválasztott ilyen színű alapanyagok készlete − a rendelési igény; hiány pirossal, többlet zölddel.
- Színek: új „Antracit” (ANTHRACITE alappor), a „Citrom” Sárga.
- **Teszt:** `test-product-lookup` (színenkénti igény, régi mezős tartalék, töltetsor elsőbbsége, Antracit/Citrom). tsc hibátlan.

## 98. Termék gyártási adatai, színes alapanyag rendelési igénye (szervercsomag 1.4.25, 2026-12-03)
- Termékszerkesztő (Beállítások → Termékek, Terméklekérdezés → Szerkesztés): „**Kemencebeállítás**” (kemencében töltött idő, perc; hőfok, °C), a színsorok „**Töltet (szín, fajta, súly)**” néven (Fajta = alapanyag, Töltősúly kg/db), „**Szerszámcsere megjegyzés**” (magasítás, plusz súly). Mentés: `ovenMinutes`, `ovenTempC`, `toolChangeNote`; a szerver ellenőrzi, a cikkszám-táblázat újraimportja megtartja. A Terméklekérdezés adatlapján Kemence, Töltet (színek), Szerszámcsere sor.
- Alapanyag-lekérdezés: a színes alapanyagnál az „Aktív rendelésekhez kell” mostantól számol (`colorNeed`): nyitott rendelési darab × a termék töltetsorának kg-ja, ha a sor fajtája a kiválasztott alapanyag, vagy fajta nélkül a színe egyezik. A rendelésben a termék név szerint (pl. „AJG-SÓSZÓRÓ 125L”) keresve; minden méretnél külön kell megadni a töltetet. Kg nélküli sornál a doboz jelzi.
- **Teszt:** `test-product-lookup` bővítve (kemence- és szerszámcsere-mezők újraimportja, színes rendelési igény). tsc hibátlan. Helyben ellenőrizve a felületen (mentés nélkül).
- **Adatbetöltés (2026-12-03, 1.4.25 után):** a T: meghajtó forrásaiból 106 termék üres mezői kitöltve (élő katalógus, revízió 2249): súly 18, töltet 86 (Natúr + szín sorok; fekete/natúr töltet is), kemenceidő 61, hőfok 31. Források: `T:\Karbantartás\HD-Rota\0 VIR\MicroSoft\Törzsadat.xlsx` (2024-11-07; súly, natúr/szín kg), `T:\Pál István\Cikkszámok - beállítás.xlsx` (2022-09-19; töltet, össz idő), `T:\Erdős\Gépbeállítások.xlsx` (2021-11-12; 1. hőfok, Ferry °F → °C, név/méret szerint). Kézi adat nem íródott felül; 120 percnél hosszabb idő kihagyva (MGS-DC3: 420). Magasítás a forrásokban nincs. Előnézet: `HD-Termelés/Termekadat_import_elonezet.xlsx`.

## 97. Termék színei a szerkesztőkben (szervercsomag 1.4.24, 2026-12-03)
- A termék szerkesztésénél (Beállítások → Termékek, illetve Raktár → Terméklekérdezés → Szerkesztés) új „**Színek**” rész. Egy termékhez több színsor adható („+ Szín hozzáadása”), pl. a fekete termék natúr + fekete keverék.
- Soronként: **Szín** szövegesen, **Alapanyag** lenyíló listából (az alapanyag-exportok és a készletlista alapanyagai; a kiválasztott színűek elöl), **Súly (kg/db)**, és **színpaletta**. A palettán kattintva a szöveg kitöltődik („Narancs”), a szöveg begépelésekor (pl. „narancssárga”) a paletta jelölése követi. Üres színnél az alapanyag választása a színt is kitölti.
- Mentés: `catalog[].colors` (`{color, material?, kg?}`), a szerver ellenőrzi (legfeljebb 20 sor). A cikkszám-táblázat újraimportja a színeket megtartja. A Terméklekérdezés adatlapján „Színek” sor.
- **Teszt:** `test-product-lookup` bővítve (szín → paletta, újraimport megtartja a színeket). tsc hibátlan. Helyben ellenőrizve a felületen (mentés nélkül).

## 96. Automatikus frissítés az Adatimport és a Raktár fülön (szervercsomag 1.4.24, 2026-12-03)
- Hiba: a szerver mappás importja (pl. „Készlet 12.03.xlsx” a `keszlet` mappában) a szerveren rendben betöltődött, de a nyitott oldalon az Adatimport csempe a régi készletet (11.26) mutatta. Ok: a 30 mp-es változásfigyelés (`/api/state/revision`) csak a Tervező fülön futott.
- Javítás: a változásfigyelés az Adatimport és a Raktár fülön is fut, így a szerveren betöltött új lista újratöltés nélkül megjelenik. A szerkesztés közbeni védelem (fókuszban lévő mező, rejtett lap) változatlan.
- A készletimport logikája jó volt: a régebbi dátumú fájl (név szerint) nem írja felül a frissebbet, a legfrissebb marad.
- **Teszt:** tsc hibátlan, `test-product-lookup` rendben. Helyben ellenőrizve: Adatimport fülön lefut a revízió-lekérés.

## 95. Alapanyag-lekérdezés: készlet (szervercsomag 1.4.23, 2026-12-03)
- Új „**Készleten**” doboz a kiválasztott alapanyagok készletével (kg), a készletlista dátumával. Forrás: az Alapanyag menü készletlistája (`currentInventory`); t és g kg-ra váltva, más egységnél nincs összeg. Ha valamelyik kiválasztott nincs a készletlistában, a doboz jelzi.
- Több alapanyagnál az összesítő táblázatban „Készlet kg” oszlop.
- A választható alapanyagok közé a készletlista alapanyagai is bekerülnek (akkor is, ha még nincs felhasználási adatuk).
- **Teszt:** `test-product-lookup` bővítve (készlet, egységváltás). A tsc hibátlan. Helyben ellenőrizve ideiglenes adattal (utána törölve).

## 94. Terméklekérdezés: több tétel egyszerre, alapanyag-színpaletta (szervercsomag 1.4.22, 2026-12-03)
- **Termék:** több termék is kiválasztható (a találatra kattintás hozzáadja vagy elveszi). A kiválasztottak címkeként látszanak (× = eltávolítás, „Mind törlése”). Mindegyik termék saját kártyán, egymás alatt; nyomtatáskor egy lapon egy termék.
- **Alapanyag:** több alapanyag egyszerre. A felhasználás összesen, alapanyagonkénti összesítő táblázat, az éves és havi táblában alapanyagonként egy oszlop és összesen. A rendelési igény a kiválasztott fekete és natúr alapanyagokhoz külön dobozban.
- **Színpaletta:** az alapanyagok szín szerint (a megnevezésből: Fekete, Natúr, Narancs, Sárga, Zöld, Kék, Szürke, Piros, Barna, Gránit, Fehér). Egy színre kattintva az összes ilyen színű alapanyag bekerül (újra kattintva kikerül). A találatoknál, címkéken és oszlopfejeken színes pötty.
- **Teszt:** `test-product-lookup`, tsc hibátlan. Helyben ellenőrizve ideiglenes tesztadattal (utána törölve).

## 93. Terméklekérdezés · Alapanyag (szervercsomag 1.4.21, 2026-12-03)
- A Terméklekérdezés fején **Termék / Alapanyag** váltó.
- **Alapanyag:** keresés név vagy cikkszám szerint a betöltött alapanyag-exportokban. **Időszak-szűrő** (kezdet, vége; alapból az év eleje – ma).
- Felhasználás az időszakban összesen, **éves** és **havi** bontásban (kg). Forrás: az Alapanyag menü exportjai (`mergeMaterials`, egy napra a legfrissebb export számít).
- **Aktív rendelésekhez kell:** a nyitott rendelési mennyiség × a termék fekete, illetve natúr töltete (kg/db). A termék a cikkszám, a 2xxx/3xxx pár vagy a név szerint keresve. Az alapanyag a megnevezése alapján fekete („Black”) vagy natúr („Natural”). A termékeknél nincs színre bontott töltet, ezért az igény az összes fekete, illetve natúr alapanyagra együtt szól; színes alapanyagnál nincs adat. A töltet nélküli termékek listája lenyitható.
- **Tailscale:** a `hd-tailscale` konténer 2026-12-02 15:51 óta nem éri el a Tailscale szervereit. Az újraindítás nem segített, a szerver gépről (192.168.11.141) nincs kimenő internet (a Portainer sem éri el a GitHubot). Az irodai gépről a Tailscale szerverei elérhetők. A hibakeresési sor bekerült a `10_Szerver/TAILSCALE.md`-be.
- **Teszt:** `test-product-lookup` bővítve (felhasználás, összefésülés, fekete/natúr, rendelési igény). A tsc hibátlan. Helyben ellenőrizve ideiglenes tesztadattal (utána törölve).

## 92. Raktár · Terméklekérdezés (szervercsomag 1.4.20, 2026-12-03)
- **Új menüpont** a Raktár alatt. Keresés név vagy cikkszám szerint a termékkatalógusban. Egy lapon egy termék látszik, nagy képpel.
- **Adatok:** cikkszám, súly (kg/db), fekete/natúr töltet, megjegyzés, összes leöntött darab és utolsó öntés napja.
- **Öntőkarok:** karonként a leöntött darab, csökkenő sorrendben.
- **Éves és havi bontás:** leöntött darab és alapanyag kg. A kg becslés: darab × a termék súlya (ha nincs súly: a fekete + natúr töltet; ha az sincs: „—”).
- **Forrás:** a leöntött darab a NormaX termelési előzményből („Szerszám szerelés” sorok, 2025-től) és a napi importokból jön, új végpont: `GET /api/reports/product?name=&sku=`. A termék egyezése név vagy cikkszám szerint (a TEST előtag nem számít; `lib/product-lookup.ts`).
- **Szerkesztés:** név, cikkszám, súlyok, megjegyzés; **fénykép feltöltése** (a katalógus képe, ugyanaz, mint a Termékek menüben). A csak névvel ismert termék mentéskor bekerül a katalógusba.
- Eladási (kiszállítási) előzmény nincs a programban, ezért a „fogyott” a leöntött darab.
- **Teszt:** új `test-product-lookup`. A tsc hibátlan. Helyben ellenőrizve (keresés, statisztika, szerkesztés, képfeltöltés; a tesztterméket utána töröltem).

## 91. Utómunka-kép: megrendelő oszlop (szervercsomag 1.4.19, 2026-12-02)
- A vágólapra tett képen a Munkalap neve és a Darab között **Megrendelő** oszlop is van (hiányzó megrendelőnél „—”).
- **Teszt:** `test-today-overview` hibátlan, a tsc hibátlan. Helyben ellenőrizve (a kép tartalma).

## 90. Utómunka · Készremunkálás: kép a vágólapra, alapból a tegnapi nap (szervercsomag 1.4.18, 2026-12-02)
- **Fényképező gomb** a napválasztó mellett. A választott nap kimutatását (cím a nappal, összesen, soronként alkalmazott, munkalap neve, darab) PNG-képként a vágólapra teszi. Teamsbe Ctrl+V-vel beilleszthető.
- Ha a böngésző nem engedi a vágólapot (pl. nem HTTPS-en nyitott oldal), a kép `utomunka-<nap>.png` néven letöltődik.
- A kártya alapból a **tegnapi** napot mutatja.
- **Teszt:** `test-today-overview` hibátlan, a tsc hibátlan. Helyben ellenőrizve (a kép tartalma és a gomb).

## 89. Utómunka · Készremunkálás: megrendelő a NormaX „Megrendelő” oszlopából (szervercsomag 1.4.17, 2026-12-02)
- **Forrás:** a termelési import (NormaX export) „Megrendelő” oszlopát az utómunka-sorokon eltároljuk (`Actual.customer`, max. 200 karakter). Az oszlop-leképezéses importban nem kötelező „Megrendelő” mező lett.
- A régi, terméknév szerinti megrendelő-keresés (`lib/afterwork-customers.ts`) megszűnt. Az egy termékhez sok megrendelőt adott.
- **Kártya (Áttekintés):** a választott nap készremunkálás-sorai: Alkalmazott (fényképpel és névvel), Munkalap neve, Megrendelő, Beírt darabszám. A 0 darabos sorok kimaradnak. A napi és havi összesítő sor maradt.
- **Régi napok:** a korábban importált napoknál a megrendelő „—”, amíg a nap fájlját újra nem importálják.
- **Teszt:** `test-today-overview` (összesítés és parseExport megrendelő, ékezetjavítás Õ/Û). A tsc hibátlan. Helyben ellenőrizve.

## 88. Utómunka · Készremunkálás tömör táblázata, megrendelő külön oszlopban (szervercsomag 1.4.16, 2026-12-02)
- **Hiba volt a 87. pontban:** egy termék minden olyan megrendelőnél külön sorként jelent meg, aki valaha rendelte (pl. az 1M3 tartály 7 megrendelőnél 2-2 db-bal). Ezért az összeg többszörösnek látszott.
- **Most:** soronként egy kolléga és egy termék (kolléga fényképpel, termék, megrendelő, napon, hónapban). Az összeg pontos.
- **Megrendelő oszlop:** legfeljebb két megrendelő látszik, a többi „+N” alakban. A teljes lista az egér alatt jelenik meg. Ha nincs egyezés: „Megrendelő nem azonosítható”.
- A külön kollégacsempék kikerültek. A napválasztó és a napi / havi összesítő sor maradt.
- **Teszt:** `test-today-overview` frissítve. A tsc hibátlan. Helyben ellenőrizve.

## 87. Utómunka · Készremunkálás: megrendelőnként, fényképpel, napválasztóval (szervercsomag 1.4.15, 2026-12-02)
- **Napválasztó:** ‹ › és dátum, „Ma”, valamint „Utolsó rögzített nap” gomb. A választott nap darabszáma mellett a hónap elejétől a napig összesített darab is látszik.
- **Kollégák fényképpel:** kollégánként a napon és a hónapban a napig készremunkált darab.
- **Megrendelő szerinti bontás:** megrendelőnként a termékek, a kollégák (fényképpel), a napi és a havi darab.
  - Több megrendelős terméknél a termék mindegyik megrendelőnél szerepel.
  - Az ismeretlen megrendelőjű tételek a „Megrendelő nem azonosítható” csoportba kerülnek, a lista végén.
- **Honnan jön a megrendelő:** `lib/afterwork-customers.ts` (`productCustomers`). Terméknév szerint keres a rendelési sorokban (`manufacturing.orders`, Beérkezett megrendelések import) és a gyártási igényekben (a forrássoraik megrendelői). A „FÉLKÉSZ” előtag nélkül is egyeztet.
  - A `/api/reports/afterwork` új `customers` mezőben adja.
- **Teszt:** `test-today-overview` kiegészítve (napi és havi összesítés, megrendelőnkénti bontás, név szerinti egyeztetés FÉLKÉSZ előtaggal). A tsc, a `test-afterwork-plan` és a `test-excel-afterwork` zöld.
- Helyben november 24-ével ellenőrizve. A helyi másolatban nincs rendelési import, ezért ott minden tétel „nem azonosítható”. Élesben kell megnézni, hány termékhez talál megrendelőt.

## 86. Áttekintés: ki dolgozik ma (fényképpel), készremunkálás kollégánként, raktáros páros ki a csapatteljesítményből (szervercsomag 1.4.14, 2026-12-02)
- **Ki dolgozik ma** (`app/today-staff.tsx`, az „Üzem ma” alatt, alapból nyitva):
  - fényképes csempék műszakonként, azon belül gépenként és munkaterületenként (Műszakvezető, Ferry, Orex, RisingSun, Raktár, Karbantartás, Utómunka, Iroda);
  - külön keretben a Szabadságon, a Betegállományban és a „Nem jött be (PDA)” kollégák;
  - a műszakvezető PDA-n rögzített jelenléte felülírja a beosztást: a beteg a Betegállományba, a „nem jött be” a külön csoportba kerül, a későnél a csempén „késett N p” látszik;
  - percenként frissül; a helyőrző nevek (pl. NEM INDUL) nem jelennek meg.
- **Utómunka · Készremunkálás** (`app/finishing-overview.tsx`):
  - a termelési importból a „Dabas-készremunkálás” és a „Készremunkálás-műanyag” fázis (egy néven: Készremunkálás);
  - kollégánként az utolsó rögzített napon és a hónapban készremunkált darab, termékenként;
  - forrás: `/api/reports/afterwork`.
- **Csapatteljesítmény:** kimarad az a páros, amelynek minden tagjához van megadva munkakör, és egyik sem gépkezelő. Ilyen például a raktáros Bernula Tamás és Fazakas Mihály. A szabály a `teamScores`-ban van (`machineTeam`), így a kimutatás és a TV-rangsor is ugyanígy számol. A páros sorai a „csapathoz nem rendelhető” termelésbe kerülnek. Ha egy tagnak nincs munkaköre, a páros benne marad.
- **Teszt:** új `test-today-overview` (beosztás és PDA-jelenlét, készremunkálás kollégánként és termékenként, raktáros páros). A tsc hibátlan. Helyben ellenőrizve ideiglenes beosztással és egy „nem jött be” jelenléttel. A beosztást utána töröltem, a jelenléti rekord a helyi másolatban maradt, mert a jelenlét nem törölhető.

## 85. Áttekintés: csapatteljesítmény a napi normához képest (szervercsomag 1.4.13, 2026-12-02)
- **Kikerült az Áttekintésből** három csempe: a Termelési diagramok, a Szerszámcserék és a Gépenkénti részletek. A Kimutatások fület ez nem érinti.
- **Új „Csapatteljesítmény” csempe** (`app/team-norm-overview.tsx`, alapból nyitva). Két összesítést mutat a kemencébe küldött karról a normához képest: a havi lemaradást vagy előnyt, és az utolsó rögzített napét, karban és %-ban.
- Csapatonként táblázat: utolsó nap és hónap (kar / norma), napi és havi eltérés, teljesítés %. A legnagyobb havi lemaradás áll elöl.
- A számítás ugyanaz, mint a Csapatteljesítmény kimutatásé (`/api/reports/teams`, `teamScores`): a páros műszakja szerinti DE / DU gépnorma, a kézi napi cél elsőbbséggel. Az összesítésbe csak az ismert normájú, termelő csapatok számítanak.
- **Teszt:** új `test-team-norm-overview` (havi és napi összesítés, a norma nélküli csapat kimarad, sorrend). A tsc hibátlan. A `test-dashboard-refresh` a régóta hibás tesztek között van (TV-dia darabszám), ehhez a változáshoz nem kapcsolódik.
- Helyben megjelenítve. A helyi másolatban nincs csapat, ezért a valós számokat élesben kell megnézni.

## 84. Iroda csak délelőtt; PDA átadó-kijelölés névvel, műszak és gép szerint; dátumnyilak (szervercsomag 1.4.12, 2026-12-02)
- **Műszakbeosztás, Iroda és vezetés:** csak délelőtti helyek vannak. A délutáni sor nem jelenik meg, „+ Hely” gomb sincs hozzá. Az automatikus beosztás az irodai munkakörűeket délelőttre teszi. Kézzel sem tehető irodista délutánra („Iroda · csak délelőtt”). A meglévő délutáni irodai bejegyzések nem vesznek el, továbbra is látszanak. Kód: `morningOnly` és `shiftRowsFor` (`lib/shift-planning.ts`), `shiftEligibility`, `auto-shifts`.
- **PDA műszakátadás, átadó kijelölése:**
  - nincs csapatnézet;
  - csak névcsempék, a műszakvezető egyesével jelöli ki a kollégákat;
  - elöl a választott műszak beosztottjai gépenként (Ferry, Orex, RisingSun, Utómunka), a kiválasztott terület az első; délelőtt a délelőttösök, délután a délutánosok;
  - a beosztásban nem szereplő, de kijelölt kolléga külön sorban látszik;
  - az összes többi kolléga a „▾ Többi kolléga” lenyitható részben van, alapból rejtve.
- **PDA dátumválasztó:** ◀ és ▶ nyíl lapoz egy napot. A „Ma” gomb a „Nem a mai nap” sorba került („vissza a mai napra”), így mobilon nem lóg ki.
- **Teszt:** `test-shift-planning` kiegészítve (az Irodának nincs délutáni helye). A tsc és a műszak-, beosztás- és műszakvezetés-tesztek zöldek. Helyben, mobilméretben ellenőrizve, ideiglenes teszt-beosztással, amelyet utána töröltem.

## 83. PDA Műszakvezetés: „Szabadságok” csempe (szervercsomag 1.4.11, 2026-12-02)
- **Új csempe** a PDA Műszakvezetés menüben (`#l-absence`): a gépi Szabadság és betegállomány naptárban rögzített napok kollégánként. Látszik a keret, a felhasznált, a maradt nap és a betegnapok a betegkerethez képest.
- **Szűrők:** év (‹ ›), éves nézet vagy egy hónap, egy kolléga vagy mindenki. Egy kollégára szűrve a szabadság- és betegnapok dátumlistája is megjelenik.
- Felhasznált: az év elejétől az időszak végéig rögzített, munkanapra eső szabadnapok (jóváhagyott szakaszok és a beosztás „Szabadság” napjai). Maradt: a keret mínusz az egész évre rögzített napok (mint a gépi naptárban).
- **API:** a `view=absences` válasza új `shiftDays` mezőt kapott: az év „Szabadság” és „Beteg” beosztásai. A gépi naptár ezt nem használja.
- tsc hibátlan, `test-lead` zöld. Helyben, mobilméretben ellenőrizve (év, hónap, kolléga szűrő).

## 82. Havi összesítő a HR-nek: Outlook-gomb, maradék betegszabadság (szervercsomag 1.4.10, 2026-12-02)
- **„Küldés HR-nek (Outlook)” gomb** a Műszakvezetés havi összesítője mellett: letölti a hónap PDF-ét (`/api/lead/report?download=1&month=…`), majd új levelet nyit a HR kolléga címére kitöltött tárggyal és szöveggel. A PDF-et a Letöltések mappából kézzel kell csatolni (a böngésző nem tud mellékletet tenni).
- **HR e-mail cím:** Műszakvezetés → Beállítások (a korábbi „PIN-kód” fül) → „Havi összesítő a HR-nek”. Tárolás: `lead_meta` `hr-email`; új `hr-email` művelet, ellenőrzött formátum. Cím nélkül a gomb tiltott.
- **PDF:** új oszlop „Maradék betegszabadság” (a betegkeretből a hónap végéig megmaradt nap; `MonthRow.sickLeft`).
- **Teszt:** `test-lead` kiegészítve (maradék betegszabadság, HR-cím mentése, hibás cím tiltva, törlés). A tsc hibátlan.
- Helyben ellenőrizve: Beállítások fül, cím mentése, gomb engedélyezése, a PDF letöltésként jön. Az Outlook megnyitását nem próbáltam ki.

## 81. PDA műszakátadás egyszerűsítése (szervercsomag 1.4.10, 2026-12-02)
- **Átvevő blokk kivéve.** Csak az átadó műszak kollégái jelölhetők (a beosztásból előtöltve). Az átvevőt a műszakvezető a következő műszak saját átadásánál jelöli, a Délelőtt/Délután váltással. A régi, átvevővel mentett átadásoknál az előzményben még látszik. A gépi Napi áttekintésből az Átvevő oszlop kikerült.
- **Ellenőrzőlista bővítve, összevonva** (`handoverItems`, `lib/lead.ts`):
  - Összevonva: „Rend, tisztaság; hulladék és sorja összegyűjtve”.
  - Új munkavédelmi pontok: egyéni védőeszközök megvannak, épek (kesztyű, védőszemüveg, hallásvédő, cipő); tűzoltó készülék, elsősegélydoboz hozzáférhető; elektromos kábelek, hosszabbítók épek, nincs csöpögés, kiömlés.
  - Gépeknél: védőburkolatok, vészleállítók, kerítés ajtók rendben; gázellátás, égők rendben, nincs gázszag.
  - Gépeknél 10, Utómunkán 8 pont.
- **Nincs „lezárva” jelölőnégyzet:** a „Rögzítés és lezárás” gomb lezárja az átadást. Mentett átadásnál a gomb „Módosítás mentése”.
- **Mentés után ugrik:** délelőtt után ugyanarra a napra délutánra, délután után a következő beosztott nap délelőttjére (beosztás nélkül a következő naptári napra). Felül zöld visszajelzés: mi lett rögzítve, mi következik.
- A mentett átadás a napra és műszakra visszalépve a mentett adatokkal töltődik be és módosítható.
- tsc hibátlan, `test-lead` hibátlan. Helyben a PDA-n kipróbálva: délelőtt → délután → következő nap délelőtt, visszalépve a mentett adatok megvannak.

## 80. Műszakvezetés: Napi áttekintés (szervercsomag 1.4.9, 2026-12-02)
- **Új első fül a gépi Műszakvezetés menüben: „Napi áttekintés”** (`DayOverview`, `app/lead-desk.tsx`).
  - Egy nap választható (‹ › lapozás, dátummező, Ma).
  - Műszakonként (Délelőtt, Délután), azon belül csoportonként (Ferry, Orex, RisingSun, Utómunka) a kollégák: a műszakbeosztásból és a PDA-n rögzítettek.
  - Mellettük ✓ / ✗ jelölés: Jelen (késésnél a perc, betegnél „beteg”), Védőeszköz, Gépindító, Átadó, Átvevő, megjegyzés. – = nincs rögzítve.
  - A csoport fejlécében a műszakátadás állapota (✓ lezárva hiány nélkül, ✗ folyamatban vagy hiányos, „nincs”).
  - A többi fül (Teljesítés, Jelenlét stb.) és az időszakszűrő változatlan.
- tsc hibátlan, `test-lead` hibátlan. Helyben megnézve (2026-11-11 mintanap).

## 79. PDA műszakátadás: átadó és átvevő kollégák, mentett átadások; PIN a megváltoztatásáig (szervercsomag 1.4.9, 2026-12-02)
- **Átadó és átvevő** a PDA Műszakátadás csempén (`Handover.giver`, `Handover.taker`).
  - Új átadásnál a választott nap műszakbeosztásából automatikusan kijelölve. Átadó: a választott műszak a területen. Átvevő: délelőttnél aznap délután, délutánnál a következő beosztott nap (4 napon belül) délelőttje. A szabadságon és betegállományban lévők kimaradnak.
  - Sima csempés kijelölés: csapatcsempe (a gép termelési csapatai, egy érintéssel minden tag) és egyéni csempék.
  - Elöl a beosztottak és a terület munkaköre szerint ajánlott kollégák (pl. Ferry → Gépkezelő, Utómunka → Utómunkás), a többiek a „Többi kolléga” gomb alatt.
- **Mentett átadások:** a csempe alján az adott terület utolsó 60 napjának mentett átadásai (dátum, műszak, átadó, átvevő, hiányosságok, megjegyzés, ki mentette). Visszamenőleg, más napra lépve is látszanak; a mentett átadás a napra visszalépve a mentett adatokkal töltődik be.
  - Javítva: dátumváltáskor az űrlap már nem az előző nap adataival indul.
  - Új nézet: `/api/lead?view=handovers&area=…&until=…` (PIN-jegy kell).
- **PIN:** a PDA-n megadott PIN nem 12 óráig, hanem a PIN megváltoztatásáig érvényes az adott készüléken (vagy amíg ott a zárolás gombot meg nem nyomják). A böngészők a sütit legfeljebb 400 napig tartják meg; utána újra meg kell adni.
- **Teszt:** `test-lead` kiegészítve (hosszú lejáratú jegy, átadó/átvevő mentése, előzménylista, PIN nélkül zárt, következő nap beosztása). A tsc hibátlan.
- Helyben a PDA-n kipróbálva: automatikus kijelölés, mentés, visszalépés más napról.

## 78. Törvényi szabadságkeret, betegkeret, plusz szabadság, felugró választó (szervercsomag 1.4.8, 2026-12-02)
- **Keretszámítás** (`lib/leave-rules.ts`, Mt. 116–121., 126. §). Minden év január 1-jén újraindul; az előző évből nem visz át.
  - Alap 20 nap, plusz az életkor szerinti pótszabadság a betöltés évében: 25 → +1, 28 → +2, 31 → +3, 33 → +4, 35 → +5, 37 → +6, 39 → +7, 41 → +8, 43 → +9, 45 → +10.
  - Fiatal munkavállaló (a 18. év betöltésének évéig): +5.
  - Gyermek (16 év alatt): 1 → +2, 2 → +4, több → +7; fogyatékos gyermekenként +2. Ha a gyermekszám nincs megadva, a HR-tábla „Pótszabadság gyermek után” értéke számít.
  - **Belépés évében időarányos** (a belépés napjától az év végéig); a fél nap vagy több egész napnak számít. A betegszabadság (15 nap) is időarányos.
  - Születési év nélkül csak az alap 20 nap (+ gyermek) számít; a cellára állva látszik a számítás.
- **Naptár:**
  - Az Alap és az új Betegkeret mező szerkeszthető. Üresen a törvényi érték számít (halványan látszik), a beírt szám felülírja; ürítve visszaáll.
  - Új oszlopok: Plusz (az adatlapról), Betegkeret, Beteg (az évben), Maradt.
  - Napra kattintva felugró ablak: „1 · Szabadság” (zöld, a szabadságkeretből fogy), „1 · Betegállomány” (sárga, a betegkeretből fogy), Törlés, Mégse.
  - A jóváhagyásra váró PDA-s kérelem (?) szürkéskék lett.
- **Kollégák adatlapja:** 16 év alatti gyermekek száma, ebből fogyatékos, plusz szabadság az évben (nap + ok: temetés, beteg gyermek, szülési stb.). Kiírja az éves szabadság- és betegkeretet a számítással. A gomb neve „Adatlap mentése”.
- **Egységes keret mindenhol:** a Műszakvezetés → Szabadság egyenlegei, a PDA-s kérelem egyenlege és a havi jelenléti PDF is a tényleges keretet használja (kézi vagy törvényi + plusz).
- **Szerver:** a betegkeret külön tárolódik (`sickallowance:<év>`); az `allowance` művelet `kind: 'sick'`-kel azt írja. Az `absences` nézet a kézi és a tényleges kereteket is adja.
- **Teszt:** új `test-leave-rules`. A tsc hibátlan; 66 tesztből ugyanaz a 12 régi hiba.
- Helyben kipróbálva: Alap átírása, betegnap felvétele és törlése, adatlapon 2 gyermek + 3 plusz nap → a naptárban 24 + 3 = 27.

## 77. Szabadság és betegállomány fül (szervercsomag 1.4.7, 2026-12-02)
- **Új fül a Műszak és személyzet menüben, a Beosztás után: „Szabadság és betegállomány”** (`app/absence-calendar.tsx`).
  - Havi naptár, lapozható évekre előre (‹ › gombok, hónapválasztó, „Ez a hónap”). Soronként egy aktuális kolléga.
  - Az elején összefoglaló: Alap (éves keret), Kiadott (a hónap előtt az évben), Hónapban, Kiadható, felhasznált %, Beteg (a hónapban).
  - Jelölés kiválasztása (Szabadság / Betegállomány / Törlés), majd kattintás a napra. Ugyanarra a jelölésre kattintva törlődik.
  - Cellák: 1 = szabadság, B = betegállomány, ? = jóváhagyásra váró PDA-s kérelem. Hétvége és ünnep szürke; szabadság csak munkanapra.
- **Szerver:** új `absence-day` művelet (`/api/lead`).
  - Szabadság: jóváhagyott szabadság; a szomszédos napokkal egy szakaszba olvad (`adjacentLeave`). Törléskor a szakasz kettéválik (`splitLeave`).
  - Betegállomány: új `sick` rekord naponként.
  - A műszakbeosztás csempéje átvált (Szabadság / Beteg), törléskor vissza Beosztva.
  - Új nézet: `view=absences&month=ÉÉÉÉ-HH` (az év szabadságai, betegnapjai és a keretek). A `view=leaves` a betegnapokat is adja.
- **Automatikus beosztás:** a betegnapon lévő kolléga „Beteg” csempét kap, nem kerül munkába.
- **Kollégák:** a fül csak az aktív kollégákat mutatja. A passzivált (Kollégák → eltávolítás) kolléga innen és a többi táblából is eltűnik. Az új kolléga mindenhol megjelenik.
- **Teszt:** `test-lead` (napi rögzítés, összeolvadás, kettéválás, beteg, csempeszinkron) és `test-auto-shifts` (beteg → Beteg) kiegészítve. tsc hibátlan.
- Helyben kipróbálva: szabadság, betegállomány, majd törlés; az összefoglaló frissül.

## 76. PDA · Készletkorrekció (szervercsomag 1.4.6, 2026-12-02)
- **Új csempe a Raktári feladatok között, a Leltár mellett: „Készletkorrekció”** (`w-correct`).
  - Vonalkód (termék, raklap, MEO-szám) vagy kézi keresés után a termék képpel látszik (a törzsadat képe; a 2…-es gyártott termékhez a 3…-as képe), összesen és helyenként (raktár / tárhely / tétel) a nyilvántartott készlettel.
  - Soronként „−” és „+” gomb és darabszám (üresen 1). Közös megjegyzés adható. Új helyre is felvehető készlet (raktár, tárhely választással).
  - Könyvelés: új `correct` művelet (`/api/wms`), leltárkorrekcióként. A mozgásnaplóban „Készletkorrekció (PDA)” megjegyzéssel látszik, a gépen ellenmozgással visszavonható.
  - Raktáros vagy jóváhagyó szerepkör kell (szerepkör nélkül a gombok tiltva). Negatív készlet nem lehet, 0 nem küldhető, ugyanaz a művelet kétszer nem könyvelődik.
  - A WMS meta a termékkép kulcsát is adja (`products[].image`).
- **Teszt:** `test-meo-book` kiegészítve (+2, túlvonás tiltva, −1, 0 tiltva, napló, meta). A `test-wms` hibátlan, a tsc hibátlan.
- Helyben a PDA-nézetben kipróbálva (+1, majd −1).

## 75. Kollégák a személyzeti adattáblából, Iroda részleg, életkor a TV-n, szabadság rögzítése a gépen (szervercsomag 1.4.5, 2026-12-02)
- **HR-adatok az adatlapon** (`employeeProfiles.hr`, csak olvasható blokk a Kollégák adatlapján): telefonszám, e-mail, munkakör (szerződés, FEOR), munkarend, státusz, munkaviszony, próbaidő vége, egészségügyi alkalmasság és következő vizsgálat, tűzvédelmi vizsga, targonca, emelőgép, daru, elsősegély, M&T és teherkötöző oktatás, jogosítvány, pótszabadság gyermek után.
  - Bér-, bank-, TAJ-, adó-, lakcím-, családi és figyelmeztetési adat NEM kerül át (a programban nincs jogosultságkezelés; a felhasználó döntése).
  - Az adatlap mentése a HR-adatokat megtartja.
- **Átvétel:** `lib/hr-import.ts` (`planHrImport`).
  - Névillesztés: pontos név, vagy a programbeli név a táblabeli név eleje (pl. „Fazakas Mihály” ~ „Fazakas Mihály Zsolt”); a programbeli név marad.
  - A meglévő kolléga munkaköre és műszakrendje nem változik, csak az üres mező töltődik.
  - Új kolléga: munkakör (a szerződés szerintiből leképezve, pl. „Műanyag termékgyártó gépkezelő” → Gépkezelő, „Műanyag hegesztő” → Utómunkás), felettes munkaköre, műszakrend a munkarendből (két idősáv → 2 műszak).
  - Az ismeretlen munkakörök (pl. Irodavezető, Műszaki értékesítő, Értékesítési igazgató, Tehergépkocsi vezető, Ügyvezető) a munkakörlistához adódnak.
  - Aktív státusz → aktív; lejárt munkaviszony → inaktív.
- **Születési dátum** teljes dátummal (ÉÉÉÉ-HH-NN; a régi HH-NN is elfogadott). A TV születésnapos diáján: „ma · 41 éves” / „december 4. · 41 éves lesz”.
- **Műszakbeosztás:** új „Iroda és vezetés” részleg (8 sor).
  - Ide minden nem termelési munkakörű kolléga beosztható (`roleFits`); az automatikus beosztás a délelőtti műszakba teszi őket.
  - Így náluk is vezethető a Szabadság és a Betegszabadság.
  - Üres sorai nem számítanak betöltetlen helynek.
- **Jóváhagyott szabadság felvétele a gépen:** új `leave-add` művelet (PIN nélkül, gépi oldal), a beosztásban is „Szabadság”. Ugyanaz a szakasz kétszer nem kerül be.
- **Jelenléti ív átvétele:** `leaveRanges` (a megjelölt napokból összefüggő szakaszok, hétvégén és ünnepen át), `matchSheetName` („K.Rőth Dorina” ~ „Rőth Dorina”; nem talált név nem kerül fel).
- **Adatátvétel élesben** (2026-12-02, az 1.4.5 után, a felhasználó jóváhagyásával). Előtte mentés készült: `Documents\HD-Termelés\Eles_adat\rotatech-mentes-atvetel-elott-2026-12-02.json`, rev 2209.
  - Személyzeti adattábla (25 kolléga): 5 új kolléga (Bene Gabriella, Csinosné Antal Andrea, Székely Attila, Tóth Csaba Gábor, Vargyú Veronika), 20 frissítve, 5 új munkakör.
  - 24 fotó arcra vágva (fej-váll, 512×512) és lecserélve. Székely Attilának nincs fotója a táblában.
  - Jelenléti ív 2026, „Éves szabadság 2026” lap, december: 62 jóváhagyott szabadságszakasz 28 kollégánál. Bodó Levente, Pergel Anikó és Schrick Ferenc György nincs a programban, kimaradt.
  - Szabadságkeret 2026: Alap − Kiadott (november végéig) + a programban már decembernél korábban rögzített szabadnap. Így a „Marad” kollégánként egyezik az Excellel.
  - Az átvétel után a munkafájlokat (tábla, Excel, fotók) töröltem.
- **Teszt:**
  - új `test-hr-import`: leképezés, névillesztés, meglévő munkakör marad, HR-adatok, bankszámla kimarad, Iroda-alkalmasság, szakaszok;
  - `test-tv-field` (életkor, évfordulón át);
  - `test-planning-pdf-fixes` (részlegenként saját szín, most 8).
  - A teljes készlet: csak a régi hibák és a `test-backlog` (hiányzó tesztfájl).

## 74. Webes képkeresés: mentési ütközés javítása, termék súlya a weboldalakról (szervercsomag 1.4.4, 2026-12-01)
- **Hiba (1.4.3):** a „Képek frissítése a netről” a cikkszámos és a név szerinti találatokat két külön mentéssel írta. A második mentés az első előtti állapotra épült, ezért a program ütközésnek vette („Közben másik ablakból módosultak az adatok”). Az első mentés (cikkszámos képek) bekerült, a név szerinti nem; adat nem veszett el.
- **Javítás:** a két lépés eredménye egyetlen mentésben kerül be (`loadWebImages` → `skuImages`, `nameImages` nem ment, a végén egy `save`).
- **Súly a netről:** a név szerinti keresés a kép mellett a termék tömegét is kiolvassa a találat oldaláról (`parseWeight`).
  - Formák: UNAS `Tömeg | 130 kg/db`, Shoprenter `Tömeg | 235 kg`, leírásban „tömeg: kb. 130 kg”.
  - Csak üres súlymezőt tölt ki (`weightKg`), a cikktörzsből jött súlyt nem írja felül.
  - A keresés most a kép nélküli és a súly nélküli termékekre is fut (`needImage`, `needWeight`).
  - Biztos találatnál azonnal bekerül, bizonytalannál a javaslatban („kép, súly: 40 kg”), és elfogadáskor kerül be. Súly-javaslat kép nélkül is lehet (ha a terméknek már van képe).
- **Teszt:** `test-web-match` kiegészítve (UNAS-, Shoprenter- és leírásbeli tömeg; az ár nem keveredik bele). Tsc hibátlan.
- Helyben kipróbálva: egy kattintás = egy mentés, ütközés nélkül; a súly a javaslatban megjelent.

## 73. Termékképek a HD-Rotatech weboldalairól név szerint, kézi jóváhagyással (szervercsomag 1.4.3, 2026-12-01)
- **Törzsadatok → Termékek → „Képek frissítése a netről”** (a korábbi „Képek a webáruházból” gomb helyett):
  1. Cikkszám szerint a tartalydepo.hu-ról, mint eddig.
  2. Név szerint a kép nélküli termékekre négy oldalon: tartalydepo.hu, nagytartaly.hu, tartalyazonnal.hu, rapidpince.hu.
- **Működés** (`lib/web-match.ts`, `/api/catalog/web-match`):
  - A termékek listáját az oldalak `sitemap.xml`-je adja. A tartalydepo.hu (UNAS) sitemapjában ott a termék neve, képe és cikkszáma. A Shoprenter (nagytartaly, tartalyazonnal) és a WordPress (rapidpince) oldalaknál a név a webcímből jön, a kép a találat oldalának `og:image` képe. Az index 30 percig tárolódik.
  - Hasonlóság: ékezet nélküli szavak és mérettokenek (pl. `dn600`, `1024x524x620`, `2.5m3`; a „DN 600”, „2,5 m3-es” alak is). A méret kétszeres súlyú, a szótő-egyezés (tartály ~ tartályok) elfogadott.
  - Biztos találat: legalább 80%, és a méretek kölcsönösen egyeznek; a kép azonnal a termékhez kerül. A cikkszám-egyezés mindig biztos (2…-es gyártottnál a 3…-as is).
  - Bizonytalan találat: legalább 45%, legalább egy szó és (ha a névben van méret) egy méret egyezik. Javaslatként menti (`webSuggestion`).
  - Ha csak a méret egyezik (pl. „DN600 FEDÉL” és „Előszűrő DN 600”), nincs javaslat.
- **Bizonytalan találat a listában:** piros sor, javasolt kép (a webes oldalra kattintható), cím, oldal, egyezés %.
  - „Elfogad”: a kép a termékhez kerül. „Elutasít”: az az oldal többé nem javasolt (`webRejected`).
  - Szűrő: „Csak a jóváhagyásra váró webes képek (n)”.
  - A javaslat képe a fájl-végponton is elérhető.
- **Valódi oldalakon próbálva:** a helyi katalógus 178 termékéből 1 biztos és 21 bizonytalan találat jött, a többi termék (pl. gyártási alkatrészek) nincs fent az oldalakon.
  - Helyben a tartalydepo.hu nem érhető el (tanúsítvány; a szerver kimenő rétege ezt kezeli, a régi cikkszámos funkció ugyanígy). A három másik oldallal végigpróbáltam: betöltés, piros sorok, elfogadás, elutasítás.
- **Új teszt:** `test-web-match` (tokenek, UNAS- és általános sitemap, nyitólap és testvéroldal kiszűrése, biztos, bizonytalan és hamis egyezés, cikkszám 2→3, og:image). A `test-catalog` hibátlan, a tsc hibátlan.

## 72. TV: biztonság, születésnapok és új kollégák, napi MEO-mérleg; verziószám a bal menüben (szervercsomag 1.4.3, 2026-12-01)
- **Biztonság · napok baleset nélkül:** nagy zöld dia a napok számával, az utolsó baleset napjával és a rekorddal.
  - Az utolsó baleset napja és az eddigi rekord az Üzemi TV beállításban adható meg (`tvSettings.lastAccident`, `accidentRecord`). Dátum nélkül a dia nem jelenik meg.
  - „Ez az eddigi rekord!” felirat akkor jelenik meg, ha a mostani időszak hosszabb a megadott rekordnál.
- **Születésnapok, új kollégák:** a hét (ma + 6 nap) születésnaposai és az elmúlt 30 nap új kollégái fotóval; a mai ünnepelt kiemelve.
  - Kollégák adatlapján új mezők: Születésnap (év nélkül, életkor nem jelenik meg) és Belépés napja (`employeeProfiles.birthday` HH-NN, `joined`).
  - Belépés napja nélkül az első beosztott nap számít, de csak ha a beosztás-előzmény legalább 30 nappal régebbi, különben mindenki „új” lenne.
- **MEO · napi mérleg:** ma ellenőrzött darab, megfelelt %, selejt, javítandó, és a mai hibák.
- Mindhárom alapból bekapcsolva (`meoDaily`, `safety`, `celebrations`). Számítás: `lib/tv-field.ts` (`tvSafety`, `tvCelebrations`, `meoSummary`).
- **Verziószám a bal menü alján:** „HD-Termelés v1.4.x”. A szerver új `/_hd/verzio` végpontja adja a szervercsomag `package.json`-jából. Helyi fejlesztésnél és az asztali programban a szám nélkül jelenik meg.
- **Teszt:** `test-tv-field` kiegészítve (napok, rekord, jövőbeli dátum; születésnap a héten, új kolléga megadott vagy következtetett belépéssel, rövid előzménynél senki sem új; napi mérleg). A tsc hibátlan.
- **Helyben kipróbálva** (1920×1080):
  - biztonsági és napi MEO-dia;
  - ünnepelt-dia szimulált adattal;
  - az adatlap új mezői nem; a verziószám csak a szerveren látszik.

## 71. Üzemi TV: MEO- és karbantartási diák, előnézet; MEO a Kimutatásokban (szervercsomag 1.4.2, 2026-12-01)
- **Új TV-diák** (Üzemi TV beállítás, alapból bekapcsolva):
  - **MEO · selejt és javítandó:** a nyitott selejt- és utómunka-gyűjtős tételek egyenként, legfeljebb 30, a legfrissebb elöl. Selejt piros, javítandó sárga dia.
    - Tartalom: nagy termékfotó (nem a címkefotó), a gyártó csapat és a kollégák fotója, termék, darab, hiba, megjegyzés, MEO-szám, időpont.
    - Az összeg még nem látszik a dián (később kerül rá); az ár már számolódik (`lib/tv-field.ts`).
  - **MEO · havi összesítő:**
    - selejt és javítandó darabban és értékben, megfelelt %;
    - hibás darab csapatonként (a legtöbbet hibázó kiemelve), leggyakoribb hibák, legtöbb hibás termék.
    - A hónap elején, amíg nincs hibás tétel, az előző hónapot mutatja.
  - **Karbantartás · hibabejelentések:** a bent lévők egyenként, nagy fotóval. Az állapot kerettel és címkével látszik: Új piros, Ütemezve kék, Javítás alatt sárga, Javítva zöld. Szerepel még a felelős, a bejelentés ideje és a SÜRGŐS jelölés. A javítottak 2 napig látszanak; az öntéstervi szerszámcserék nem kerülnek ide (azok a Szerszámcserék diákon vannak).
  - Adat: `/api/tv` → `meoItems`, `meoStats`, `maintenance`. Beállítás: `tvSettings.meoItems / meoStats / maintenance`.
  - Érték: a cikktörzs nettó eladási ára (ERP, különben webáruházas nettó) × darab. A 2-es gyártási cikkszám a 3-as eladásira illeszkedik. Az ár nélküli darabot külön jelzi.
- **Előnézet a TV-beállítás alján:** a valódi `/tv` oldal 1920×1080-ban, a doboz szélességére kicsinyítve.
  - Gombok: Előző / Következő, Megállít, Frissítés, Megnyitás új ablakban.
  - A beágyazott előnézet nem küld jelenlét-jelzést, így nem írja át az Aktív felhasználók adatát, és nem veszi el a távoli frissítést.
- **Kimutatások → Minőség → „MEO-ellenőrzés: selejt és javítandó”** a választott időszakra:
  - ellenőrzött darab, megfelelt %, selejt és javítandó darab és érték;
  - táblák: csapatonként, kollégánként, hibaokonként, termékenként.
  - Ugyanaz a számítás, mint a TV-n (`meoSummary`).
- **Teszt:** új `test-tv-field` (ár illesztése 2→3 cikkszámmal és webárral, nyitott tételek sorrendje és fotója, havi összesítő értékkel és ár nélküli darabbal, csapat és kolléga, időszak, karbantartás szűrése és sorrendje). A `test-teams-tv` hibátlan, a tsc hibátlan.
- **Helyben kipróbálva** (1920×1080), próbatételekkel, amelyeket utána töröltem:
  - selejt-, javítandó-, összesítő- és karbantartási dia;
  - előnézet léptetése;
  - Kimutatások blokk.
  - Valódi fotóval nem próbáltam.

## 70. Karbantartási feladat és forma-előkészítési sor törlése (szervercsomag 1.4.2, 2026-12-01)
- **Karbantartás → Feladatok:** soronként 🗑 törlés gomb, megerősítéssel; a tétel végleg törlődik.
- **Öntéstervi szerszámcsere-feladat (HB-x, „öntésterv”) törlésekor** a csere a Forma-előkészítés listájából is kikerül (`prepHidden`, `hidePlanPrep`), különben a következő szinkron újra létrehozná. Az „Öntésterv frissítése” visszahozza. Ezt a megerősítő ablak is jelzi.
- A `DELETE /api/field` most a karbantartási tételt is törli (eddig csak a MEO-tételt).
- **Karbantartás → Forma-előkészítés:** soronként „Törlés” gomb, megerősítéssel. A szerszámcsere lekerül a listáról (`hidePreparation`, ugyanaz, mint a teljes lista törlése, csak egy sorra). Az öntésterv nem változik, a karbantartói feladata „elutasítva” lezárul. Az „Öntésterv frissítése” visszahozza. Teszt: `test-preparation` kiegészítve. Helyben kipróbálva: egy sor levétele (22 → 21), majd visszaállítás.
- **Új teszt:** `test-maint-delete` (kézi feladat törlése, öntéstervi feladat törlése, és hogy a szinkron nem hozza vissza). A `test-field` és a `test-meo-book` hibátlan, a tsc hibátlan.
- Helyben nincs karbantartási feladat; a gomb és az oszlop megjelenik, a törlést a teszt ellenőrzi.

## 69. Távoli frissítés, felhasználószűrő, egy jelölőoszlop a gyártási listán, elvárt karszám a csapatoknál, MEO-gyűjtők: törlés, áthúzás és könyvelés, Értékcsökkent raktár, raktár felvétele/törlése (szervercsomag 1.4.1, 2026-12-01)
- **Aktív felhasználók → „Frissítés” gomb soronként:** a kiválasztott felhasználó gépén vagy TV-jén megnyitott oldal újratölt, például az Üzemi TV változás után.
  - Működés: a proxy megjelöli a munkamenetet (`Sessions.requestReload`, `POST /_hd/munkamenetek {reload}`). A felület félpercenkénti jelzésére (`/_hd/jelen`) a válasz `{reload:true}`, erre az oldal újratölt (`app/use-presence.ts`). A jelzés egyszeri, és a szervernaplóba bekerül, ki kérte.
  - Az Üzemi TV is küld jelzést („Üzemi TV” programrész). A jelzés 60 helyett 30 másodpercenként megy.
  - A régebbi programverzióval nyitott ablakot (a mostani TV-t is) egyszer kézzel kell frissíteni, utána a gomb működik.
- **Felhasználószűrő:** legördülő lista a bejelentkezett (vagy a „Régebbi munkamenetek is” bekapcsolásával az összes) felhasználóval, munkamenetszámmal.
- **Csapatteljesítmény (Műszak és személyzet → Teljesítmény):** a sávon „10 kar / 7 elvárt”, a százalék alatt „Elvárt: 7 kar (Délelőtt) · +3”. Látszik a páros műszakja és az eltérés karban. Norma nélkül változatlanul „Nincs teljes norma”.
- **Minőségügy → MEO-ellenőrzés, gyűjtőcsempék:**
  - **Törlés:** × gomb a csempe sarkában. Megerősítés után végleges törlés, a raktári könyvelés ellenmozgással visszavonódik. Ha a raktárban már mozgott, nem törölhető.
  - **Áthelyezés:** húzással egyik gyűjtőből a másikba.
    - Utómunkából a raktári gyűjtőbe: „Kijavítva – kézzel átadva a raktárnak”.
    - Minden más irányban a minősítés változik (Jó / Javításra vár / Rossz).
    - Hibátlan tételt utómunkába vagy selejtbe csak hibaleírással lehet tenni, erre kis ablak kérdez rá.
  - Az áthelyezés a szerveren történik, így a PDA gyűjtői is követik (legfeljebb 20 mp). A raktári gyűjtőbe kerüléskor a raktári feladat (WMS) is létrejön, ahogy a PDA-s műveletnél. A tétel naplójában látszik.
  - Helyben, helyi tételekkel kipróbálva mindhárom irány.
  - **Könyvelés a gépen, soronként és a szűrt gyűjtő összes nyitott tétele egyben** („Mind könyvelése (n)”, megerősítéssel):
    - Utómunka gyűjtő: „Kijavítva”, a tétel a raktári gyűjtőbe kerül.
    - Selejt gyűjtő: a minősítés „Jó” lesz, a tétel a raktári gyűjtőbe kerül.
    - Raktári gyűjtő: készletre könyvel, soronként választható célraktárral (Késztermék, Értékcsökkent, Selejt; tárhelyes raktárnál tárhellyel is) és darabszámmal.
    - Részletben is könyvelhető (például 3 db késztermék, 2 db értékcsökkent). A maradék a gyűjtőben marad, a sor a hátralévő darabot mutatja. A teljes mennyiség könyvelésekor a tétel lezárul, és a PDA-s gyűjtőből is eltűnik.
    - A csoportos könyvelés a raktári gyűjtőben a teljes maradékot a késztermékraktárba könyveli.
    - Új végpont: `/api/field/book` (POST könyvelés, GET hátralévő darab). A raktári könyveléshez raktáros vagy jóváhagyó szerepkör kell, mint a PDA-n.
  - **Szinkron a Raktár (PDA) résszel:** a könyvelés a MEO-tétel raktári áttárolási feladatát teljesíti (`bookQualityToStock`), ugyanazt, amit a raktári PDA.
    - A gépi Raktár (PDA) → Feladatok listában a MEO-feladatoknál ugyanez a célraktár + darab + „Készletre” sor van.
    - A PDA „Áttárolásra vár” nézetében cikkenként célraktár választható (Késztermék / Értékcsökkent / Selejt fajta).
    - Bármelyik helyen könyvelnek, a feladat hátraléka, a MEO-tétel és a PDA-gyűjtő együtt változik.
- **Értékcsökkent raktár (ERTEKCSOKK, késztermék fajta):** az olcsóbban eladható termékeknek. A meglévő raktárbeállításba magától bekerül; ha valaki törli, nem jön vissza (`removed`).
- **Raktár (PDA) → Raktárak és jogok:** új raktár felvétele (kód, név, fajta) és raktár törlése, mindkettő a Mentéssel lesz végleges.
  - Törölni csak olyan raktárt lehet, amelyben nincs készlet, és amelyre nem hivatkozik nyitott feladat. A szerver ellenőrzi, és hibaüzenetben megírja, mi akadályozza.
  - Az Úton raktár nem törölhető. Legalább egy csarnok- és egy késztermékraktár kell. Kód nem ismétlődhet.
- **Új teszt:** `test-meo-book` (utómunka/selejt → raktári gyűjtő, részleges könyvelés KÉSZ + ÉRTÉKCSÖKKENT raktárba, túl sok / rossz raktár elutasítva, PDA-s áttárolás lezárja a MEO-tételt, raktár felvétele, nem üres / Úton raktár nem törölhető, üres törölhető). A `test-wms` és a `test-field` hibátlan.
- **Jóváhagyott gyártási lista:** megszűnt az első, „kijelölés tervezésre” jelölőoszlop, csak a Jelölés oszlop maradt.
  - A gomb neve „Pipálatlan tételek tervezése (n)”. A látható (keresés és Jelölés-szűrő szerinti), Jelöléssel nem kizárt, még tervezendő sorokat tervezi. Szűkíteni kereséssel vagy pipálással lehet.
- **Tesztek:** `test-proxy-sessions` kiegészítve (frissítés kérése, egyszeri átvétel, nem létező munkamenet). A `test-casting-list` és a `test-arm-history` hibátlan; a `test-casting-events` régóta hibás (dupla React). tsc hibátlan.
- **Helyben kipróbálva:** a szűrő, a gomb és az újratöltés a jelzésre. A gyártási lista helyben üres, azt a teszt ellenőrzi.

## 68. Műszaknorma (délelőtt / délután), Tervteljesítés a napi normához (szervercsomag 1.4.0, 2026-12-01)
- **Norma műszakonként:** Műszak és személyzet → Csapatok és normák: gépenként külön délelőtti és délutáni norma (kar / csapat / műszak). A napi norma a két műszak összege.
  - Adat: `machineTeamNorms[].pm` (nem kötelező). Ha hiányzik, a délután a `values` (délelőtt) értékét kapja, így a régi normák változatlanul érvényesek. A párosok egy műszakban dolgoznak, a régi „kar / csapatnap” érték eddig is egy műszakra szólt.
  - A délutáni érték csak akkor mentődik külön, ha eltér a délelőttitől. A „Korábbi normák” listában „DE x / DU y” vagy „(DE = DU)” látszik.
- **Gépkezelők teljesítése:** a páros teljesítését a saját műszakja normájához mérjük. A műszakot a műszakbeosztás adja: a páros tagjainak aznapi Beosztva/Próbanap bejegyzése, ennek hiányában délelőtt (`teamShift`).
  - A csapatnézetben a norma oszlopa és a TV-n a norma jelölése mutatja a műszakot.
  - A kézi napi gépcél továbbra is elsőbbséget kap.
- **Áttekintés · Tervteljesítés (napi norma):** a csempe eddig üres volt, mert az öntésterv napi célmennyiségei hiányosak. Most a kemencébe küldött kar eltérését mutatja a napi normától: „+/− x kar · y%”, alatta „tény / norma kar · n nap”.
  - Napi norma gépenként = a beosztásban azon a gépen dolgozó műszakok (DE, DU) normájának összege. Ha aznap nincs beosztás a géphez, egy délelőtti műszakkal számol.
  - Az érvényes norma nélküli nap-gép a tényadatával együtt kimarad (`normFulfilment`).
  - A gépszűrőt figyelembe veszi. A csempére kattintva a Csapatok és normák nyílik.
- **Teszt:** új `test-shift-norms` (DE/DU norma, régi beállítás, validálás, páros műszakja, havi normateljesítés szabadságos délutánnal és norma nélküli nappal, csapat-teljesítés a délutáni normához). A `test-machine-norm-form` címkéi frissítve. tsc hibátlan; a `test-dashboard-refresh` a régóta hibás tesztek között volt.
- Helyben kipróbálva: űrlap, csempe norma nélkül. Az éles adat (csak olvasva) alapján a párosok mindkét tagja ugyanabban a műszakban dolgozik.

## 67. Aktív felhasználók, műszakvezetői teljesítés, összecsukható bal menü, kompakt Áttekintés (szervercsomag 1.4.0, 2026-12-01)
- **Áttekintés → Aktív felhasználók (új menüpont a Termelés alatt):** a központi gép belépési munkamenetei. Látszik, ki van belépve, melyik programrészt használja, milyen eszközön (PDA/telefon vagy gép), mikor lépett be, mikor volt utoljára aktív, és honnan (IP). Aktív: az utolsó 15 percben.
  - **Kiléptetés gomb:** megerősítés után megszünteti a munkamenetet. A következő kattintásnál újra be kell lépni a jelszóval. A saját munkamenet nem léptethető ki. A szervernaplóba bekerül, ki kit léptetett ki.
  - **Mai napló (összecsukva, soronként lenyitható):** a megnyitott programrészek és a mentések időrendben (pl. „Műszakvezetői rögzítés · PDA · Műszakátadás”). Éjfélkor újraindul, legfeljebb 300 bejegyzés. A percen belül ismétlődő ugyanolyan mentés egy sor.
  - **Megvalósítás:** a belépési proxyban (`09_Asztali_alkalmazas/lib/proxy.js`, a szervercsomag is ezt használja).
    - `Sessions.touch` / `list` / `removeById`.
    - Új végpontok: `GET`/`POST /_hd/munkamenetek` és `POST /_hd/jelen`.
    - A felület percenként jelzi, hol jár (`app/use-presence.ts`, gépen és PDA-n is).
    - A lista a tokent nem adja ki, csak annak kivonatát. Az aktivitás percenként íródik a `munkamenetek.json`-ba.
  - **Korlát:** bármely belépett felhasználó kiléptethet mást, mert a belépés közös jelszavas, szerepkör nincs. Az asztali programban a helyben futó ablak nem szerepel (nincs belépése).
- **Műszakvezetés → Teljesítés fül (alapértelmezett):** naponta és műszakonként mutatja, elvégezte-e a műszakvezető a feladatát.
  - Elvégzett: minden beosztott területen lezárt műszakátadás, és minden beosztott kolléga jelenléte rögzítve. Szabadságon vagy betegen lévőt nem kell rögzíteni.
  - Állapotok: „✓ Elvégezve”, „✗ Nincs kész”, „Folyamatban” (a még tartó mai műszak). Délután a délelőtti műszak már hiányosnak számít, ha nincs kész.
  - Visszamenőleg az időszakválasztóval nézhető. „Csak a hiányos műszakok” szűrő, a hiányos napok felsorolva, és a fülön a hiányos műszakok száma.
  - Az első PDA-s műszakátadás vagy jelenlét napja előtt nem számol (`leadCompliance`, `leadFirstDate`).
  - Az Áttekintés Létszám csempéjén új sor: „Műszakvezetői feladat ma”.
- **Bal menü:** minden témacsoport (Termelés, Minőségügy, Raktár, Karbantartás, Statisztikák, Beállítások) a címére kattintva összecsukható. Az állapotot a böngésző megjegyzi.
- **Kompakt Áttekintés:** az Áttekintés csempéi kisebbek (`main.overview-compact`, `app/design.css`). Széles képernyőn a 24px kitöltés és 40px szám helyett 10–14px kitöltés és 24px szám. Egy sorba 6–7 mutató fér, a „hová visz” felirat rámutatáskor a sarokban jelenik meg, és nem növeli a csempét. 1920 px szélességen a Termelési összesítő csempéje 350×190 helyett kb. 200×115 px. A többi oldal csempéi változatlanok.
- **Tesztek:**
  - `test-lead` kiegészítve (teljesítés: szabadságos kimarad, le nem zárt átadás hiányos, folyamatban, bevezetés előtti nap).
  - Új: `09_Asztali_alkalmazas/scripts/test-proxy-sessions.cjs` (jelenlét, napló, tokenszivárgás, saját kiléptetés tiltva, kilökött újra belépésre, belépés nélkül nem érhető el).
  - tsc hibátlan. Helyi szerveren kipróbálva, a munkamenet-listát a böngészőben szimulált adattal, mert a fejlesztői szerveren nincs proxy.

## 66. Forma-előkészítés: kész szerszámcserék külön fülön, statisztika (szervercsomag 1.4.0, 2026-12-01)
- **Fülek:** „Előkészítendő / cserére vár” és „Kész – előkészítve és cserélve”. Ami előkészítve és a csere is megtörtént, átkerül a Kész fülre; visszanyitáskor visszajön. A darabszám a fülön látszik.
- **Statisztika fül:** választható hónap vagy egész év. Tervezett szerszámcsere, kész (arány), előkészítve, nyitott, lejárt és nem kész, cserélve előkészítés nélkül; gépenként (Ferry, Orex, RisingSun) és a leggyakrabban cserélt szerszámok (`preparationStats`, `lib/preparation.ts`).
- **Áttekintés · Karbantartás:** új sor „Szerszámcsere a hónapban: kész/tervezett · lejárt”.
- Teszt: `test-preparation` kiegészítve. tsc hibátlan. Helyi szerveren kipróbálva.

## 65. Dolgozói fénykép: kivágás az arcra (szervercsomag 1.3.9, 2026-12-01)
- Eddig a feltöltés vakon a kép közepéből vágott négyzetet, így álló fotón a fej lemaradhatott.
- Most feltöltéskor kivágó ablak nyílik (`app/photo-cropper.tsx`): húzással mozgatható, csúszkával és görgővel nagyítható, kör alakú előnézet. Alapból a kép felső részére áll; ha a böngésző ismeri a FaceDetector API-t, az arcra igazít.
- Meglévő képnél „Kivágás igazítása” gomb: a tárolt 512×512-es képből nagyítható, mozgatható. Ha azon a fej nem látszik, az eredeti fotót kell újra feltölteni.
- Teszt: `test-lead` (kezdő kivágás álló képen és arc körül, képen belül marad). Helyi szerveren kipróbálva.

## 64. Szabadság-jóváhagyás, automatikus beosztás szabadsággal, havi PDF, MEO receptúra-ellenőrzés (szervercsomag 1.3.8, 2026-12-01; benne az 1.3.7 javítása: a szabadságkérelem első napja dátumválasztó)
- **Szabadságkérelem (PDA):** az első nap is dátumválasztó. A kérelem „Jóváhagyásra vár” állapotba kerül; a beosztás és a keret csak jóváhagyáskor változik. A PDA-n teljes lista: Jóváhagyva / Jóváhagyásra vár / Elutasítva / Mind, korábbiakkal is; a függő kérelem visszavonható.
- **Gép · Műszakvezetés · Szabadság:** a kérelmek minden mezője szerkeszthető (kolléga, első/utolsó nap, megjegyzés, állapot), Jóváhagyás / Elutasítás gomb, törlés. Jóváhagyáskor a beosztás érintett napjai „Szabadság” lesznek, elutasításkor, időszak-módosításkor vagy törléskor visszaállnak. Keret-táblában új oszlop: Jóváhagyásra vár. A korábbi (jelölés nélküli) kérelmek jóváhagyottnak számítanak.
- **Automatikus műszakbeosztás:** a jóváhagyott szabadságot figyelembe veszi; az érintett kolléga csempéje zöld, a Szabadság jelölő be van pipálva (`automaticShiftFill` új `leave` paramétere; `/api/lead?view=leaves`).
- **Havi jelenléti összesítő PDF (pénzügy):** Műszakvezetés fül → hónap + „PDF (pénzügy)”. Kollégánként munkanap, óra, szabadság, betegszabadság, nem jött be, késés, maradék éves szabadság, összesen sor (`lib/lead-report.ts`, `/api/lead/report?month=`).
- **MEO · Receptúra-ellenőrzés:**
  - PDA: új csempe a MEO feladatok között. Gépfülek (Ferry, Orex, RisingSun), minden kar, a termék az öntéstervből. Karonként „Megfelelő recept” vagy „Eltérés” + 1. idő, 2. idő (perc), kis forgás, nagy forgás, megjegyzés. Eltérésnél érték vagy leírás kötelező. Napi egy rekord karonként, javítható. Alapból a mai nap. A csempe számlálója a ma még nem ellenőrzött tervezett karokat mutatja.
  - Gép: Minőségügy → Receptúra-ellenőrzés: időszak, eltérés pirossal, „Nincs ellenőrizve” sárgával, összesítő. Az Áttekintés MEO csempéjén „Receptúra ma” sor.
- Tesztek: `test-lead` (jóváhagyás, időszak-módosítás, elutasítás, havi összesítő, receptúra), `test-auto-shifts` (szabadság zöld csempe). tsc hibátlan. Helyi szerveren, telefonméretben és gépen megnézve.

## 63. Műszakvezetés (PDA + gép), betegszabadság a beosztásban, szabadságkeret (szervercsomag 1.3.6, 2026-12-01)
- **Műszakbeosztás csempe:** új „Betegszabadság” jelölő a Szabadság és az Áthelyezve mellett (állapot „Beteg”, piros csempe).
- **PDA · Műszakvezetés főmenü** (`app/lead-pda.tsx`), négy csempe. Alapból mindig a mai nap és az aktuális műszak (14:00-tól délután), dátum és műszak választható. Négy fül: Ferry (kék), Orex (zöld), RisingSun (piros), Utómunka (sárga; ide tartozik a raktár és a karbantartás is).
  - **Műszakátadás:** területenkénti ellenőrzőlista (kéziszerszámok, rend, hulladék, utak, védőeszköz, gép, alapanyag), ✓/✗ tételenként, megjegyzés, „lezárva”.
  - **Műszakbeosztás:** a beosztásból betöltött kollégák. Jelölhető: időben / késett (perc) / nem jött be / betegszabadság, gépindító, védőeszköz rendben vagy hiányzott, megjegyzés. Beugró kolléga felvehető. A betegszabadság mentéskor a műszakbeosztásba is átkerül („Beteg”), visszavonáskor vissza „Beosztva”.
  - **Öntésterv:** a nap tervtételei karonként. Jelezhető: kar kiesett, szerszám máshova került (célkar), egyéb eltérés; munkalapkérés karra vagy utómunkára (termék, darab, megjegyzés). A PDA-n a kártyák jelölik az eltérést. A tervet nem írja át: a gépen kell átvezetni és nyugtázni.
  - **Szabadságkérelem:** kolléga, első és utolsó nap, megjegyzés. A munkanapok (ünnepek, áthelyezett napok figyelembevételével) levonódnak; a beosztás érintett napjai „Szabadság” lesznek. Mindenki hátralévő napja látszik.
- **PIN-védelem:** a gépen állítható be (4–8 számjegy, PBKDF2-hash a DB-ben). A PDA-n megadva 12 óráig érvényes azon a készüléken (HttpOnly süti, aláírt), 5 hibás próbálkozás után 5 perc szünet. Zárolás gomb a PDA-n.
- **Gép · Termelés · Műszakvezetés** (`app/lead-desk.tsx`): időszakos összesítő (késés, hiányzás, beteg, védőeszköz, gépindító, átadások), visszajelzések és munkalapkérések nyugtázása („Átvezetve” / „Kiadva” + válasz, a PDA-n is látszik), jelenlét kollégánként, műszakátadások, éves szabadságkeret kollégánként (beírható; felhasznált = a beosztás „Szabadság” napjai és a kérelmek munkanapjai, egy nap egyszer), PIN.
- **Áttekintés · Létszám ma:** késett / nem jött (PDA) és nyitott visszajelzés sor.
- Adatok külön táblában: `lead_records`, `lead_meta` (`lib/lead.ts`, `lib/lead-store.ts`, `app/api/lead/route.ts`).
- Teszt: új `test-lead` (PIN, beteg → beosztás és vissza, szabadság levonás és törlés, visszajelzés-nyugtázás, munkanap-számítás). tsc hibátlan. Helyi szerveren, telefonméretben és gépen megnézve.

## 62. Áttekintés · Üzem ma: létszám, MEO, karbantartás, raktár (szervercsomag 1.3.5, 2026-12-01)
- Új, alapból nyitott szakasz az Áttekintésen a Termelési összesítő alatt (`app/operations-overview.tsx`), percenként frissül; a csempék a megfelelő menübe visznek.
  - **Létszám ma** a műszakbeosztásból: dolgozik (Beosztva + Próbanap; délelőtt / délután), szabadságon, beteg, aktív kollégák száma. Személyenként egyszer számít; ha valakinek aznap munkája és szabadsága is van, a munka számít (`staffToday`).
  - **MEO:** ma ellenőrzött darab, a hónapban, jó arány, nyitott raktári / utómunka / selejt gyűjtő.
  - **Karbantartás:** nyitott feladatok, ebből sürgős/magas, a hónapban bejelentett és elkészült, medián átfutás.
  - **Raktár:** nyitott raktári feladatok, cikkek készleten, kiadható, zárolt (MEO), úton (db-os cikkek).
- Teszt: `test-field` (`staffToday`). tsc hibátlan, 58 tesztből ugyanaz a 12 régi hiba. Helyi szerveren megnézve (a helyi másolat beosztása 11.13-ig tart, ezért ott a mai létszám 0).

## 61. MEO-sorok szerkesztése és törlése, napválasztó, címkefotó, felhasználóváltás, kézi készletjavítás (szervercsomag 1.3.4, 2026-12-01)
- **MEO-ellenőrzés (gép):** a lista sorai helyben szerkeszthetők: termék (a katalógusból választva a cikkszám is), egyedi azonosító, darab, minősítés, hiba, leírás, csapat/kolléga. Kilépéskor vagy Enterre ment, Esc visszaállít; minden javítás a tétel naplójába kerül („Módosítva – Db: 1 → 3”). Új `edit` művelet (`lib/field.ts`: `qualityEdit`, `editChanges`): a minősítés változásával a tétel a megfelelő gyűjtőbe kerül; az egyedi azonosító itt is egyedi.
  - **Raktár:** a darab, termék és minősítés javítása előtt a régi könyvelés ellenmozgással visszavonódik, a még el nem kezdett áttárolási feladat visszavonva, majd új könyvelés (`stockRev`, köteg `meo:<id>:v<n>`, `lib/wms-quality.ts`). Ha a tétel a raktárban már mozgott, ezek a mezők itt nem javíthatók (409, a raktárban ellenmozgással kell); a többi mező igen.
  - **Törlés** (🗑, megerősítéssel; `DELETE /api/field`): ugyanígy visszavonja a raktári könyvelést; raktárban már mozgatott tétel nem törölhető.
  - **Napválasztó:** alapból a mai nap tételei; ‹ › napok, „Ma”, „Minden nap”. A keresés minden letöltött napban keres.
- **PDA – címkefotó:** kamera ikon az egyedi azonosító mellett; a fotó `tag: 'label'` jelöléssel a tételhez mentődik (a gépi listában 📷 link az azonosító mellett), és ha a QR-kódban benne van az azonosító, kitölti. Offline rögzítésnél a jelölés megmarad.
- **PDA – felhasználóváltás és kilépés:** 👤 gomb a fejlécben. Váltásnál a belépés (azonosító, e-mail) megmarad, csak a rögzítő kolléga neve változik (`/_hd/nevvaltas`, `proxy.js`: `Sessions.setAs`, `identityHeaders(name, as)`); naplózva. Kilépés: `/_hd/kilepes`.
- **PDA – sötét/világos:** ikon a fejlécben, csak hosszú (0,7 mp) nyomásra vált; a választás megmarad.
- **PDA – Tailscale-elérés:** halvány megjegyzés minden PDA-oldal alján (cím és a jóváhagyás helye).
- **Raktár (PDA) a gépen – kézi készletjavítás:** „+ Új készletsor” (cikk, raktár, tárhely, tétel, mennyiség, megjegyzés), a cikk soraiban szerkeszthető mennyiség és törlés. Új `adjust` művelet (`app/api/wms/route.ts`): a célmennyiség és a jelenlegi különbsége leltárkorrekcióként („Kézi készletjavítás (gép)”) könyvelődik; csak jóváhagyó szerepkörrel; a mozgásnaplóból ellenmozgással visszavonható.
- Tesztek: `test-field` (javítás: változatlan mezők, gyűjtőváltás, `stockRev`, hibaellenőrzés), `test-wms` (javítás/törlés készlethatása, raktárban mozgott tétel védelme, kézi készletjavítás). Felhasználóváltás: végponttól végpontig próba a belépési rétegen (név változik, e-mail marad, idegen visszairányítás tiltva, belépés nélkül nem vált). tsc hibátlan, 58 tesztből ugyanaz a 12 régi hiba. Helyi szerveren végignézve (asztali sorok szerkesztése, napválasztó, PDA címkefotó, téma-gomb, kézi készletsor).

## 60. Elrendezés és kinézet: csempék egymás mellett, PDA mobil szélességben, semmi nem lóg ki (szervercsomag 1.3.3, 2026-11-30)
- **PDA-hiba (Utómunka/Selejt gyűjtő, Saját bejelentések):** a lenyitott kártya fejléce és részletei egymás mellé kerültek, és a részletek kilógtak a képernyőről. Oka: a raktári feladatsorhoz írt `.fx-item { display:flex }` minden kártyára hatott; most csak a `wms-task` sorra (`wms-pda.tsx`). A lenyitott kártyán a cím és az állapot nem ismétlődik.
- **PDA mindig telefon szélességű:** a tartalom legfeljebb 480 px, a fejléc ehhez igazodik; 320 px-es kijelzőn sem lóg ki semmi (`fx-detail` rácsa zsugorodhat, hosszú szöveg tördelődik). Érintésre visszajelzés a csempéken és gombokon.
- **Asztali csempék egymás mellett:** a csukott szakaszcsempék (pl. Áttekintés: Termelési diagramok, Szerszámcserék, Gépenkénti részletek) egymás alá kerültek, ha közvetlenül a `main` alatt voltak; a csempesor-szabály most erre is vonatkozik (`theme.css`).
- **Kilógó tartalom:** a táblázatfejlécek szó közepén törtek (`overflow-wrap: anywhere` a paneleken → `break-word`); a MEO/Feladatok listája 1440 px alatt a részletpanel fölé kerül, keskenyebben a panelen belül görget; a panelfejléc egysoros leírása nem tolja ki a panelt (Törzsadatok vízszintes görgetése megszűnt); az ablakok alsó gombsora (Mentés/Mégse) hosszú tartalomnál is látszik.
- **Kinézet:** lágyabb, kétrétegű árnyékok, kicsit kerekebb sarkok (14/10 px), világosabb háttér (`tokens.css`).
- Ellenőrzés: tsc hibátlan, 58 tesztből ugyanaz a 12 régi hiba. Helyi szerveren (másolaton) minden menü és alfül 1280×720 és 1024×700 méretben kilógás- és csempesor-ellenőrzéssel, a PDA minden csempéje 375 és 320 px szélességben, tesztelt MEO-tétellel.

## 59. Elérés wifi nélkül: Tailscale (szervercsomag 1.3.2, 2026-11-30)
- A Cloudflare helyett (domainvásárlás nélkül) Tailscale: `hd-tailscale` szolgáltatás a `10_Szerver/portainer-stack.yml`-ben (`TAILSCALE_AUTHKEY`), https-továbbítás a `\\192.168.11.141\hd-import\tailscale\serve.json` alapján (minta: `10_Szerver/tailscale-serve.json`), leírás: `10_Szerver/TAILSCALE.md`. A Cloudflare-leírás megmaradt későbbi lehetőségnek.
- Belépési réteg (`proxy.js`): a Docker belső hálózatáról érkező fordított proxy (Tailscale vagy Cloudflare) továbbító fejléceit (kliens címe, X-Forwarded-Host) fogadja el; a https-eredetet a saját gépnévre, a jelzett gépnévre vagy a `*.ts.net` címre a belső címre fordítja, más eredet továbbra is 403. Egységteszt a segédfüggvényekre (szimulált Tailscale-, Cloudflare- és helyi kérések).

## 58. Elérés külső https-címről (Cloudflare-alagút) (szervercsomag 1.3.1, 2026-11-30)
- **Hibajavítás (belépési réteg, `09_Asztali_alkalmazas/lib/proxy.js`):** https-oldalról minden mentés 403-at kapott, mert a belső szolgáltatás http-n fut, és az eredet-ellenőrzés idegen oldalnak nézte. Ez a helyi `https://192.168.11.141:8460` címet is érintette. Most az ugyanarra a gépnévre szóló https-eredetet a proxy http-re fordítja; más gépnévről érkező kérés továbbra is 403.
- A rossz jelszó miatti zárolás és a napló a valódi kliens címét használja (`CF-Connecting-IP`, csak a Docker belső hálózatáról érkező kérésnél elfogadva). A belépési süti https-en `Secure`.
- **Új:** `hd-alagut` szolgáltatás a `10_Szerver/portainer-stack.yml`-ben (cloudflared, `CLOUDFLARE_TOKEN` környezeti változóval) és lépésenkénti leírás: `10_Szerver/CLOUDFLARE_ALAGUT.md` (alagút, Public Hostname `http://hd-termeles:8460`, Cloudflare Access e-mailes kóddal).
- Ellenőrzés: helyi szerveren szimulált alagútkérésekkel: saját gépnévre https-eredettel a mentés átmegy, idegen eredet 403, a helyi https-cím működik, a süti `Secure`.

## 57. PDA: vonalkód-javítás, egyedi azonosító, összesített átvétel, számlálók; asztali főmenü (szervercsomag 1.3.0, 2026-11-30)
- **Vonalkód:** a csatolt címkét (Code 128, „201010712”) a saját olvasó a fotóról minden méretben jól olvassa. A hibás kód az élő kamerás olvasásból jött: a beépített olvasó ITF / Codabar / Code 39 típusra is kérve volt, és az első képkockát elfogadta. Most csak Code 128 és EAN-13, és csak két egymást követő azonos olvasás fogadható el.
- **Egyedi azonosító (pl. D12723/1//1):** új mező a MEO-ellenőrzésben. Automatikusan kitöltődik, ha a címke QR-kódja (a telefon beépített olvasójával, élő kamerán vagy fotóról) vagy a vonalkód-olvasó által beírt szöveg tartalmazza. Hosszú távon tárolva a MEO-tételben; ugyanaz az azonosító nem rögzíthető kétszer (a hibaüzenet megmondja, melyik MEO-tételnél van). A gépen a Minőségügy → MEO-ellenőrzés tetején keresés minden időszakból (azonosító, cikkszám, termék); a listákban a termék neve mellett látszik.
- **Feladatlista (PDA):** az „Áttárolásra vár” cikkenként összesítve: soronként az ellenőrzött darabszám és egy üres „Átvitt” mező (beíráskor a sor kijelölődik). Több sor kijelölése után az „Átvétel” gomb egy lépésben a késztermékraktárba könyvel; az átvitt mennyiség a legrégebbi ellenőrzéstől kezdve oszlik el, a maradék a listán marad.
- **Számlálók:** a PDA főmenü- és almenücsempéinek sarkán piros körben a nyitott feladatok száma (30 mp-enként frissül, nullánál eltűnik): Feladatlista, Betárolás, Kitárolás és kiadás, Leltár, Utómunka és Selejt gyűjtő, Karbantartói feladatok, Saját bejelentéseim; a főmenükön ezek összege.
- **Asztali bal menü:** Termelés (Áttekintés, Öntéstervező, Műszak és személyzet) · Minőségügy (MEO-ellenőrzés, Hibanapló) · Raktár (Raktár (PDA), Termékkészlet, Alapanyag, Szerszámok) · Karbantartás (Feladatok, Forma-előkészítés) · Statisztikák (Kimutatások, Üzemi TV) · Beállítások (Adatimport, Törzsadatok). A Minőségügy, Raktár és Karbantartás almenüi a bal menüben vannak, az oldalon nincs külön fülsávjuk.
- Ellenőrzés: `test-wms` bővítve (azonosító felismerése, kétszeri rögzítés tiltása, keresés, cikkenkénti átvétel elosztása, számlálók). A címkefotó dekódolása a saját olvasóval kipróbálva. Helyi szerveren adatmásolaton: PDA számlálók, összesített átvétel, asztali menü.

## 56. PDA kezdőlap: három főmenü (szervercsomag 1.2.1, 2026-11-30)
- A telefonos / PDA-s felület (`/m`) kezdőlapján három főmenü van: **Raktári feladatok** (Feladatlista, Betárolás, Áttárolás, Kitárolás és kiadás, Készletlekérdezés, Leltár), **MEO feladatok** (MEO ellenőrzés, Utómunka gyűjtő, Selejt gyűjtő), **Karbantartás feladatok** (Hibabejelentés, Karbantartói feladatok, Saját bejelentéseim). A vissza gomb a főmenübe visz. A közvetlen linkek (pl. `/m#meo`) továbbra is működnek.
- A raktári „Raktári feladatok” csempe neve „Feladatlista” lett (ne legyen azonos a főmenüvel).

## 55. PDA Raktár: betárolás, áttárolás, kiadás, készletlekérdezés, leltár (szervercsomag 1.2.0, 2026-11-30)
- **Készletfőkönyv az appban** (külön D1-táblák: `wms_moves`, `wms_tasks`, `wms_lots`, `wms_counts`, `wms_config`): a készlet a könyvelt mozgások összege raktár, tárhely és tétel (raklap / MEO-sorszám / sarzs) szerint; javítás csak ellenmozgással. Nyitókészlet egyszer, a legutóbbi Excel-készletlistából.
- **Raktárak:** Csarnokraktár, Késztermékraktár, Alapanyagraktár, Selejtraktár, Úton (virtuális); tárhelyek raktáranként felvehetők (Készlet → Raktár (PDA) → Raktárak és jogok).
- **MEO → raktár:** a MEO-ellenőrzés a csarnokraktár készletébe teszi a terméket (tétel: MEO-sorszám). A jóváhagyott tétel automatikusan „Áttárolásra vár” feladat lesz (csarnok → késztermékraktár); a javításra váró és a selejt zárolt. A javítás után feloldódik, a lezárt selejt a selejtraktárba kerül; a teljes áttárolás után a MEO-tétel „Raktárban” lesz.
- **PDA (/m) Raktár menük:** Raktári feladatok (több tétel kijelölése és áttárolása egy fuvarban, részben is), Betárolás (várt beérkezés, úton lévő áru átvétele, szabad betárolás tárhellyel), Áttárolás (azonnal vagy „indítás, átvétel később” → Úton), Kitárolás és kiadás (kiszállítás összekészítése → Kiadásra kész → kiadás, részszállítással; anyagkiadás az anyagigényre, visszatárolás ugyanahhoz az igényhez, gyártási felhasználás, selejt), Készletlekérdezés (kiadható / foglalt / zárolt / úton, raktár, tárhely és tétel szerint), Leltár (raktár vagy tárhely, számolt/mért mennyiség, nulla és talált tétel, beküldés).
- **Közös működés:** vonalkód alapból, mindenhol „Kézi keresés” (cikkszám, név, raklap, sarzs); a gyűjtő mutatja a tételeket, a duplikált raklap-beolvasást jelzi; tört mennyiség (pl. 1 250,5 kg); összesítés jóváhagyás előtt; eltérő cikk, zárolt tétel és a rendelt mennyiség túllépése jelezve, a szerver ugyanígy ellenőriz.
- **Egyszeri könyvelés:** a PDA művelet-azonosítója miatt az ismételt jóváhagyás vagy újraküldés csak egyszer könyvelődik; kapcsolat nélkül a mozgás a PDA-n vár (függőben), majd könyvelődik. A forráskészlet ellenőrzése és a könyvelés egy SQL-lépés: a második raktáros a friss egyenleget látja.
- **Visszakövethetőség és jogok:** minden sorban felhasználó, időpont, cikk, tétel, mennyiség, forrás és cél, bizonylat, kézi kiválasztás jelzése. Szerepkörök a belépési név alapján (MEO, raktáros, jóváhagyó); leltárkorrekciót és ellenmozgást csak jóváhagyó könyvelhet. Amíg senkinek nincs szerepköre, mindenki mindent végezhet.
- **Gépen (Készlet → Raktár (PDA)):** készlet, feladatok (kiszállítás, várt beérkezés, anyagigény kézzel vagy Excel-bizonylatból: Bizonylatszám, Vevő/Szállító, Cikkszám, Megnevezés, Mennyiség, Mértékegység), mozgásnapló ellenmozgással, leltár jóváhagyása / visszaszámlálása, raktárak, tárhelyek, szerepkörök, nyitókészlet.
- Ellenőrzés: új `test-wms` (a teljes átvételi forgatókönyv az API-n keresztül: MEO → gyűjtő, egy fuvar részben és egészben, úton + átvétel, kiszállítás foglalással és részszállítással, 4 250,5 kg alapanyag, kétszeres és párhuzamos könyvelés kizárva, kézi keresés, leltár jogosultsággal, ellenmozgás, nyitókészlet). Helyi szerveren adatmásolaton a PDA-n két MEO-tétel áttárolva egy fuvarban, az egyik részben.

## 54. Átszervezés, tisztítás és új megjelenés (szervercsomag 1.1.0, 2026-11-30)
- **Főmenü: 15 helyett 11 menüpont, területenként egy hely.** Csoportok: Termelés (Áttekintés, Öntéstervező, Műszak és személyzet), Minőség és karbantartás (Minőség, Karbantartás), Készletek (Készlet, Szerszámok), Elemzés (Kimutatások, Üzemi TV), Beállítások (Adatimport, Törzsadatok). A terület részei a cím alatti fülsávon:
  - **Műszak és személyzet:** Beosztás · Teljesítmény (az Áttekintés korábbi „Személyzet” része, saját hónap- és gépszűrővel) · Kollégák (fényképek, munkakörök) · Műszakcsoportok · Csapatok és normák · Szervezeti ábra (ezek eddig a Törzsadatokban voltak).
  - **Minőség:** MEO-ellenőrzés · Hibanapló (eddig két külön menüpont). **Karbantartás:** Feladatok · Forma-előkészítés (eddig két külön menüpont). **Készlet:** Termékkészlet · Alapanyag. **Szerszámok:** Tárhelyek · Szerszámlista · Öntőszerszám-adatok (eddig a Termékek és szerszámok menüben) · Összeállítás · Napló.
  - **Törzsadatok:** Termékek · Gépek és öntőkarok · Kiadási címzettek · Adatmentés · Módosítási napló.
- **Duplázott gombok megszüntetve:**
  - Öntéstervező és Műszakbeosztás: egyetlen kiadási sáv a tervező tetején (állapot: piszkozat / kiadva / kiadás óta módosult, PDF, Kiadás a TV-re; lenyitva PDF-beállítások, e-mail a kiadáskor, korábbi változatok). Megszűnt a második kiadás-gomb, a második PDF-gomb, a „Kiadott terv” jelvény és a „Kiadva:” sáv. A „kiadás óta módosult” jelzés most az öntéstervnél is működik (`releaseKey`, `/api/releases?latest=`).
  - Megszűnt: a „Következő hét megtervezése” (a nyíl ugyanezt tette), a Forma-előkészítés második „Következő hét” gombja és hatástalan gépszűrője, az üres lista második „Öntésterv frissítése” gombja, az „Üzemi TV megjelenés” minden oldal fejlécében (helyette egy „Üzemi TV” link a felső sávban), a TV-beállítások saját „TV megnyitása” gombja.
  - Adatimport: a „Letöltések” csempe és oldal megszűnt (minden letöltés a saját helyén van: tervek PDF-je a tervezőkben, havi és utómunka Excel a Kimutatásokban, a gyártási előrejelzés Excel a Kimutatások → Piac Excel gombján, NormaX-minta a Termelés import-csempén, mentés a Törzsadatok → Adatmentésben). A Rendelések / Részalkatrészek / Készlet csempéken csak egy feltöltés maradt; az Alapanyag űrlap nem jelenik meg kétszer.
- **Javított hivatkozások:** a Szerszámcsere mutató a Kimutatások → Termelés nézetre visz; az alapanyagkészlet-kártya a Készlet → Alapanyag oldalra; a „Dolgozói képek” a Kollégák fülre; a Karbantartás jelvénye a folyó és a következő hét még nem előkészített cseréit számolja (nem a legutóbb nézett hetet). „Aktuális hét törlése” → „Hét törlése”, „Újrafrissítés” → „Frissítés a termelésből”, „Havi kimutatás” → „Kimutatások”.
- **Kódtisztítás:** törölve a nem használt komponensek (Letöltések, régi gyártási és előrejelzés-diagramok, import-szakasz, Törzsadatok-csempeoldal), nem használt függvények és importok; a `test-forecast-ui` (csak törölt komponenseket vizsgált) megszűnt, a `test-chart-order` a használt diagramra szűkült. A korábbi Gyártandó / Utómunka tervező adatai a tárolt állapotban szándékosan megmaradtak.
- **CSS:** kb. 4 900 sor halott stílus törölve (19 100 → 14 300 sor), postcss-szel, szelektor-egyezéssel; az élő oldalak osztálylistájával ellenőrizve. Új `tokens.css`: minden szín, méret, árnyék egy helyen, világos és sötét témára; a sötét téma generált rétege újragenerálva. Javítva: a kimutatás- és szerszámraktár-panelek színei sötét témában.
- **Új megjelenés:** olvashatóbb betűméretek (meta szöveg 12–13 px), lapos gombok (elsődleges / alap / szellem / veszély), 12 px-es kártyák vékony kerettel, kompakt fülsáv a nagy almenü-csempék helyett, mondatkezdő nagybetűs oldalsáv-csoportok, aktív menüpont kék jelöléssel, a gépek saját színe a gépszűrőn. A műszaktábla fejléce fölötti üres sáv megszűnt.
- Ellenőrzés: TypeScript hibátlan; 57 tesztből 45 sikeres, a 12 hibás ugyanaz, mint eddig. Helyi szerveren adatmásolaton minden menüpont és fül végigkattintva világos és sötét témában.

## 53. Üzemi TV: egy gép = egy dia, nagyobb csempék, zöld szabadság, aktuális/következő hét kapcsolók (szervercsomag 1.0.15, 2026-11-30)
- **Műszakbeosztás:** gépenként / munkaterületenként egy dia, a délelőttös és a délutános helyek egymás alatt (sorcímke: „Délelőtt · 1. hely”). Eddig műszakonként volt egy dia, sok sorral, ezért a csempe tartalma lelógott. A csempe vízszintes: fénykép balra, nagy név és óraszám jobbra. Szabadság: **zöld** csempe (eddig piros).
- **Öntésterv:** továbbra is gépenként; egy dián legfeljebb 8 sor, csak efölött lapoz. A terméknév 2 sorban, alatta mindig látszik a darabszám és a karoldal.
- **TV-beállítások:** négy csempe: Öntésterv · aktuális hét / következő hét, Műszakbeosztás · aktuális hét / következő hét (új kulcsok: `castingPlanNext`, `shiftPlanNext`, alapból be).
- Ellenőrzés: `test-teams-tv` bővítve (gépenkénti műszakdia, DE+DU egy dián, lapozás 8 sor felett). Helyi szerveren adatmásolaton, 1920×1080-on végignézve.

## 52. Műszakbeosztás: „Kiadás a TV-re” gomb és kiadási állapot (szervercsomag 1.0.14, 2026-11-27)
- **Kiadási sáv a hétválasztó alatt:** az állapot lehet „Piszkozat · még nincs kiadva”, „Kiadva · vN · ez látszik a TV-n” (zöld) vagy „Kiadás óta módosult · a TV a vN változatot mutatja” (sárga). Mellette a „Kiadás a TV-re” / „Újrakiadás a TV-re” gomb, megerősítéssel. A kiadás véglegesített példányt és PDF-et ment, e-mail nélkül. Címzettek és e-mail továbbra is a lenti „Műszakbeosztás kiadása, PDF és értesítés” panelen.
- A módosulást a beosztás tartalmi ujjlenyomata jelzi (`shiftsReleaseKey`, `lib/releases.ts`). A `/api/releases?with=shifts` a legutóbbi kiadott beosztást is visszaadja.
- **TV:** a műszakbeosztás csak kiadás után kerül ki. A „Nem kiadott terv is” kapcsoló már csak az öntéstervre vonatkozik.
- Ellenőrzés: `test-shift-team` bővítve, `test-teams-tv`, `test-releases` rendben. Helyi szerveren adatmásolaton: újrakiadás → zöld; módosítás → sárga; visszaállítás → zöld; a `/api/tv` a kiadott v2-t adja.

## 51. Műszakbeosztás: áthelyezve-jelölés csak egyénnél, jelölők és X a csempén (szervercsomag 1.0.13, 2026-11-27)
- **Csapat áthelyezése:** komplett csapat mozgatásakor vagy cseréjekor nincs sárga „áthelyezve” jelölés. Csak az egyetlen kollégát érintő áthelyezés kapja meg (a cserében visszakerülő egyetlen kolléga is). A már meglévő jelölés megmarad, és a csempén kézzel kivehető.
- **Csempe:** visszakerült a „Szabadság” és az „Áthelyezve” jelölőnégyzet. A jelölőkről nem indul húzás.
- **X (törlés) gomb:** eddig nem lehetett rákattintani, mert a régi stíluslap a gombot kattinthatatlanra állította (`pointer-events: none`), és csak a régi csempén engedélyezte. Most rámutatáskor kattintható, érintőképernyőn mindig látszik.
- Ellenőrzés: `test-shift-team` bővítve; helyi szerveren adatmásolaton az X töröl, a jelölő sárgára vált.

## 50. Műszakbeosztás: gépenkénti nagy csempék, csapat áthelyezése, felugró ablak javítása (szervercsomag 1.0.12, 2026-11-27)
- **Felugró ablakok:** a 44. pontban bevezetett nézetváltó animáció transzformációja miatt a rögzített (fixed) ablakok a hosszú oldal közepére kerültek (lejjebb görgetve nem látszottak). Az animáció most csak áttűnés, így minden felugró ablak a látható képernyő közepén nyílik (a Műszakbeosztásban, az Öntéstervezőben és mindenhol).
- **Új nézet:** a két külön táblázat (délelőtt / délután) helyett egy tábla gépenként / munkakörönként: színes fejléc a gép nevével és a heti létszámmal, alatta a délelőtti (DE) és délutáni (DU) helyek közvetlenül egymás alatt. Nagy csempék fényképpel, névvel, órával; a Szabadság/Áthelyezve jelölőnégyzetek lekerültek a csempéről (a csempére kattintva a szerkesztőben állíthatók), a szabadság zöld, az áthelyezés sárga csempe. Húzással áthelyezés és csere, hely hozzáadása/törlése a sor elején (egér fölé víve) változatlanul.
- **Csapat áthelyezése:** minden gép fejlécén „Csapat áthelyezése”: párosok egy kattintással (gépkezelő csapatok) vagy egyes kollégák, célgép, napok (egész hét egy gombbal), és „Csere” – ekkor a célgépen ugyanabban a műszakban dolgozók a felszabaduló helyekre kerülnek. A kollégák a saját műszakjukban maradnak, a mozgatott beosztások „áthelyezve” jelölést kapnak (`moveTeamShifts`, `lib/shift-planning.ts`; új teszt: `test-shift-team`).
- **Kiadott beosztás és PDF:** a teljesen üres sor (egyik napon sincs beosztás) és a teljesen üres műszak nem jelenik meg a PDF-ben (a TV már eddig is elhagyta).
- Ellenőrzés: helyi szerveren adatmásolaton: új tábla, csapatcsere Ferry ↔ Orex egész hétre (10 beosztás), az ablak lejjebb görgetve is a képernyő közepén; a PDF-előnézetben nincs üres sor.

## 49. Üzemi TV: öntésterv és műszakbeosztás nagy csempékkel, jövő hét is (szervercsomag 1.0.11, 2026-11-27)
- **Jövő hét a forgóban:** az aktuális hét mellett a következő hét **kiadott** öntésterve és műszakbeosztása is megjelenik („Öntésterv · jövő hét (11.30–12.04)”). Piszkozat a jövő hétről nem kerül ki.
- **Öntésterv nagy csempékkel:** gépenként, egy dián legfeljebb 6 sor (öntőkar + szerszámhely; egy kar szerszámhelyei együtt), lapozva („1/2”). Csempe: nagy terméknév (a „TEST” előtag nélkül), darab és karoldal, a törzsadat termékképe jobbra, a szerszámcsere sárga kerettel és címkével, egymásra szerelt szerszámnál „1./2. szerszám”. A kettéosztott cellában a két tétel egymás alatt. Az egész héten üres gép nem kap diát.
- **Műszakbeosztás nagy csempékkel:** műszakonként (délelőtt, délután) az összes műszakhely egy táblában, dián legfeljebb 6 sor; csempe: nagy fénykép, név, óra; szabadság és áthelyezés jelölve.
- A dia mérete a képernyőhöz igazodik (nem görget). Új fájl-részek: `ReleaseBoard` (`app/tv/page.tsx`), `lib/tv-screens.ts` átírva, az `/api/tv` válasza `nextSnapshots` és `planImages` mezővel bővült.
- Ellenőrzés: `test-teams-tv` és `test-releases` igazítva/átmegy; helyi szerveren adatmásolattal kiadott aktuális és jövő heti tervvel 1920×1080-on végignézve.

## 48. Két szerszám egymásra szerelve egy szerszámhelyen (szervercsomag 1.0.10, 2026-11-27)
- **Öntéstervező:** foglalt szerszámhelyen választható: „Foglalt helyen: felülírás” vagy **„Egymásra szerelve (2 szerszám egy helyen)”**. Ez utóbbi a meglévő termék mellé teszi az újat: a csempe kettéoszlik („1. szerszám” / „2. szerszám (egymáson)”), mindkettő egész nap öntődik, semmi nem íródik felül. Több napra is működik; ahol a hely üres, ott egész csempe lesz. Egy helyen legfeljebb két tétel lehet.
- **Gyors út:** a csempe új „rétegek” ikonja (a kettéosztás ikonja mellett) ugyanerre a helyre, egymásra szerelés módban nyitja a szerkesztőt.
- Új mező: `Plan.stacked` (a kettéosztott csempe „a”/„b” fele, de nem szerszámcsere). Törléskor és áthelyezéskor a társa újra egész csempe lesz.
- **Frissítés a termelésből:** az egész nap együtt öntött, előző nap vagy a tervben egymásra szerelt termékek ugyanazon a szerszámhelyen, két félként maradnak, és nem számítanak szerszámcserének (a cserét most a szerszámhely összes előző napi termékéhez méri).
- Ellenőrzés: `test-plan-sync` bővítve (egymásra szerelés két napra, nincs felülírás, egy szerszámhely, harmadik tétel elutasítva; termelési frissítés megtartja, nem csere); helyi szerveren a tervezőben végigpróbálva.

## 47. Feladatok felvétele gépen, határidő, öntéstervi szerszámcserék a karbantartásban (szervercsomag 1.0.9, 2026-11-27)
- **„+ Új feladat” a MEO és a Hibabejelentések fülön:** gépen is felvihető feladat; új sorként jelenik meg, és kijelölve megnyílik. MEO: termék (cikkszám vagy név, törzsadatból választható), darab, gyűjtő (Jó/Javításra vár/Rossz), hiba, csapat, prioritás, határidő, leírás. Karbantartás: mire vonatkozik, gép/forma/eszköz, típus (új: Megelőző karbantartás, Ellenőrzés), prioritás, határidő, felelős, leírás.
- **Prioritás és határidő a listákban:** mindkét táblában állítható (a lejárt határidő piros, a mai narancs); a sorrend: nyitottak elöl → prioritás → határidő → (karbantartásnál) a vezető sorrendje. A telefonos részletekben is látszik.
- **Öntéstervi szerszámcserék automatikusan a karbantartói listán (`lib/field-plan.ts`):** minden szerszámcsere tegnaptól +7 napig feladat lesz („Szerszámcsere – forma előkészítése”, a csere napja a határidő, holnapi vagy korábbi csere: magas prioritás, „öntésterv” jelöléssel). A terv változását követi (nap, kar, termék, forma), a tervből kikerült cserét indoklással elutasítja. Kétirányú: a Forma-előkészítésben „Előkészítve” → a feladat kész; a karbantartó „Elkezdem” / „Kész” → az öntéstervben „Folyamatban” / „Előkészítve” (a módosítási naplóban is).
- Ellenőrzés: `test-field` bővítve (határidő, prioritás, sorrend, terv→feladat, tervváltozás, elutasítás, kész-állapot); helyi szerveren adatmásolaton: teszt-szerszámcseréből HB-feladat lett, a „Kész” az öntéstervben „Előkészítve”-t állított; gépen felvett MEO- és karbantartási feladat új sorként megjelent.

## 46. Élő kamerás vonalkód, HTTPS, offline működés (szervercsomag 1.0.8, 2026-11-27)
- **Vonalkód (valódi címke: TEST CS-650 fix, Code 128, „202040002”):** a fotón a sávok elmosódnak/szélesednek, ezért az olvasó most két módszerrel illeszt (elemszélesség és él-él távolság), és a bizonytalan jelek kombinációi közül az ellenőrzőjellel helyeset fogadja el. A beküldött fotón a vonalkód sorainak ~90%-a olvasható (korábban csak néhány). A fotó mért sávjai bekerültek a `test-field` tesztbe.
- **HTTPS ugyanazon a porton (8460):** a szerver az első bájtból dönt (http vagy TLS). Saját helyi tanúsítványkiadó és szervertanúsítvány, tisztán Node-dal (`10_Szerver/lib/tls-cert.js`, ECDSA P-256, 800 napos szervertanúsítvány); a http-n használt címek (pl. 192.168.11.141) automatikusan bekerülnek a tanúsítványba. Letöltés: `/_hd/tanusitvany`.
- **Élő kamerás olvasó (`app/live-scanner.tsx`):** https-en a „📷 Vonalkód” gomb a kamerát nyitja, keretben olvas (Android Chrome beépített olvasójával, különben a saját dekóderrel), rezeg és kitölti a mezőt; lámpa kapcsoló, ha a telefon tudja. http-n marad a fotós olvasás, és a program felajánlja a https címet.
- **Offline (`app/field-offline.ts`):** kapcsolat nélkül a MEO-rögzítés, a hibabejelentés, az állapotváltás, az üzenet és a fotó a telefon tárhelyén (IndexedDB) vár; a felső sáv mutatja, hány tétel vár; a kapcsolat helyreálltakor (15 mp-enként és az „online” eseményre) sorrendben elküldi. A szerver a telefon azonosítói (clientId, opId) alapján az újraküldést nem rögzíti kétszer. A törzsadatok és listák helyi másolata kapcsolat nélkül is látszik.
- **Teljes offline (oldal újranyitása kapcsolat nélkül):** service worker (`public/m-sw.js`, hatókör `/m`) – csak akkor működik, ha a telefonra telepítik a HD-Termelés tanúsítványát (a böngésző el nem fogadott tanúsítványnál nem engedi).
- Ellenőrzés: tsc hibátlan; http és https ugyanazon a porton, ellenőrzött tanúsítvánnyal; helyben: szerver leállítva → MEO rögzítés a telefonon tárolva → szerver vissza → automatikusan, egyszer bekerült; kétszeri küldés és kétszeri üzenet egyszer rögzül. Valódi telefonon az élő kamera még nincs kipróbálva.

## 45. Telefonos MEO és karbantartási hibabejelentő (szervercsomag 1.0.7, 2026-11-27)
- **Telefonos felület: `http://192.168.11.141:8460/m`** (ugyanazzal a belépéssel). Csempék: MEO ellenőrzés, Hibabejelentés, Raktári / Utómunka / Selejt gyűjtő, Karbantartói feladatok, Saját bejelentéseim.
- **MEO:** vonalkód beolvasása (kézi/PDA-olvasó a mezőbe, vagy 📷 fotóról – saját Code 128 / EAN-13 dekóder, ellenőrzőösszeggel; `lib/barcode.ts`), a cikkszámból a termék neve (2-es/3-as cikkszám utótaggal is), darabszám, minősítés három csempével (Jó – zöld → raktári gyűjtő; Javításra vár – sárga → utómunka gyűjtő; Rossz – piros → selejt gyűjtő), hiba (gyakori hibák + leírás), gyártó csapat vagy egyéni kolléga(k), fotók. A kijavított termék a raktári gyűjtőbe kerül tovább.
- **Hibabejelentés:** mi ment tönkre (öntőgép/kar, öntőforma, kézi szerszám, egyéb), hibatípus, leírás, fotók. A karbantartók prioritás és a vezető sorrendje szerint látják; „Elkezdem” / „Kész” + visszajelzés.
- **Oda-vissza kommunikáció:** minden tételen üzenetváltás és eseménynapló; a bejelentő a „Saját bejelentéseim” alatt látja az állapotot és a válaszokat (20 mp-enként frissül).
- **Vezetői fülek:** „MEO · minőségellenőrzés” (Termelés csoport) – gyűjtők oszlopokban, jó-arány, hibaokok/csapatok/termékek szerinti statisztika, kereshető lista, részletek; „Hibabejelentések” (új Karbantartás csoport, a Forma-előkészítéssel) – prioritás, sorrend (↑↓), felelős kiosztása, ütemezés, elutasítás, javítási idő mediánja, statisztika.
- **Tárolás:** külön `field_items` adatbázistábla (soronként, ütközésmentes mentés; nem a nagy munkaterület-állapotban), fotók a képtárban (`field-photos/…`, a telefonon 1600 px-re kicsinyítve).
- Ellenőrzés: új `test-field` (vonalkód méretezve/zajjal/fordítva/elforgatva, hamis olvasás nélkül; gyűjtők közti mozgás; prioritás; statisztika); helyi szerveren telefonméretben végigpróbálva: MEO rögzítés → utómunka → üzenet → „Kijavítva” → raktári gyűjtő; hibabejelentés fotóval, prioritás- és sorrendváltás a vezetői fülön. Valódi telefonnal és valódi címkével még nincs kipróbálva.
- **Önfrissítés javítása:** a Portainer „Recreate” megtartja a konténer régi indítási parancsát (`node server.js`), ezért az indító nem futott. Most a `server.js` maga adja át a vezérlést az indítónak (`chooseEntry`), így a parancstól függetlenül működik; helyben a régi paranccsal is kipróbálva (1.0.7 → 1.0.8). Élesen az 1.0.7 Portaineren telepítve; ezután a `frissites` mappás út használható.

## 44. Egyszerűsítés és új megjelenés (szervercsomag 1.0.6, 2026-11-27)
- **Öntéstábla magától frissül:** minden termelési import után (kézi vagy hálózati mappás) az importált napok közül az aktuális és az előző hét napjai a tényleges öntés szerint frissülnek, napra pontosan (`syncImportedDays`, `lib/production-import.ts`). Régebbi napot nem ír át. A kézi gomb neve „Újrafrissítés a termelésből” (másodlagos gomb); a régi „Terv igazítása a termeléshez” gomb és panel megszűnt.
- **Fedélbeállítás a Termékek oldalon:** fedél nevű terméknél „Fedél öntése”: automatikus (név szerint) / a testtel együtt / saját szerszámhelyen. Az öntéstábla-frissítés ezt használja (`CatalogItem.lid`).
- **Menü:** Termelés (Áttekintés, Minőségügy) · Tervezés (Öntéstervező, Műszakbeosztás, Forma-előkészítés) · Készletek · Kimutatások (Havi kimutatás, Üzemi TV) · Beállítások (Termékek és szerszámok, Törzsadatok, Adatimport – alapból összecsukva).
- **Havi kimutatás:** a Top az Összefoglalóba, a Termékek a Termelésbe került (Összefoglaló, Termelés, Kollégák, Minőség, Piac + Prezentáció).
- **Megjelenés (`app/design.css`):** modern rendszerbetű (Segoe UI), lágyabb kártyák és árnyékok, egységes gombok és beviteli mezők fókuszkerettel, áttetsző rögzített felső sáv, táblázatsor-kiemelés, aktív menüpont jelölő, finom nézetváltó animáció; világos és sötét témában. Bal alul a bejelentkezett név és Kilépés (`/api/me`).
- **Önfrissítés hálózati mappából:** `…\hd-import\frissites`-be másolt csomag → telepítés az adatkötetre, újraindulás; két sikertelen indulás után visszaállás (`indito.js`, `lib/self-update.js`, Dockerfile CMD). Csak azonos függőségű csomagot telepít.
- **Tesztek:** a tesztfuttatók Windows alatt is futnak (36 helyett 43/56 sikeres); a maradék 13 a korábbi okok miatt hibás (hiányzó mintafájlok, kettős React-példány a tesztcsomagban, régi elvárások).
- Ellenőrzés: tsc hibátlan, build sikeres; helyi szerveren végignézve az Áttekintés, Havi kimutatás, Öntéstervező világos/sötét témában; önfrissítés helyben kipróbálva (1.0.6 → 1.0.7 telepítés, újraindulás, „ok” jelzés).

## 43. Öntéstábla: szerszám a helyén marad; fedél nélküli darabszámok (szervercsomag 1.0.5, 2026-11-27)
- **Hiba (Frissítés a termelésből):** a szerszámhelyeket a napi kezdési sorrend szerint osztotta ki, így a változatlanul futó szerszám is másik helyre került (pl. Orex-3: CS-650 Fix hétfőn 1., kedden 2. hely), és minden napot szerszámcserének jelölt.
- **Javítás (`lib/plan-sync.ts`):** a nap első terméke ugyanarra a helyre kerül, ahol az előző öntési napon futott (`lastOnArm`, 14 napra visszamenőleg, kettéosztott csempénél a csere utáni termék). Szerszámcsere csak akkor, ha azon a helyen előző nap más termék volt; ha a karnak nincs előző tervtétele (pl. hétfő), az előző öntési nap termelési adata dönt.
- **Automatikus beosztás (`lib/arm-history.ts`):** a termelésből frissített „TEST …” tétel is az adott termék folytatásának számít; előbb a már futó termékeket helyezi el, így új termék nem foglalja el a helyüket.
- **Fedél a kimutatásokban:** a külön öntött fedél sehol nem számít leöntött darabnak (`productionTotal`, kollégák/csapatok darabja a `resolveEmployeeDay`-ben). Példa, 2026. október: 2638 → 1702 db; a karszám és a normateljesítés (karszám alapú) nem változik. A régi, terméknév nélküli összesítő napjainál a fedél nem ismerhető fel. A Terv–tény továbbra is tartalmazza a fedeleket (a tervben is szerepelnek).
- Ellenőrzés: valós adatmásolaton a 11.23–24-i Ferry-1/Orex-1/Orex-3 sorrend és cserék helyesek; új teszt a felcserélésre; `test-reports` és `test-teams-tv` az új szabályokhoz igazítva; tsc hibátlan, build sikeres.

## 42. Üzemi TV átdolgozása (szervercsomag 1.0.4, 2026-11-26)
- **Minden dia egy képernyő:** a dia tartalmát a program a képernyőhöz igazítja (szükség esetén kicsinyít), görgetés sehol nincs. Nagyobb feliratok, KPI-címkék, számok.
- **Karszám és darabszám:** csak az aktuális év hónapjai, nagy számokkal és hónapnevekkel.
- **Gépenkénti bontás (Ferry, Orex, RisingSun):** Hatékonyság és gépek, Kollégák teljesítménye, Előrejelzés – gépenként külön dia (`serverExecutive(..., machine)`).
- **Szerszámcserék a héten:** gépenként külön diák (6 csere/dia), igazított oszlopok.
- **Napi teljesítmény gépenként:** igazított kártyák; **napi teljesítmény csapatonként:** gépenként külön dia, nagy csapatképekkel; utómunkás, karbantartó, raktáros és minőségügyes csapatok kiszűrve (`lib/tv-data.ts`).
- **Új dia – Csapatteljesítmény (éves):** január 1-től napjainkig, normateljesítés szerint rangsorolva (`team-report` `yearly`).
- **Napi normateljesítés:** kártyák csapatképekkel, csak gépkezelő csapatok.
- **Havi legjobb csapat:** 1. hely nagy képpel külön dián; 2–3. hely közös dián; a többi rangsor képekkel.
- **Szervezeti felépítés** a „munkakörök” dia helyett: vezetőnként egy dia a közvetlen beosztottakkal és képekkel (a műszakcsoportok kibontva, a csoport nevével).
- Ellenőrzés: tsc hibátlan, build sikeres; helyi szerveren valós adatmásolattal, 1920×1080 felbontáson mind a 34 dia végignézve, oldalgörgetés egyiken sincs.

## 41. Hálózati (http) elérés javítása, napi frissítés ikon (szervercsomag 1.0.3, élesítve 2026-11-26)
- **Hiba:** a szerveren („crypto.randomUUID is not a function”) nem működött az öntéstábla-frissítés és minden, ami új azonosítót vagy fájl-ellenőrzőösszeget készít. Ok: a böngésző a `crypto.randomUUID`-t és a `crypto.subtle`-t csak biztonságos oldalon (https / localhost) adja, a szervert pedig sima http-n, IP-címmel érjük el.
- **Javítás:** minden oldal betöltésekor egy kiegészítés pótolja őket, ha hiányoznak (`lib/crypto-polyfill.ts`, `app/layout.tsx`): UUID a `crypto.getRandomValues`-ból, SHA-256 saját megvalósítással. A meglévő böngészőfunkciót nem írja felül. Új teszt: `test-crypto-polyfill` (SHA-256 egyezik a Node-éval 0–123 457 bájtig).
- **Napi frissítés ikon:** az Öntéstervezőben az aktuális héten minden nap fejlécében (a mai napig) ⟳ ikon: csak azt az egy napot írja át a termelés szerint, a többi nap és a következő napok érintetlenek (`syncPlansWithProduction(..., { onlyDate })`).
- Ellenőrzés: helyi szerveren a gép hálózati IP-címén (nem biztonságos oldal): UUID és SHA-256 működik, a napi és a heti frissítés hiba nélkül; `test-plan-sync` bővítve (csak egy nap). Élesítve: Portainer build + Recreate.

## 40. Aktuális készlet: 0 nélkül / csak 0, csökkenő sorrend (szervercsomag 1.0.2, élesítve 2026-11-26)
- A „Készlet” szűrő gombsor lett darabszámmal: **Mind · 0 nélkül · Csak 0 · Negatív** („0 nélkül” = minden, ami nem 0).
- Rendezés: szempont (Név, Mennyiség, Cikkszám) + **Csökkenő ↓ / Növekvő ↑** kapcsoló, minden szempontra; azonos értéknél név szerint. A korábban mentett szűrőbeállítás automatikusan átalakul.
- Ellenőrzés: `test-stock-list` bővítve; helyi szerveren a valós adatokkal: 0 nélkül 112 tétel csökkenő sorrendben (51 000 … 1), csak 0: 127 tétel.

## 39. Aktuális készlet nézet (szervercsomag 1.0.1, élesítve 2026-11-26)
- Új menüpont: **Készlet és szerszámok → Aktuális készlet** (`app/stock-list.tsx`, `lib/stock-list.ts`). A legfrissebb készlet-Excel (SharePoint „KeszletOsszesito” export: Cím = cikkszám, Termeknev, Keszlet) tételei listában, a termék képével (törzsadatból: azonos cikkszám, a 2→3 cikkszám-pár, vagy név a „TEST ” előtag nélkül), mennyiséggel és egységgel.
  - Fejléc: fájl, készletnap, betöltés ideje; összesen / készleten / nincs készleten.
  - Szűrők: keresés (név, cikkszám), típus a cikkszám első jegye szerint (Öntött félkész 2…, Késztermék 3…, Alapanyag 1…, Egyéb) darabszámmal, készlet (van / 0 / negatív), kép (van / nincs), rendezés (név, legtöbb/legkevesebb elöl, cikkszám). A szűrők a böngészőben megmaradnak.
- **Csak a legfrissebb:** a készletfájl dátuma a fájlnévből jön („Készlet 11.26.xlsx” → 2026-11-26; évszám nélkül az aktuális év, ha jövőbe esne, az előző), különben a fájl módosítási ideje. Régebbi fájl nem írja felül a frissebb készletet (a már betöltött készletnél is a fájlnév dátuma számít).
- **Mappás import (szerver):** az ismétlődő cikkszámok összeadódnak, az üzenet felsorolja őket (pl. „1 ismétlődő cikkszám összeadva: 101010015”). Az Adatimport ablakban továbbra is külön engedély kell.
- Ellenőrzés: új `test-stock-list`; tsc hibátlan; helyi szerveren a valós adatok másolatával (239 tétel, 15 kép); élesben a „Készlet 11.24.xlsx” és „Készlet 11.26.xlsx” a hálózati mappából beolvasva, a 11.26 az aktuális.
- Élesítés menete: webes build → `node scripts/csomag.mjs` → Portainer: Images → Build (Upload, `hd-termeles-szerver:latest`) → Containers → hd-termeles → Recreate (Re-pull ki). Az adatok a kötetben maradnak.

## 38. Szerver: írható importmappák (élesítve az 1.0.1-gyel)
- Hiba (2026-11-26): a `\\192.168.11.141\hd-import` almappáiba (termeles, rendelesek …) nem lehetett másolni. Ok: a szerver rootként hozta létre őket, a Samba pedig az 1000-es felhasználóként ír.
- Élesben javítva a konténer konzoljából: `chown -R 1000:1000 /import` – mind a hat almappa írható (ellenőrizve a gépről).
- A szerver (`10_Szerver/server.js`) mostantól a létrehozott figyelt mappákat a megosztás felhasználójának adja (`HD_IMPORT_UID`/`HD_IMPORT_GID`, alapból 1000), 775-ös joggal.
- Üzembe helyezés, 2026-11-25: a stack fut a 192.168.11.141 gépen (Portainer), az asztali program adatai átköltöztetve (az üres szerver-adatbázis megmaradt `adatbazis-ures-20261125` néven).

## 37. Szerver-üzemmód (Docker/Portainer), szervercsomag 1.0.0
- Új mappa: `HD-Termelés/10_Szerver` – a program Electron nélkül, szerverként (Linux/Docker vagy Node), a cég hálózatán böngészőből: `http://192.168.11.141:8460`. Telepítési útmutató: `10_Szerver/OLVASS_EL.md`; csomag: `10_Szerver/kiadas/hd-termeles-szerver-1.0.0.tar.gz` (Portainer: Images → Build → Upload), stack: `docker-compose.yml`.
- Az asztali program központi módjának részei közösek (`09_Asztali_alkalmazas/lib`: worker-indítás, jelszavas belépés névvel + munkamenetek, mappafigyelés). Új, opcionális kapcsolók (az asztali működés változatlan): `startWorker({ fetchImpl })`, `createProxy({ routes, inject })`.
- **Import a szerveren:** a figyelt mappákba érkező fájlokat a szerver maga dolgozza fel, böngésző nélkül, ugyanazokkal a függvényekkel, mint az Adatimport (`lib/server-import.ts` → `import-bundle.mjs`, `scripts/bundle-server-import.mjs`); revízióütközésnél friss adattal újrapróbálja.
- **Böngészős híd** (`/_hd/hid.js`, a HTML-be illesztve): az Adatimport csempék, „Összes import frissítése”, „Öntéstábla frissítése a termelésből” böngészőből is a szerver mappáit használják; a figyelt mappa a szerveren lévő útvonallal állítható.
- **Hálózati feltöltő mappa:** a stack egy Samba-konténert is indít: `\\192.168.11.141\hd-import` (termeles, gyartasi-lista, rendelesek, keszlet, reszalkatreszek, alapanyag).
- **Átköltözés:** az asztali program `adatok` mappáját a megosztás `atkoltozes` mappájába másolva az első indításkor átveszi (csak üres szerveren).
- Beállítás környezeti változókkal: `HD_JELSZO` (kezdő jelszó), `HD_MAPPA_*`, `HD_PORT`; parancssorból: `node server.js jelszo | mappa | port | allapot`. Napi mentés (30 marad), naplózás a konténer naplójába.
- Webáruház a szerverről: `lib/outbound.js` – hiányzó köztes tanúsítványnál a kiállító címéről (AIA) pótolja, az ellenőrzés bekapcsolva marad.
- Ellenőrzés (Windowson, Node-dal, a valós adatbázis másolatán): belépés (hibás jelszó 401, belépés nélkül 401), híd beillesztve, 154 tervtétel betöltve; a figyelt mappába tett „11.24 tv.xls”-t a szerver magától importálta (36 öntési sor időponttal); böngészőből az Adatimport és az öntéstábla-frissítés (4 csere, 7 fedél) működött; webáruházas ár és kép letöltve; átköltözés üres adatmappába működött. **A Docker-kép építése és a Samba-megosztás még nincs kipróbálva** (itt nincs Docker).

## 36. Szerszámcsere kettéosztott csempével, fedelek a terméken (asztali 2.6.5)
- **Időpont a termelési importban:** a „Munka kezdete” oszlop (nem kötelező mező) alapján a csoportok első és utolsó szerelési időpontja is mentődik (`Actual.start/end`). Az öntéstábla-frissítés gomb, ha a hét soraiban még nincs időpont, a hét fájljait újraolvassa.
- **Szerszámcsere napközben = kettéosztott csempe:** ha egy karon egy termék utolsó szerelése után legalább 30 perccel kezdődik egy másik termék, az szerszámcsere ugyanazon a helyen: a csempe két fele „Csere előtt” (régi termék) | „Csere után” (új termék, szerszámcsere jelöléssel). Nem nyílik új szerszámhely; a kar szerszámhelyeinek száma az egyszerre futó termékek száma (`Plan.half`, `armDaySlots`).
  - Kézzel is: a csempén a ⇄ gomb („Szerszámcsere aznap”) kettéosztja, és az új termékhez megnyitja a tervezőt. Fél csempe törlésekor a másik fél újra egész.
  - A frissítés után a hét üresen maradt szerszámhelyei megszűnnek (a kar minimuma alá nem).
- **Fedelek a termékükkel:** a fedél a saját termékével egy szerszámban öntődik, ezért a terméke csempéjére kerül („+ fedél (db)”, `Plan.lids`; párosítás azonos DN-méret és kar szerint). Kivétel, saját szerszámhellyel: DN600 fedél lapos / átemelő / univerzális, DN700 fedél, Polytech, Optika Trade.
- Ellenőrzés: `test-plan-sync` bővítve (időpont, fedél, csere, egy sor két féllel); a teljes tesztkészlet: 54-ből a régi 12 hiba, új hiba nincs; tsc hibátlan; a valós „11.24 tv.xls” alapján Ferry-4/5: síkaljú szerelvényakna → vízóraakna (+fedél) egy helyen, Ferry-2 és Ferry-1 egy-egy csere; helyi szerveren import → frissítés → kettéosztott csempék, felesleges sorok megszűntek.

## 35. Öntéstábla-frissítés javítása (asztali 2.6.4)
- **Hibajavítás:** a 2.6.3-ban a beolvasás után a csempék nem kerültek a helyükre. Ok: a mentés a gomb megnyomásakori (a beolvasás alatt elavult) revízióval ment, a szerver ütközésként elutasította, és ez nem jelent meg. Most a frissen betöltött állapot revíziójával ment; ha mégsem sikerül, hibaüzenetet ír.
- **Csak az aktuális hét fájljai:** a gomb már nem olvassa végig a teljes termelési mappát. Az asztali program `importAll(kind, { since, onlyNew })` kapcsolója: csak az aktuális hét hétfője óta módosult, még be nem olvasott (vagy azóta megváltozott) fájlok kerülnek sorra; a statisztikákhoz már beolvasottak kimaradnak, ha nincs új, azonnal a tábla frissítése jön.
- **Mi számít öntésnek:** csak a „Szerszám szerelés” munkafázisú sorok és a Gép költséghely (kar) mező (a „Szerszám betöltés”, a kemencébe küldés és az utómunka nem). Munkafázis nélküli régi soroknál a „Termék” típus. Ugyanez a „Terv igazítása a termeléshez” javaslatainál.
- A történeti termelési adatok is figyelembe veszi (ha a hét adata már oda került).
- Ellenőrzés: `test-plan-sync` (betöltés-sor kizárva), `test-plan-align`, asztali `test-auto-import` (since/onlyNew) sikeres; tsc hibátlan; a telepített program adatbázisának friss, csak olvasott másolatán a 11.23–24-i 46 öntés a tényleges karokra került, ütközés nélkül.

## 34. Öntéstábla frissítése a termelésből (asztali 2.6.3)
- **„Öntéstábla frissítése a termelésből”** gomb (Öntéstervező, hétválasztó sor): az asztali programban előbb beolvassa a figyelt termelési mappát (pl. „11.24 tv.xls”), megvárja a feldolgozást, majd az **aktuális hét** minden olyan napját a **mai napig**, amelyről van termelési adat, a ténylegesen öntött termékekre és karokra írja át (`lib/plan-sync.ts`):
  - a jó karon lévő tervtétel marad, darabszáma a tényleges;
  - a rossz karra tervezett tétel átkerül a tényleges karra (pl. kézzel Ferry-1, a termelés szerint Ferry-3) – a gyártási lista-kapcsolat, a szerszám és a karoldal megmarad;
  - a tervben nem szereplő öntés új tervtételként kerül be (a termék törzsadatához és a jóváhagyott lista sorához kapcsolva, ha név szerint megtalálja; „TEST ” előtag nélkül párosít);
  - az aznap nem öntött tervtétel törlődik – a mai napon nem, mert a mai adat még hiányos lehet;
  - az áthelyezett termék a hét további napjain folytatódó tervtételei is átkerülnek a tényleges karra (ha a cél hely szabad), csere nélkül.
  - Szükség esetén új szerszámhely nyílik a karon. Mentés előtt összesítő megerősítés (áthelyezések, új, törlés, további napok); a naplóban kiadott hétnél „KIADÁS UTÁNI VÁLTOZÁS”.
- Ellenőrzés: új `test-plan-sync`; tsc hibátlan; valós adaton (11.23) 23 öntés tervtételként, ütközés nélkül; helyi szerveren a „11.24 tv.xls” importja után a gomb 23 új tervtételt mentett.

## 33. Terv igazítása a termeléshez (asztali 2.6.2)
- **„Terv igazítása a termeléshez”** gomb (Öntéstervező, a hétválasztó sorában): a termelési import „Termék” soraiból (nap, Gép költséghely = kar, termék) megnézi, melyik termék melyik karon ment, és összeveti a hét tervével (`lib/plan-align.ts`).
  - Ha egy termék a tervezett karon nem ment, de máshol igen, javaslatot ad: a tervtétel és ugyanazon a helyen a hét további napjain folytatódó tervtételei (a következő más termékig, vagy amíg a termelés szerint az eredeti karon nem megy) átkerülnek a tényleges karra, szabad szerszámhelyre; ha nincs szabad hely, új helyre.
  - Ha a termék több karon ment és ezek egyike a tervezett, az egyezésnek számít. Párosítás név szerint („TEST ” előtag, kis-/nagybetű, írásjel nélkül).
  - Jóváhagyás: javaslatonként jelölőnégyzet (alapból mind), „n áthelyezés jóváhagyása”; csak ezután ment. A tervtétel megjegyzése: „Igazítva a termelési import szerint (nap: régi kar → új kar)”. Kiadott hétnél a naplóban „KIADÁS UTÁNI VÁLTOZÁS”.
  - Tájékoztatásként felsorolja a tervben nem szereplő gyártásokat.
- Ellenőrzés: új `test-plan-align`; tsc hibátlan; valós 11.23-i termelési adatokon szándékosan elcserélt karokkal: 23 tervtételből 21 egyezés, 2 helyes áthelyezési javaslat.

## 32. Öntésterv-csempe elrendezése (asztali 2.6.1)
- A csempén a szöveg (terméknév, szerszám, szerszámcsere-állapot) balra, sortöréssel; a termékkép jobbra, nagyobb (a csempe szélességéhez igazodva, legfeljebb 72 px). A név legfeljebb 3 sor.
- Minden tervcsempe egyforma magas (168 px), a tartalom nem lóg rá a darabszámra és a szerszámcsere-jelölőre. Sötét témában is olvasható állapotszín.
- Benne van a 2.6.0 utáni `readOnly` javítás is (napi darab mező).
- Ellenőrzés: tsc hibátlan; helyi szerveren 1920 px szélességben mérve: kép jobbra 72 px, szöveg balra, átfedés nincs, minden csempe 168 px.

## 31. Kijelölt tételek tervezése, napi darab, folytatás, termékkép a csempén (asztali 2.6.0)
- **Kijelölés tervezésre** (Jóváhagyott gyártási lista): soronkénti jelölőnégyzet és „összes látható” jelölő a fejlécben; a **„Kijelölt tételek tervezése (n)”** gomb csak ezeket tervezi (az „Automatikus beosztás” helyett). A kész/nem tervezem jelölés (kék pipa) ettől független.
- **Napi db** oszlop: soronként beírható a napi öntendő darab (mentve, `orderData.dailyQty`); üresen Ferry/Orex 7, RisingSun 3 db/nap. A + gombos kézi tervezés is ezt ajánlja.
- **Folytatás:** ha a termék az elmúlt két hétben (vagy a hét korábbi napján) már ment valamelyik karon, ugyanazon a karon és szerszámhelyen folytatódik a hét első szabad napjától, szerszámcsere nélkül és ugyanazzal a szerszámmal/karoldallal, amíg el nem éri a kívánt darabszámot. Ha a hely közben foglalt, a karelőzmény szerinti karra kerül.
- **Szerszámcsere csak délelőtt:** egy szerszámhelyen egy napon egy termék; az új termék mindig nap elején kezd, ezért a csere a délelőtti műszakra esik. A csempén „Szerszámcsere délelőtt · előkészítendő”, a tervtétel megjegyzése „szerszámcsere délelőtt”.
- **Termékkép az öntésterv csempéjén** (jobb felső sarokban, ha a terméknek van képe).
- Ellenőrzés: `test-arm-history` bővítve (kijelölés, napi darab, RisingSun 3, folytatás csere nélkül, egy hely/nap); tsc hibátlan; helyi szerveren a kijelölés, a gomb és a napi darab mentése kipróbálva.
- Kiadás után (forrásban, a következő kiadással megy ki): a napi darab mezője mentés közben `readOnly`, nem `disabled` – így a `test-casting-list` „nullás sorok is tervezhetők” ellenőrzése ismét sikeres. A 2.6.0 működését nem érinti.

## 30. Karelőzmény és automatikus öntésbeosztás (asztali 2.5.9)
- **Karelőzmény · régi öntéstervek** (Termékek): a régi Excel-öntéstervek (pl. „Öntésterv 2026.xlsx”, „ÖNTÉS 2022.xlsx”, több fájl egyszerre) szürke karoszlopaiból (F1–F5 = Ferry-1–5, O1–O3 = Orex-1–3, RA–RC = RisingSun-A–C; régi „Ferry 1” alak is) kiolvassa, melyik termék melyik karon és hányszor volt (`lib/arm-history.ts`, `CatalogItem.arms`). Párosítás név szerint (ékezet, írásjel, „TEST ” előtag nélkül); súly- és számcellák kimaradnak. A jóváhagyott gyártási lista még törzsadat nélküli, de előzménnyel bíró tételei új termékként kerülnek be. Előnézet után ment.
  - A terméklistában a név alatt: a kar formája (Egyenes / L alakú) és a leggyakoribb karok.
  - Valós adatokon (a két fájl, 52 960 karbeosztás, 1160 név): mind a 178 termék párosítva, +13 új a gyártási listáról.
- **Automatikus beosztás** (Öntéstervező → Jóváhagyott gyártási lista): a hét még tervezendő, pipálatlan tételei a karelőzmény szerinti karokra (a ritka, 3-nál kevesebb vagy 3% alatti előfordulás elírásnak számít), szabad szerszámhelyre, egymást követő napokra kerülnek; a mai naptól és a tervfedezettől. Egy szerszám egy napon csak egy helyen; napi mennyiség a termék legutóbbi tervéből (különben 7 db), az utolsó nap a maradék. Mentés előtt összesítő megerősítés; a meglévő tervtételek nem változnak; a nem elférő és az előzmény nélküli tételeket felsorolja.
  - Valós adatokon (2026-11-23-i hét): 16 termék, 36 napi tervtétel, 1 előzmény nélküli tétel, ütközés nélkül.
- Ellenőrzés: új `test-arm-history`; tsc hibátlan; a casting/catalog/planner tesztek sikeresek (a 2 régi hiba változatlan); helyi szerveren import → mentés → lista → automatikus beosztás végigpróbálva.

## 29. Jóváhagyott gyártási lista hetenként, törlés gomb (asztali 2.5.8)
- **Lista törlése** gomb (Öntéstervező → Jóváhagyott gyártási lista): megerősítés után a teljes listát és a jelöléseket törli, az import gombbal új lista kezdhető. A már betervezett öntéstervek megmaradnak; a törölt lista az előzmények közé kerül.
- **Hetenkénti lista:** az importált lista ahhoz a héthez tartozik, amelyiket importkor nézed (`OrderSnapshot.week`). Új hét tervezésekor a hely üres („Üres · új importra vár”), és jelzi, melyik héten volt az utolsó lista. Címke nélküli régi listánál a tervfedezet hete számít; péntek–vasárnapi importnál a következő hét.
- Ellenőrzés: tsc hibátlan, `test-casting-list` és `test-casting-fast-marks` sikeres; helyi szerveren import → következő hét üres → törlés kipróbálva.

## 28. Csapatok a műszaktervezőben, szerszámcsere-grafikon (asztali 2.5.7)
- **Automatikus kitöltés (Műszaktervező):** a gépkezelő csapatok tagjai mindig együtt kerülnek be: ugyanaz a nap, műszak és terület, egymás melletti helyeken. Ha a társ már be van osztva aznap, mellé kerül. A munkakör szerinti beosztás változatlan: a gépkezelő párok Ferry/Orex/RisingSun gépre, a raktáros/karbantartó/utómunkás párok a saját területükre. Csapattagot a program nem tesz egyedül, idegen mellé; ha a pár nem fér el együtt, „csapat: nem fért el együtt” jelzéssel a be nem osztottak közé kerül. A később létrehozott csapat visszamenőleg is érvényes.
  - Valós adatokon (másolaton, 2026-11-30-i hét, 8 csapat): mind a 8 pár együtt, 0 szétválasztás.
- **Szerszámcserék grafikon:** nem lóg ki a keretből; egy hónapig napi, hosszabb időszaknál havi oszlopok.
- Ellenőrzés: `test-auto-shifts`, `test-shift-groups` sikeres, tsc hibátlan; a grafikon helyi szerveren „Teljes” (havi) és „Előző hónap” (napi) nézetben, vízszintes túlcsordulás nélkül.

## 27. Cikkszám-import, webáruházas árak (asztali 2.5.6)
- **Cikkszám-import · cikktörzs** (Termékek): a vállalatirányítási cikktörzs-export (Megnevezés, Cikkszám/Kód, Tömeg, Termékcsoport, ME, Eladási ár nettó/bruttó) alapján név szerint kiegészíti a termékeket: cikkszám, tömeg, termékcsoport, mértékegység, listaár (`lib/erp-import.ts`, `CatalogItem.erp`). Előnézet: párosított / nem párosított / azonos cikkszámú névváltozatok; csak megerősítés után ment.
  - Duplázódó megnevezés (kis-/nagybetű, ékezet, „TEST ” előtag) csak egyszer kerül a cikkek közé; a cikktörzsben ismétlődő megnevezésnél az első sor számít. A sérült ő/ű karakterek (õ/û) javítva.
  - Valós adatokon („Cikkszámok 2026.11.25.xls”, 868 cikk): 101 termék párosítva, 20 névváltozat kihagyva, 57 párosítatlan; utána 119 termékre fut a kép- és árbetöltés.
- **Árak a webáruházból**: a `tartalydepo.hu/spd/<cikkszám>/` termékoldal ármezői (listaár nettó/bruttó, akciós ár nettó/bruttó) → `CatalogItem.webPrice`; a terméklistában „Webáruházi ár” oszlop (akció jelöléssel, linkkel), ennek hiányában a cikktörzs listaára.
- **Hibajavítás:** a kép-/árbetöltés mentése „Ismétlődő törzsadat-azonosító vagy cikkszám” hibával állt le, mert több terméknév ugyanarra a cikkszámra futott. Most cikkszámonként egyszer kér le és egy tételt ment (`upsertBySku`).
- Ellenőrzés: Electron-folyamatban az árletöltés (6,3 m³ tartály: 558 900 / 709 803 Ft, akció 486 000 / 617 220 Ft), a cikkszám-import a valós fájllal; tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba.

## 26. Webáruházas képek javítása (asztali 2.5.5)
- A 2.5.4-ben a telepített programban egy kép sem töltődött be („97 terméket kerestem, egyikhez sincs kép”). Ok: a tartalydepo.hu nem küldi el a köztes tanúsítványt; az Electron Node-os fetch-e ezt nem pótolja („unable to verify the first certificate”). A sima Node-os próba azért nem mutatta, mert más futtatókörnyezet.
- Javítás: a worker külső kéréseit Electronban a Chromium hálózatkezelője intézi (`electron.net.fetch`, `outboundFetch` a `lib/server.js`-ben), amely a Windows tanúsítványtárát használja és pótolja a hiányzó láncszemet. A tiltott fejlécek (host, content-length stb.) kiszűrve.
- Ellenőrzés a valódi Electron-folyamatban, a lefordított programmal: két kép betöltve, a helyettesítő kiszűrve.

## 25. Termékképek a webáruházból (asztali 2.5.4)
- **Termékek › „Képek a webáruházból”** gomb: a kép nélküli termékekhez a tartalydepo.hu-ról tölti be a fő képet cikkszám alapján (`/api/catalog/web-images`, `lib/web-product-images.ts`).
  - Cikkszám: a katalógusból, vagy a termék neve alapján a készlet- és rendelési listákból (a „TEST ” előtag nélkül is).
  - A 2…-es gyártott termékhez a 3…-as kész termék képét is megnézi (pl. TEST DN400 FEDÉL 201111700 → 301111700).
  - Az áruház nem létező cikkszámra 1260 bájtos helyettesítő GIF-et ad: csak valódi JPEG/PNG/WebP (3 KB – 2 MB) képet fogadunk el.
  - A kép katalógus-mellékletként mentődik (új katalógustétel jön létre, ha még nem volt; megjegyzés: a forrás). A tételnél törölhető.
- A valós adatokon mérve: 178 termékből 101-nek ismert a cikkszáma, ebből 23-hoz van kép a webáruházban (aknák, fedlapok, 1–6,3 m³ tartályok). A tartalyazonnal.hu-n nincs cikkszám, név szerint nem párosítható megbízhatóan (a próba fedélhez aknát adott), ezért kimaradt.
- **Asztali program:** a worker külső kéréseit a Node intézi (`outboundService` a `09_Asztali_alkalmazas/lib/server.js`-ben). A beépített motor Windowson nem fogadta el a szerverek tanúsítványláncát („TLS peer's certificate is not trusted”); ez minden külső lekérést érintett.
- Ellenőrzés: a lefordított programmal, az asztali indítóval végponttól végpontig (két valódi kép betöltve, a helyettesítő kép kiszűrve). tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba.

## 24. Napi bontás, összecsukható blokkok, munkafázis-összevonás (asztali 2.5.3)
- Havi termelés: időszakváltáskor automatikusan napi bontásra áll, ha az időszak legfeljebb ~2 hónap (eddig csak az első megnyitáskori időszak számított, ezért az „Előző hónap” havi oszlopot mutatott).
- Kimutatás-blokkok (`ReportBlock`) és vezetői diák összecsukhatók; csukva a tartalom be sem töltődik. Alapból nyitva csak a fő blokkok (pl. Termelésnél a Havi termelés); a kiegészítők (évek összevetése, hatékonyság, gépek és öntőkarok, szerszámcsere, terv–tény, fedelek, utómunka dolgozónként, napi csapatbontás, termékkilátások) csukva indulnak.
- Utómunka: a „Dabas-készremunkálás” és a „Készremunkálás-műanyag” egy munkafázis, „Készremunkálás” néven (`canonicalPhase`).
- tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba.

## 23. Top csempe, görgetésmentes havi diagramok (asztali 2.5.2)
- **Top** csempe a Havi kimutatásban: minden toplista egy helyen, címmel, rácsban, kollégáknál és csapatoknál fotóval. Listák: top 10 öntött termék, kolléga · karszám, utómunka-termék, öntőkar · beküldött karszám, kolléga · öntött termék, csapatok · öntött termék / karszám / szerszámcsere, szerszámcsere karonként és kollégánként, kolléga · utómunka.
  - Új számítások: `employee-loads`, `tool-arms`, `tool-employees` (`buildToplists`), csapatlisták `teamRank` (a dolgozó adott napi csapata; a később létrehozott csapatok visszamenőleg érvényesek, `retroTeamState`).
  - Kollégalisták: csak aktív kollégák, a rangsorolás előtt szűrve (így 10 aktív kolléga látszik).
  - A Termelés „Top öntőkarok” és a Termékek „Top utómunka-termékek” blokkja a Top csempébe költözött.
- **Havi/napi termelés diagramjai** fix rajzlappal, a saját ablakukat kitöltve: nincs vízszintes görgetés; sok oszlopnál a felirat ezresben (pl. 3,5e).
- Tesztek: `test-product-reports` (8 toplista), `test-chart-order` (görgetésmentes diagram) frissítve. tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba. Csapatlisták a valós adatokon ellenőrizve (2026. október: Csávás + Horváth 959 db / 423 kar / 25 csere).

## 22. Havi kimutatás rendezése (asztali 2.5.1)
- **Minden kimutatás egyszer, a saját csempéje alatt** (`lib/report-views.ts`):
  - Összefoglaló: főmutatók + 13 havi trend (a hatékonyság, csapatok és évek-összevetés már csak a saját helyén).
  - Termelés (gépkarszámok, statisztikák): havi/napi termelés, hónapok évenként, hatékonyság és gépmegoszlás, gépek és öntőkarok, top öntőkarok, szerszámcserék, terv–tény.
  - Termékek (öntött termékek): top 10, növekedés/csökkenés, utómunka-termékek, fedelek.
  - Kollégák (emberi rész): egyéni teljesítmény, csapatok, utómunka dolgozónként (a Termelésből átkerült; a külön „Top kollégák · utómunka” lista megszűnt, mert ugyanezt mutatta), csapatok napi bontásban.
  - Minőség, Piac, Prezentáció változatlan.
- **Számok az oszlopok felett** minden oszlopdiagramon (13 havi trend, előrejelzés, havi/napi termelés, hónapok évenként, selejtarány, utómunka); a diagramokat ismétlő „Adatok táblázatban” részek megszűntek, a gépmegoszlás sávjain az abszolút érték is látszik.
- **Kollégafotók** (`use-employee-photos.ts`): egyéni teljesítmény, utómunka dolgozónként (fotós sávlista), csapatgrafikon és napi csapatbontás (a két tag fotója).
- 13 havi trend: a karszám, darab és alapanyag egymás mellett, azonos méretben; a grafikonok magassága korlátozott (vetítésben is).
- Ellenőrzés: tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba; helyi szerveren minden nézet végignézve (blokkok egyszer, feliratok, avatarok).

## 21. Áttekintés, kimutatások, Adatimport átdolgozás (asztali 2.5.0)
- **Alapanyagkészlet:** a mértékegység nélküli 101…-es készletsorok kg-nak számítanak (`rowUnit`), így a csempék összegeznek. Új grafikon az Alapanyagkészlet menüben: színcsoportok és anyagonkénti készlet (`material-stock-chart.tsx`).
- **Hatékonyság:** alapanyag/darab és alapanyag/kar részleges lefedettségnél is, csak az alapanyag-exporttal lefedett napokon (`materialCoveredDates`).
- **Személyzet:** csak aktív kollégák (archiváltak nélkül) a kolléga-toplistákban, az egyéni teljesítményben és az utómunka dolgozónkénti nézetében (`isActiveEmployee`). Kompakt létszámnézet: összesen, műszakcsoport-sáv, munkakör-chipek.
- **Csapatok:** csapatonként összesített darab és karszám grafikonon (Kollégák, Összefoglaló). Ha a csapatok később kezdődnek, mint az időszak, visszamenőleg a legkorábbi összeállítással és normával számol, ezt a nézet jelzi (`retroTeamState`).
- **Adatimport:** a csempék alapból összecsukva, rajtuk az utolsó fájl, ideje, sikeres/hibás darab; kattintásra nyílik. „Összes import frissítése” gomb (minden figyelt mappa), a beolvasás végén összesítő visszajelzés. Rugalmas fejléc-keresés (`lib/header-match.ts`): ékezet/írásjel nélkül, ismert változatok, kulcsszót tartalmazó egyedi oszlop; több alkalmas lapnál a legtöbb sort tartalmazó.
- **Havi kimutatás:** napi oszlopok egy hónapnál (`managementDays`); „Hónapok évenként” (minden hónapban az évek oszlopai, karszám és darab); Szerszámcserék blokk (Áttekintés és Termelés); toplisták nem lógnak ki; utómunka tételes lista összecsukva; Összefoglaló: főmutatók, 13 havi trend, hatékonyság, csapatok, évek összevetése.
- **Előrejelzés:** gépenként rétegzett oszlopok a következő 6 hónapra (`machineForecast`), „Várható gazdasági növekedés %” mező (gépenként mentve a böngészőben), 6 havi összegek.
- **Termékkilátás:** tömör lista nyitott/legyártott/becsült sávokkal és várható éves növekedéssel (utolsó 12 hónap az előző évekhez, `SalesRow.growth`).
- **Rendelésállomány:** vezetői nézet: nyitott igény, rendelések/vevők, 60 napnál régebbi igény, top termékek, top vevők, rendelések kora, új rendelések havonta, állomány alakulása (ha van előzmény).
- **Prezentáció:** vetítéskor a dia arányosan kicsinyítve mindig egy képernyőre fér; táblázatos részletek rejtve.
- **Öntéstervező:** rendezett sorfej: kar neve és formája, másolás/törlés ikongombok, szerszámhely-chip saját törlő X-szel.
- Ellenőrzés: tsc hibátlan, 51 tesztből ugyanaz a 12 régi hiba; valós adatokon (másolaton) ellenőrizve készlet, hatékonyság, csapatok, kollégák, rendelésállomány; helyi szerveren végignézve az Áttekintés, Adatimport, Öntéstervező és Havi kimutatás nézetei.

### Ismételt beolvasás
- Ismételt beolvasás nem duplikál: a termelés a fájlban lévő napokat lecseréli, a rendelés/készlet/részalkatrész/gyártási lista az aktuális állapotot cseréli, az alapanyag a teljesen lefedett időszakot cseréli, azonos fájlt nem vesz fel újra.

## Ellenőrzés
- TypeScript: hibátlan. Build: sikeres. Prettier-ellenőrzés: rendben.
- Tesztek: 48-ból 36 sikeres. A 12 hibás az eredeti v65 kódon is hibázik (hiányzó mintafájlok, kettős React-példány a tesztcsomagban, Linuxra írt futtatók).
  - Új tesztek: `test-tool-storage`, `test-executive-report`. Ez utóbbi a valós történeti adatokon fut.
  - A `test-shift-groups`, `test-dashboard-refresh` és `test-report-date-range` jelölőelvárásait az új csempés és chipes felülethez igazítottam.
- Automatikus import: végponttól végpontig kipróbálva a lefordított asztali programmal, külön tesztadatmappában.
  - A figyelt mappába másolt termelési Excel bekerült az adatbázisba.
  - A már feldolgozott fájlt nem töltötte be újra; a második új fájlt betöltötte.
- A kimutatásokat, a szerszámraktárat (raktár, tárhelyek, betárolás, áthelyezés gépre, napló) és a menüt helyi fejlesztői szerveren, mintaadatokkal néztem meg, asztali és mobil szélességben. Élesben még nincs kipróbálva.
