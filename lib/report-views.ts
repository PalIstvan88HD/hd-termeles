// A Havi kimutatás kategóriái (csempék az oldal tetején). Külön modul, hogy a menü a kimutatás kódja nélkül is betöltődjön.
// Minden kimutatás pontosan egy kategóriában szerepel. (A korábbi „Top” az Összefoglalóba, a „Termékek” a Termelésbe került.)
export type ReportView = 'overview' | 'production' | 'quality' | 'people' | 'market' | 'presentation';
export const reportViews: { key: ReportView; label: string; hint: string }[] = [
  {
    key: 'overview',
    label: 'Összefoglaló',
    hint: 'Főmutatók, a 13 havi karszám- és darabtrend, és minden toplista (termékek, kollégák, csapatok, karok).',
  },
  {
    key: 'production',
    label: 'Termelés',
    hint: 'Havi/napi termelés, évek összevetése, hatékonyság, gépek és karok, szerszámcsere, terv–tény, termékek és fedelek.',
  },
  {
    key: 'people',
    label: 'Kollégák',
    hint: 'Egyéni teljesítmény fotóval, gépkezelő csapatok, utómunka dolgozónként, napi csapatbontás.',
  },
  {
    key: 'quality',
    label: 'Minőség',
    hint: 'Selejtarány havonta, hibaokok Pareto-sorrendben, MEO: selejt és javítandó darabban, értékben, csapatonként, kollégánként.',
  },
  { key: 'market', label: 'Piac', hint: 'Előrejelzés gépenként, termékkilátások, rendelésállomány.' },
  { key: 'presentation', label: 'Prezentáció', hint: 'Diák kiválasztása, vetítés teljes képernyőn, PDF.' },
];
