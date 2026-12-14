import {
  Factory,
  Users,
  TrendingUp,
  ShoppingCart,
  Package,
  Layers3,
  Wrench,
  CalendarDays,
  BarChart3,
  Mail,
  GitBranch,
  ShieldCheck,
  Database,
  Camera,
  Trophy,
  Table2,
  Gauge,
  ClipboardCheck,
} from 'lucide-react';
export function sectionIcon(title: string) {
  const t = title.toLocaleLowerCase('hu');
  return /diagram|grafikon/.test(t)
    ? BarChart3
    : /részlet|táblázat/.test(t)
      ? Table2
      : /összesítő|főmutató|teljesítmény/.test(t)
        ? Gauge
        : /terv–tény|terv-tény/.test(t)
          ? ClipboardCheck
          : /szervezet/.test(t)
            ? GitBranch
            : /e-mail|értesítés|tervkiadás/.test(t)
              ? Mail
              : /munkakör|kolléga|dolgozó|létszám|személy|műszak/.test(t)
                ? Users
                : /kép|fénykép/.test(t)
                  ? Camera
                  : /trend|előrejelzés|várható/.test(t)
                    ? TrendingUp
                    : /értékesítés|rendel|marketing/.test(t)
                      ? ShoppingCart
                      : /alapanyag|készlet/.test(t)
                        ? Package
                        : /szerszám|utómunka|karbantart/.test(t)
                          ? Wrench
                          : /top|legjobb|rangsor/.test(t)
                            ? Trophy
                            : /havi|időszak|dátum/.test(t)
                              ? CalendarDays
                              : /adat|mentés|napló/.test(t)
                                ? Database
                                : /minőség/.test(t)
                                  ? ShieldCheck
                                  : /darab|termék|fedél/.test(t)
                                    ? Layers3
                                    : /gép|termelés|karszám/.test(t)
                                      ? Factory
                                      : BarChart3;
}
export function sectionHint(title: string, description?: string) {
  if (description) return description;
  const t = title.toLocaleLowerCase('hu');
  if (/összesített mennyiség/.test(t))
    return 'Nyitott rendelés, legyártott darab, öntésterv és gyártási előrejelzés összesítése.';
  if (/részletes kimutatás|rendelt termékek/.test(t))
    return 'Minden rendelt termék készlete, gyártása, terve, becslése és várható többlete táblázatban.';
  if (/időszak|szűrés/.test(t)) return 'Tényadatok dátumtól–dátumig, valamint a jövőbeli terv és becslés időhatára.';
  if (/várható gyártás/.test(t))
    return 'Teljes történeti karszám és darabszám, szezonális becslés és bizonytalansági sáv.';
  if (/termelési trend/.test(t))
    return 'A legutóbbi két teljes hónap változása: karszám, termék, alapanyag és utómunka.';
  if (/rendelésállomány/.test(t)) return 'Havi rendelési állapotok, rendeléskeletkezés és ismert szállítási határidők.';
  if (/műszak/.test(t)) return 'Kollégák műszakcsoportjai és a heti délelőtt–délután váltás.';
  if (/gépkezelő csapat/.test(t)) return 'Gépnormák, kétfős párosok és az egyesített NormaX-teljesítmény.';
  if (/szervezeti/.test(t)) return 'Fényképes szervezeti fa közvetlen felettesi munkakörök alapján.';
  if (/termékkilátás|grafikon/.test(t))
    return 'Rendelések, ténytermelés, tervezett gyártás és statisztikai előrejelzés összevetése.';
  return '';
}
