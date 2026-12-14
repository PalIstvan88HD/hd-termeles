# HD-Rotatech · Termelés és tervezés

Privát, magyar nyelvű termeléstervező alkalmazás. React/Vinext, Cloudflare Workers és D1, valamint R2 képtárolás. A hitelesítést és a hozzáférést a Sites biztosítja. Jelenleg a tulajdonos fér hozzá; új felhasználó engedélyezése külön hozzáférés-kezelési lépés.

## Funkciók

- Heti öntésterv, napi bontásban, 3 gép és 11 öntőkar. Az egyenes karok: Ferry-1, Ferry-3, Orex-3, RisingSun-B. A többi L alakú.
- Oldalanként több szerszám/termék, opcionális célmennyiség. Sárga szerszámcserejelzés, kiadás és változásnapló, előző heti másolás cserejelzés nélkül.
- Külön délelőtti/délutáni heti műszakbeosztás, munkahelyekkel, szabadsággal, tervezett és tényleges órákkal, külön kiadással.
- Forma-előkészítési feladatok, előkészítési állapot és külön elvégzett csere jelölés.
- NormaX CSV-import: UTF-8/Windows-1250, elválasztó felismerése, fejléc megkeresése, ékezetnormalizálás, validáció, előnézet, egész napos csere, visszavonás.
- 2025-től visszamenőleges, napra pontos dátumtól–dátumig kimutatás, gépenként összecsukható karadatok, havi összesítő szerszámcsere-oszloppal, havi/éves oszlopdiagram és azonos adatsorból készülő kördiagram, időszakra szűrt CSV, nyomtatás/PDF a böngészőn keresztül; teljes JSON-mentés és visszatöltés.
- D1-adatmentés optimista verzióellenőrzéssel. A közös állapotot kisebb tárolási egységekre bontja; minden mentés tranzakciós és naplózott.

## Adatátvétel

Az induló adatok a felhasználó által csatolt fájlokból származnak:
- Öntésterv 2026.xlsx: 2026.10.26-tól kitöltött napi terv, a napi első oszlopból (a második az elhagyott délutáni ismétlés). A karoldal és célmennyiség nincs feltételezéssel kitöltve.
- Műszakbeosztás 2026.xlsx: 2026.10.26–11.13 közötti kitöltött bejegyzések, külön munkaterületi helyek. A 8 órás tervezett nap induló feltételezés, szerkeszthető; tényleges órák nincsenek becsülve. A szabadságot tartalmazó, név nélküli cellák név nélkül maradnak.
- 11.03/04/05 tv.xls: 2026.11.03–05 napi aggregátumok. Leöntött termék: 128, 129, 129 (összesen 386), a meglévő riport munkafázis-szűrését követve.
- Logó: a vállalat hivatalos honlapja, https://hd-rotatech.hu/wp-content/uploads/2025/05/Rotatech_logo_white-scaled-e1747820688467.png

A teljes történeti gyűjtő 113 396 munkabejegyzését feldolgoztuk: 2025.01.06–2026.11.05. A csak olvasható történeti alapadat nap/kar/fázis összesítéseket tartalmaz a lib/history.json fájlban, személyes és termékmegnevezési adatok nélkül. A GET /api/state hitelesített válaszában érkezik, nem a klienscsomag része és nem írja felül a már mentett terveket. Az új napi importok a dátumaikra elsőbbséget kapnak; a történeti alap és az új import nem adódik duplán össze. Összes történeti karszám: 22 298; rögzített termékdarab: 44 699. 2025 novemberére nincs Szerszám szerelés fázis a csatolt forrásban; a termékadatot a kimutatás hiányzóként, nem nullaként jelzi. Az éves összeg ebben az évben csak a rögzített hónapok termékadatát tartalmazza. A régi ÖNTÉS 2022 archívum nincs aktív tervként átvéve. Az import ebben a változatban CSV; közvetlen XLS/XLSX feltöltés még nincs.

## Mutatók és korlátok

A karszám a Kemencébe küldés munkafázisok Beírt darabszám összege, nem a különböző karazonosítók száma vagy a termékdarabok száma. A termékszám a Szerszám szerelés munkafázis Beírt darabszám összege; nem az összes munkafázis összege és nem minősített jótermék. Azonos öntvény több művelete nem kerül termékként összeadásra. A felhasználó megerősítette a két munkafázis üzemi jelentését: egy kemencébe küldéshez több termékdarab is tartozhat.

A tervteljesítés a rögzített havi célhoz viszonyít; csak teljesen számszerűsített tervtételeknél jelenik meg. A tervezés teljességét (minden szükséges nap/termék szerepel-e) a felhasználónak kell ellenőriznie. Nincs automatikus kapacitásoptimalizálás, szerszámkompatibilitási vagy közös kemencekapacitás-ellenőrzés. A karok darabszáma eltérő termékösszetétel esetén nem közvetlen hatékonysági rangsor. Nincs OEE.

A betöltések teljes napokat cserélnek, ezért résznapot nem szabad teljes napi export helyett feltölteni. Az import visszavonása törli az adott betöltés jelenlegi adatait; a korábban lecserélt napi importokat nem hozza vissza; a csak olvasható történeti alapadat ismét érvényesül az adott napokra. Mentés letöltése javasolt nagy cserék előtt. A kérésenkénti adatkorlát 8 MB; nagy történeti adatállományhoz külön import- és adatmodell-bővítés szükséges.

## Ellenőrzés és fejlesztés

- `node --experimental-strip-types scripts/test-domain.mjs`: import és naptár tesztek. Ha a szülőmappában elérhető a normax-test-fixtures.json, a három eredeti napi exportot is egyezteti.
- `node --experimental-strip-types scripts/test-reports.mjs`: a 23 havi összeg, a karonkénti és gépenkénti bontások, a többtermékes kar, a hiányzó fázis, a nulla mennyiség és az átfedő importok egyeztetése.
- A történeti alap újragenerálása: `python scripts/prepare-history.py INPUT.xlsx lib/history.json`. Ez olvasási művelet az eredeti fájlon.
- `node node_modules/typescript/bin/tsc --noEmit`
- Építés: a Sites build-site.mjs belépőpontjával.
- A séma változásait Drizzle-migrációkkal kell hozzáadni. Az alkalmazás kéréskezeléskor nem hoz létre táblát.

A helyi böngészős előnézet infrastruktúrája a létrehozáskor nem volt elérhető; a vizuális és böngészős működésellenőrzés ezért külön ellenőrizendő.

## Kimutatás időszakokkal és összehasonlítással

A fő szűrő, a Diagramok és a Havi összesítő dátummezői ugyanazt a kezdő és záró dátumot állítják; ezért minden adatnézet következetesen ugyanarra az időszakra vonatkozik. A határnapok beleszámítanak, a határhónapok csak a kijelölt napokat tartalmazzák. Az alapnézet az utolsó adatos hónap, a Teljes időszak gomb a teljes elérhető tartományt választja ki. Hibás vagy fordított tartománynál nem jelennek meg korábbi szűrésből visszamaradt eredmények.

Az Összes év összehasonlítása gomb kiválasztja a teljes forrásidőszakot és az éves bontást. Az éves nézetben minden év egy oszlop. A diagramok közös mutatója választható: karszám, termékdarabszám vagy szerszámcserék. A kördiagram közvetlenül az oszlopdiagram alatt helyezkedik el, azonos időszakértékekből készül; az időszakok részesedését mutatja, különböző fizikai mutatókat nem ad össze. Érték- és aránytáblázat is tartozik hozzá. A törthónapokat és éveket nem vetítjük teljes időszakra.

A gépes tábla mindhárom gépnél alapból csukott. A gépnév melletti natív gomb nyitja/csukja a karonkénti sorokat; aria-expanded és aria-controls jelöli az állapotot. Az összesítéseket a nyitottság nem befolyásolja. A nyomtatás a választott nyitottságot követi.

A szerszámcserék száma a Szerszámcsere NormaX-fázis beírt mennyisége, nem a tervező sárga jelöléseinek száma. A havi oszlop, az időszaki összesítés, a diagram és a CSV ugyanebből a számításból származik. A nem rögzített fázist továbbra is üres jel (—), a rögzített nulla mennyiséget 0 jelöli.

További teszt: `node --experimental-strip-types scripts/test-period-reports.mjs` — napi határértékek, évhatár, részidőszakok, gép/kar-szűrés, szerszámcsere-mennyiségek, hibás dátumok, diagram- és kördiagramösszegek, valamint a történeti 23 hónap egyeztetése. A történeti szerszámcsere-összeg 995.

## Napi dolgozói nézet és dolgozói képek

Az Áttekintés elején napra, gépre és dolgozóra szűrhető statisztika jelenik meg, betűrendben. A lenyitható dolgozói sorok a névhez rögzített gépeket és karokat mutatják, a kemencébe küldött karok és a termékdarabok külön összegeivel. Az oszlopdiagram karszámra vagy termékdarabszámra állítható. A személyi hozzárendelés a NormaX Alkalmazott oszlopa, nem a tervezett műszakbeosztás. Nincs teljesítményrangsor vagy automatikus személyértékelés.

A csak olvasható lib/employee-history.json a felhasználó által kért személyenkénti napi összesítést tartalmazza: 113 396 eredeti munkabejegyzésből 19 866 nap/név/kar/fázis összesítés, 24 külön forrásnév. Ezt a szerver az /api/employees/stats végponton csak a kiválasztott napra adja vissza, hitelesítés után. A teljes történeti személyi adatállomány nem kerül a klienscsomagba. Újragenerálás: `python scripts/prepare-employee-history.py INPUT.xlsx lib/employee-history.json`.

Az új CSV-import megőrzi az Alkalmazott oszlopot, és dolgozónként is csoportosít. Az összesített üzemi számok változatlan számításból származnak. Az eredeti három induló import esetén a történeti személyi bontás kizárólag az eredeti seed-batch azonosítók és az összes gép/kar/fázis mennyiség egyezése után használható. Más, dolgozóneveket nem tároló korábbi importnál nem következtetünk személyekre: a névhez nem rendelt mennyiségek külön jelennek meg, és teljes, Alkalmazott oszlopos újraimport szükséges. Névazonosítás: NFC, szóközök egységesítése és kisbetűs kulcs; különböző ékezetű vagy eltérő neveket nem egyesítünk találgatással.

A Törzsadatok / Dolgozói képek panelben a dolgozót kézzel kell kiválasztani, majd JPEG/PNG/WebP képet feltölteni. A böngésző a kép közepéből 512×512 JPEG profilképet készít; ez eltávolítja az eredeti fájlmetaadatokat is. Eredeti fájl: legfeljebb 10 MB; szerveroldali képfájl: legfeljebb 2 MB és JPEG/PNG/WebP aláírás. SVG nem engedélyezett. Nincs arcfelismerés vagy automatikus fénykép-név párosítás. A kép a műszakbeosztásban és a dolgozói statisztikában ugyanabból a hozzárendelésből látszik; kép nélkül monogram jelenik meg.

A képfájlokat a BUCKET R2-kötés tárolja véletlen objektumkulccsal. A névhez rendelés külön employee_photos D1-táblában van, a 0001-es séma-migrációval. A képet csak hitelesített /api/employees/photo kérésen keresztül lehet lekérni; nincs nyilvános képtár vagy közvetlen objektum-URL. A kép lecserélése új objektumot hoz létre. A Hozzárendelés eltávolítása az aktív indexbejegyzést távolítja el, a korábbi objektumot nem törli véglegesen. A JSON-adatmentés nem tartalmazza a képfájlokat, és visszatöltése nem módosítja a külön tárolt képhozzárendeléseket.

Ellenőrzés: `node --experimental-strip-types scripts/test-employees.mjs` — név/napi/gépes bontás, több termék egy karhoz, név nélkül maradt mennyiségek, CSV-névmegőrzés, ellenőrzött seed-visszakötés, 486 nap egyeztetése a történeti üzemi számokhoz, képformátumok és méretkorlátok. A böngészős előnézet infrastruktúrája továbbra sem állt rendelkezésre; az élő képfeltöltés és vizuális működés böngészős végponttól végpontig ellenőrzése nem történt meg.

## Egyéni napi karszámcélok

Az Áttekintés / Napi dolgozói nézet Napi cél kiírása gombjával cél adható meg a kiválasztott dátumra, dolgozóra és öntőgépre. Az alapnorma Ferry esetén 7 kar/öntőkar a teljes, kétműszakos napra; Orex esetén 8 kar/öntőkar két műszak együtt; RisingSun esetén 4 kar/öntőkar egy műszakban. A kétműszakos számok a teljes napra, nem automatikusan egy dolgozóra értendők.

Számított egyéni cél = előre kijelölt öntőkarok száma × karonkénti teljes napi alap × vállalt műszakok / alapnorma műszakszáma. A rábízott karokat a műszakvezető választja ki; a ténylegesen használt karokból nem állítunk elő automatikus felelősségi kört. A dolgozó, a gép és a műszakszám automatikusan a műszakbeosztásból érkezik. A karonkénti alap és a végső napi karszám is átírható; a közvetlen cél felülírja a képletet. A számított tört értékeket nem kerekítjük automatikusan egész karra. Példa: 5 Ferry-kar egy műszakban 5 × 7 × 1 / 2 = 17,5 kar; ezt a vezető átírhatja például 18-ra.

A mentett cél a meglévő közös State employeeTargets mezőjében tárolódik, a mentés meglévő verzióellenőrzésével. A dátum, dolgozó, gép, kijelölt karok, műszakszám, alapnorma, végső cél és indoklás egy snapshot; az import vagy más dolgozó célmódosítása nem írja át. A számított cél műszakszáma a beosztás változását követi, a közvetlenül átírt egyedi napi célérték viszont megmarad. Az employeeTargets és a targetHistory a JSON-adatmentés része, új adatbázistábla nem szükséges. A szerver ellenőrzi a dátumot, az öntőkar-gép párokat, az egyediséget, az értékek tartományát és a számított cél egyezését. A szerver bélyegzi a módosítás idejét és végrehajtóját, és az előző/következő teljes célbeállítást is eltárolja, legfeljebb 2000 célmódosításig. A kliens által megadott módosító vagy naplótartalom nem írja felül a szerver történetét.

A dolgozói sor és a lenyitott gépes részletek Elérte / Még nem érte el / Nincs napi cél / Hiányos gépcél / Nincs rögzített tény / Nincs elvárás állapotokat használnak, mindig szövegesen is. A százalékot gépenként, tény / elvárt alapján számoljuk. Több gép esetén a teljes állapot minden rögzített gépcél teljesülését megköveteli; egy másik gép többlete nem fedi el az elmaradást. Nem karos munkaterülethez nincs automatikus karszámnorma. Nulla elvárásnál nincs százalékszámítás vagy automatikus 100%. Hiányzó személyi tényadat nem minősül sikertelen teljesítésnek.

A napi karszám-diagram a tény és az elvárt oszlopot együtt mutatja. Cél csak hiánytalan gépcél-lefedettség esetén kerül az összevont dolgozói elvárt oszlopba. Termékdarabszám nézetben nem jelenik meg a karszámelvárás. Előre, tényadat nélküli napra is menthető cél; az ilyen dolgozó megjelenik a célértékkel és a Nincs rögzített tény állapottal. Ez leíró célkövetés, nem automatikus foglalkoztatási döntés vagy személyi rangsor.

Tesztek: `node --experimental-strip-types scripts/test-targets.mjs` — megadott normák, egy/két műszak, több kar, tört cél, egyedi felülírás, teljesítés határértékei, hiányzó cél/tény, nulla cél, többgépes részleges cél és szerveroldali validáció. A böngészős előnézet ebben a környezetben továbbra sem volt elérhető.

## Automatikus géphozzárendelés a beosztásból és összecsukható Áttekintés

A lib/roster.ts a kiválasztott nap aktív Beosztva / Próbanap soraiból készít dolgozó–öntőgép hozzárendelést. A szabadságot, betegséget és név nélküli helyeket nem kezeli aktív gépbeosztásként. Egy dolgozó ugyanazon gép és műszak több munkahelyén csak egy műszaknak számít. Más-más műszakokban különböző gépre is lehet beosztva; ugyanazon műszakban két különböző öntőgép ütközést jelent, amelyet pontosítani kell. A beosztás F1/O1 jellegű slotjai munkahelyek, nem öntőkarok.

Az egyéni napi cél szerkesztőjében nincs szabadon megadandó gép vagy műszakszám. Csak aznapra beosztott dolgozó–gép párokból lehet választani; a műszakszám csak olvasható, automatikusan követi a beosztást. Ha nincs megfelelő beosztás, közvetlenül megnyitható a kiválasztott nap műszakbeosztása. A gépen belüli karfelelősség külön pontosítható, mivel ezt a meglévő beosztás nem tartalmazza; a gép összes karja egy gombbal kijelölhető. A végső cél továbbra is felülírható.

A mentés szerveroldalon is összekapcsolja a célokat a beosztással. A számított cél műszakszáma és ebből számított értéke frissül, ha a beosztás változik, a normatív alap és a kijelölt karok alapján. A kézzel beírt végső elvárás nem számolódik újra, de a hozzátartozó műszakszám frissül. Minden célváltozás az előző és következő snapshotokkal naplózott. Áthelyezés vagy beosztástörlés nem visz át célt egy másik gépre és nem törli a régi céladatot: a beosztáshoz kötött korábbi cél az adott beosztás nélkül nem aktív. Az új folyamat előtt rögzített történeti, kézi célok megmaradnak olyan személy/nap esetén, amelyhez egyáltalán nincs beosztási adat.

A dolgozói nézet a beosztott kollégákat tényadat nélküli napokon is megjeleníti. A kártyán külön szerepel a Beosztás és a NormaX-ban rögzített gép; a beosztásból nem készül termelési tényadat. A gépkapcsolat és az egy/két műszak teljesen automatikus; az elvárást nem lehet egy tévesen kézzel megadott géphez kötni az új felületen.

Az Áttekintésen alapból csak a fő havi mutatók és a négy összecsukott szekció látható: Napi dolgozók, beosztás és célok; Termelési diagramok; Gépenkénti részletek; Létszám és munkaidő. A dolgozói nézeten belül a napi oszlopdiagram, a dolgozói részletek és az alapnormák is külön nyithatók. A zárt szekciók tartalma nem mountolódik, így a napi API és a diagramok csak megnyitáskor indulnak el. A nyomtatás a nyitott szekciókat követi.

Tesztek: `node --experimental-strip-types scripts/test-roster.mjs` — gép- és műszakfelismerés, duplikált munkahelyek, távollét, többgépes nap, ütközések, normafrissítés, egyedi cél megőrzése, áthelyezés/törlés és tervezett dolgozó tényszámok kitalálása nélkül.
