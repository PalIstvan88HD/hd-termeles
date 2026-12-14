// Termék-összevetés a termelési import és a terv között: terméknév-kulcs és az öntési sor felismerése.
// (A korábbi „Terv igazítása a termeléshez” javaslatlogika a panellel együtt megszűnt.)
import { arms, type Actual } from './model';

/** Terméknév-kulcs: ékezet, írásjel, szóköz és „TEST ” előtag nélkül. */
export const productKey = (s: string) =>
  s
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .replace(/^\s*test\s+/i, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('hu')
    .replace(/[^a-z0-9]/g, '');
const castingArm = (arm: string) => arms.some(a => a.id === arm);
/** Öntés a termelési importban: a „Szerszám szerelés” munkafázis sora a Gép költséghely (kar) mezővel.
 * Munkafázis nélküli (régi) soroknál a „Termék” típus számít. */
export const isCastingRecord = (r: Actual) =>
  castingArm(r.arm) && (r.phase ? /szersz[aá]m\s*szerel/i.test(r.phase) : r.kind === 'Termék');

