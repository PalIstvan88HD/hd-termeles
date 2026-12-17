'use client';
import ImportSuccess from './import-success';
import { Camera, Globe, ImagePlus, Tag } from 'lucide-react';
import { webImageCandidates, webPriceCandidates } from '../lib/web-product-images';
const ft = (v: number) => v.toLocaleString('hu-HU') + ' Ft';
import { prepareCatalogImage } from '../lib/catalog-image';
import { useMemo, useState, useRef } from 'react';
import type { State } from '../lib/model';
import {
  catalogItems,
  filterCatalog,
  importCatalog,
  searchKey,
  type Attachment,
  type CatalogItem,
  type WebPrice,
} from '../lib/catalog';
import { placementLabel, placementOf, storageOf } from '../lib/tool-storage';
import { lidKind } from '../lib/plan-sync';
import { armShapes, rankedArms, usableArms } from '../lib/arm-rank';
import { TechFields } from './color-fields';
const fresh = (kind: 'product' | 'tool'): CatalogItem => ({
  id: crypto.randomUUID(),
  kind,
  sku: '',
  name: '',
  toolIds: [],
  note: '',
  attachments: [],
});
export default function CatalogManager({
  data,
  save,
  busy,
  kind: fixedKind,
}: {
  data: State;
  save: (s: State, m: string) => Promise<boolean>;
  busy: boolean;
  /** Az oldalsáv almenüjéből választott nézet; ilyenkor a belső váltó rejtve marad. */
  kind?: 'product' | 'tool';
}) {
  const photoInput = useRef<HTMLInputElement>(null),
    photoTarget = useRef<CatalogItem | null>(null);
  const [importSuccess, setImportSuccess] = useState('');
  const [ownKind, setKind] = useState<'product' | 'tool'>('product'),
    kind = fixedKind ?? ownKind,
    [name, setName] = useState(''),
    [sku, setSku] = useState(''),
    [edit, setEdit] = useState<CatalogItem | null>(null),
    [pending, setPending] = useState<ReturnType<typeof importCatalog> | null>(null),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false),
    [onlySuggest, setOnlySuggest] = useState(false);
  const all = useMemo(() => catalogItems(data.catalog, data.products), [data.catalog, data.products]);
  const suggestCount = all.filter(p => p.kind === kind && p.webSuggestion).length;
  const found = filterCatalog(
    all.filter(p => p.kind === kind && (!onlySuggest || p.webSuggestion)),
    name,
    sku,
  );
  const tools = all.filter(p => p.kind === 'tool');
  const storage = storageOf(data.toolStorage);
  const merge = (items: CatalogItem[]) => {
    const ids = new Set(items.map(p => p.id));
    return [...(data.catalog ?? []).filter(p => !ids.has(p.id)), ...items];
  };
  async function store(item: CatalogItem) {
    setError('');
    if (!item.name.trim() || !item.sku.trim()) {
      setError('A név és a cikkszám kötelező.');
      return false;
    }
    if (all.some(p => p.id !== item.id && p.kind === item.kind && p.sku && searchKey(p.sku) === searchKey(item.sku))) {
      setError('Ez a cikkszám már szerepel. Nyisd meg a meglévő tételt.');
      return false;
    }
    const next = { ...item, name: item.name.trim(), sku: item.sku.trim() };
    return save(
      { ...data, catalog: merge([next]) },
      `${item.kind === 'product' ? 'Termék' : 'Szerszám'} mentve: ${next.sku} · ${next.name}`,
    );
  }
  async function uploadImage(item: CatalogItem, file: File) {
    if (busy || working) return;
    setWorking(true);
    setError('');
    try {
      if (!(data.catalog ?? []).some(p => p.id === item.id))
        throw Error('Előbb add meg a cikkszámot és mentsd el a tételt.');
      if (item.attachments.length >= 30) throw Error('Legfeljebb 30 csatolmány lehet egy tételnél.');
      const body = file.type === 'application/pdf' ? file : await prepareCatalogImage(file);
      const form = new FormData();
      form.set('id', item.id);
      form.set('file', body, file.type === 'application/pdf' ? file.name : file.name.replace(/\.[^.]+$/, '') + '.jpg');
      const r = await fetch('/api/catalog/file', { method: 'POST', body: form }),
        j = (await r.json()) as { attachment: import('../lib/catalog').Attachment; error?: string };
      if (!r.ok) throw Error(j.error || 'A képfeltöltés nem sikerült.');
      const next = {
        ...item,
        attachments: j.attachment.type.startsWith('image/')
          ? [j.attachment, ...item.attachments]
          : [...item.attachments, j.attachment],
      };
      if (await store(next)) {
        if (edit?.id === item.id) setEdit(next);
        setImportSuccess(item.name + ' · kép / rajz mentve.');
      } else throw Error('A csatolás mentése nem sikerült. Próbáld újra.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  // Webáruházas képek: cikkszám a katalógusból vagy a készlet-/rendelési listákból; a kép a tartalydepo.hu-ról.
  const [webResult, setWebResult] = useState('');
  async function loadWebImages() {
    if (busy || working) return;
    const candidates = uniqueBySku(webImageCandidates(data));
    setError('');
    setWebResult('Keresés a weboldalakon…');
    setWorking(true);
    try {
      // 1. cikkszám szerint (tartalydepo.hu), 2. név szerint a négy oldalon (kép és súly) – a végén egyetlen mentés,
      // így nem ütközik a saját korábbi mentésével
      const r1 = candidates.length ? await skuImages(candidates) : { catalog: data.catalog ?? [], text: '', count: 0 };
      setWebResult((r1.text ? r1.text + ' ' : '') + 'Név szerinti keresés a négy weboldalon (kép, súly)…');
      const r2 = await nameImages(r1.catalog);
      if (r1.count || r2.changed) {
        if (
          !(await save(
            { ...data, catalog: r2.catalog },
            `Termékképek és súlyok a weboldalakról: ${r1.count} cikkszám szerint, név szerint ${r2.summary}`,
          ))
        )
          throw Error('A mentés nem sikerült (közben más is módosított). Töltsd újra az oldalt, és próbáld újra.');
      }
      setWebResult([r1.text, r2.text].filter(Boolean).join(' '));
    } catch (e) {
      setError((e as Error).message);
      setWebResult('');
    } finally {
      setWorking(false);
    }
  }
  /**
   * Név szerinti keresés a HD-Rotatech weboldalain (tartalydepo.hu, nagytartaly.hu, tartalyazonnal.hu, rapidpince.hu):
   * kép (ha nincs) és súly (ha nincs megadva). A biztos találat azonnal a termékhez kerül, a bizonytalan javaslat
   * (piros sor, kézi jóváhagyás). Nem ment: a frissített katalógust adja vissza.
   */
  async function nameImages(catalog: CatalogItem[]) {
    const hasImage = (p: CatalogItem) => p.attachments.some(a => a.type.startsWith('image/'));
    const items = catalog.filter(p => p.kind === 'product' && !p.webSuggestion && (!hasImage(p) || !p.weightKg));
    if (!items.length)
      return { catalog, changed: false, summary: '—', text: 'Név szerint: nincs kép vagy súly nélküli termék.' };
    const r = await fetch('/api/catalog/web-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map(p => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            needImage: !hasImage(p),
            needWeight: !p.weightKg,
          })),
        }),
      }),
      j = (await r.json()) as {
        found?: {
          id: string;
          sure: boolean;
          score: number;
          title: string;
          page: string;
          attachment: Attachment | null;
          weightKg: number | null;
        }[];
        error?: string;
      };
    if (!r.ok) throw Error(j.error || 'A weboldalak most nem érhetők el.');
    const byId = new Map(catalog.map(p => [p.id, p]));
    const hits = (j.found ?? []).filter(f => !byId.get(f.id)?.webRejected?.includes(f.page));
    if (!hits.length)
      return {
        catalog,
        changed: false,
        summary: '0',
        text: `Név szerint ${items.length} terméket kerestem, nem találtam képet vagy súlyt.`,
      };
    let images = 0,
      weights = 0,
      unsure = 0;
    for (const f of hits) {
      const p = byId.get(f.id)!;
      if (f.sure) {
        if (f.attachment) images++;
        if (f.weightKg && !p.weightKg) weights++;
        byId.set(f.id, {
          ...p,
          note: p.note || (f.attachment ? 'Kép: ' + f.page.replace(/^https?:\/\//, '').split('/')[0] : p.note),
          attachments: f.attachment ? [f.attachment, ...p.attachments] : p.attachments,
          ...(f.weightKg && !p.weightKg ? { weightKg: f.weightKg } : {}),
        });
      } else {
        unsure++;
        byId.set(f.id, {
          ...p,
          webSuggestion: {
            ...(f.attachment ?? {}),
            title: f.title,
            page: f.page,
            score: f.score,
            ...(f.weightKg ? { weightKg: f.weightKg } : {}),
          },
        });
      }
    }
    return {
      catalog: catalog.map(p => byId.get(p.id) ?? p),
      changed: true,
      summary: `${images} kép, ${weights} súly, ${unsure} jóváhagyásra vár`,
      text:
        `Név szerint: ${images} képet és ${weights} súlyt töltöttem be` +
        (unsure ? `, ${unsure} bizonytalan találat jóváhagyásra vár (piros sorok).` : '.'),
    };
  }
  /** Webes javaslat elfogadása (kép és súly a termékhez kerül) vagy elutasítása (ez az oldal többé nem javasolt). */
  async function decideSuggestion(p: CatalogItem, accept: boolean) {
    const s = p.webSuggestion;
    if (!s) return;
    const attachment: Attachment | null =
      s.key && s.name && s.type ? { key: s.key, name: s.name, type: s.type, size: s.size ?? 0 } : null;
    const next: CatalogItem = accept
      ? {
          ...p,
          webSuggestion: undefined,
          attachments: attachment ? [attachment, ...p.attachments] : p.attachments,
          ...(s.weightKg && !p.weightKg ? { weightKg: s.weightKg } : {}),
        }
      : s.source === 'pda'
        ? { ...p, webSuggestion: undefined }
        : { ...p, webSuggestion: undefined, webRejected: [...(p.webRejected ?? []), s.page].slice(-20) };
    setWorking(true);
    try {
      if (
        !(await save(
          { ...data, catalog: merge([next]) },
          s.source === 'pda'
            ? `${p.name}: PDA fotó cseréje ${accept ? 'engedélyezve' : 'elutasítva'} (${s.title})`
            : `${p.name}: webes találat ${accept ? 'elfogadva' : 'elutasítva'} (${s.page.replace(/^https?:\/\//, '').split('/')[0]})`,
        ))
      )
        throw Error('A mentés nem sikerült.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  /** Cikkszám szerinti képek (tartalydepo.hu): nem ment, a frissített katalógust és az eredmény szövegét adja vissza. */
  async function skuImages(candidates: ReturnType<typeof webImageCandidates>) {
    const r = await fetch('/api/catalog/web-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: candidates.map(c => ({ name: c.name, sku: c.sku })) }),
      }),
      j = (await r.json()) as {
        found?: { name: string; sku: string; source: string; attachment: Attachment }[];
        missing?: string[];
        error?: string;
      };
    if (!r.ok) throw Error(j.error || 'A webáruház képei most nem érhetők el.');
    const found = j.found ?? [];
    if (!found.length)
      return {
        catalog: data.catalog ?? [],
        count: 0,
        text: `Cikkszám szerint ${candidates.length} terméket kerestem, egyikhez sincs kép a tartalydepo.hu-n.`,
      };
    const items = upsertBySku(found, (item, f) => ({
      ...item,
      note: item.note || 'Kép: ' + f.source.replace(/^https?:\/\//, '').split('/')[0],
      attachments: [f.attachment, ...item.attachments],
    }));
    return {
      catalog: merge(items),
      count: found.length,
      text:
        `Cikkszám szerint ${found.length} termékhez betöltöttem a képet (tartalydepo.hu)` +
        (j.missing?.length ? `, ${j.missing.length} cikkszámos terméknek nincs képe ott.` : '.'),
    };
  }
  /** Cikkszámonként egy katalógustétel: a meglévő (azonos cikkszám, vagy cikkszám nélkül azonos név) frissül, egyébként új. */
  function upsertBySku<E extends { name: string; sku: string }>(
    entries: E[],
    apply: (item: CatalogItem, e: E) => CatalogItem,
  ) {
    const current = data.catalog ?? [],
      out = new Map<string, CatalogItem>();
    for (const e of entries) {
      const k = searchKey(e.sku);
      if (!k || out.has(k)) continue;
      const existing =
        current.find(p => p.kind === 'product' && searchKey(p.sku) === k) ??
        current.find(p => p.kind === 'product' && !p.sku && searchKey(p.name) === searchKey(e.name));
      out.set(
        k,
        apply(
          existing ? { ...existing, sku: existing.sku || e.sku } : { ...fresh('product'), sku: e.sku, name: e.name },
          e,
        ),
      );
    }
    return [...out.values()];
  }
  const uniqueBySku = <E extends { sku: string }>(list: E[]) => [
    ...new Map(list.map(e => [searchKey(e.sku), e])).values(),
  ];
  // Cikkszám-import: a vállalatirányítási cikktörzs-exportból kiegészíti a termékeket (előnézet után ment).
  const [erpPlan, setErpPlan] = useState<import('../lib/erp-import').ErpImportPlan | null>(null);
  async function readErp(file: File) {
    setError('');
    setWebResult('');
    setErpPlan(null);
    setWorking(true);
    try {
      if (file.size > 20_000_000) throw Error('Legfeljebb 20 MB-os Excel-fájlt válassz.');
      const { readErpWorkbook, planErpImport } = await import('../lib/erp-import');
      setErpPlan(planErpImport(data, readErpWorkbook(await file.arrayBuffer()), () => crypto.randomUUID()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  // Karelőzmény-import: a régi Excel-öntéstervekből melyik termék melyik karon volt (automatikus beosztáshoz).
  const [armPlan, setArmPlan] = useState<import('../lib/arm-history').ArmImportPlan | null>(null);
  async function readArms(files: File[]) {
    setError('');
    setWebResult('');
    setArmPlan(null);
    setWorking(true);
    try {
      const { readArmHistoryWorkbook, planArmImport } = await import('../lib/arm-history');
      const history = new Map();
      for (const file of files) {
        if (file.size > 60_000_000) throw Error(file.name + ': legfeljebb 60 MB-os Excel-fájlt válassz.');
        try {
          readArmHistoryWorkbook(await file.arrayBuffer(), history);
        } catch (e) {
          throw Error(file.name + ': ' + (e as Error).message);
        }
      }
      setArmPlan(planArmImport(data, history, () => crypto.randomUUID()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function saveArms() {
    if (!armPlan || busy || working) return;
    setWorking(true);
    try {
      if (
        !(await save(
          { ...data, catalog: merge(armPlan.items) },
          `Karelőzmény-import: ${armPlan.matched.length} termék karadatai a régi öntéstervekből`,
        ))
      )
        throw Error('A karelőzmény mentése nem sikerült.');
      setWebResult(
        `${armPlan.matched.length} termékhez mentettem, melyik karon volt eddig. Az Öntéstervező „Automatikus beosztás” gombja ezt használja.`,
      );
      setArmPlan(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function saveErp() {
    if (!erpPlan || busy || working) return;
    setWorking(true);
    try {
      if (
        !(await save(
          { ...data, catalog: merge(erpPlan.items) },
          `Cikkszám-import: ${erpPlan.matched.length} termék kiegészítve, ${erpPlan.added.length} új gyártott cikk felvéve a cikktörzsből`,
        ))
      )
        throw Error('A cikkszám-import mentése nem sikerült.');
      setWebResult(
        `${erpPlan.matched.length} termék kiegészítve, ${erpPlan.added.length} új gyártott cikk felvéve a cikktörzsből. Most a kép- és árbetöltés is ezekre a cikkszámokra fut.`,
      );
      setErpPlan(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function loadWebPrices() {
    if (busy || working) return;
    const candidates = uniqueBySku(webPriceCandidates(data));
    setError('');
    setWebResult('');
    if (!candidates.length) {
      setWebResult('nincs olyan termék, amelyhez cikkszám tartozik.');
      return;
    }
    setWorking(true);
    try {
      const r = await fetch('/api/catalog/web-prices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: candidates.map(c => ({ name: c.name, sku: c.sku })) }),
        }),
        j = (await r.json()) as {
          found?: { name: string; sku: string; price: WebPrice }[];
          missing?: string[];
          error?: string;
        };
      if (!r.ok) throw Error(j.error || 'A webáruház árai most nem érhetők el.');
      const found = j.found ?? [];
      if (!found.length) {
        setWebResult(`${candidates.length} terméket kerestem, egyikhez sincs ár a webáruházban.`);
        return;
      }
      const items = upsertBySku(found, (item, f) => ({ ...item, webPrice: f.price }));
      if (!(await save({ ...data, catalog: merge(items) }, `Termékárak a webáruházból: ${found.length} termék`)))
        throw Error('Az árak mentése nem sikerült.');
      setWebResult(
        `${found.length} termék ára betöltve (tartalydepo.hu, cikkszám alapján)` +
          (j.missing?.length ? `, ${j.missing.length} cikkszámos termék nem szerepel a webáruházban.` : '.'),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function preview(file: File) {
    setImportSuccess('');
    setPending(null);
    setError('');
    setWorking(true);
    try {
      if (file.size > 10000000) throw Error('Legfeljebb 10 MB-os Excel-fájlt válassz.');
      const { firstExcelRows } = await import('../lib/excel');
      const rows = firstExcelRows(await file.arrayBuffer(), file.name);
      setPending(importCatalog(rows, kind, data.catalog ?? []));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function template() {
    const { default: write } = await import('write-excel-file/browser');
    await write([
      [
        { value: 'Cikkszám' },
        { value: 'Név' },
        { value: 'Szerszámok' },
        { value: 'Megjegyzés' },
        { value: 'Súly kg' },
        { value: 'Fekete kg' },
        { value: 'Natúr kg' },
        { value: 'Sorozatszám' },
      ],
      [{ value: kind === 'product' ? 'TERM-001' : 'SZ-001' }, { value: 'Mintatétel' }, { value: '' }, { value: '' }],
    ]).toFile(kind === 'product' ? 'termek-import-minta.xlsx' : 'szerszam-import-minta.xlsx');
  }
  return (
    <>
      <input
        ref={photoInput}
        aria-label="Termék vagy szerszám fényképének kiválasztása"
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy || working}
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f && photoTarget.current) void uploadImage(photoTarget.current, f);
        }}
      />
      {importSuccess && <ImportSuccess message={importSuccess} onDismiss={() => setImportSuccess('')} />}
      <div className="section-tools">
        <div className="segmented" hidden={!!fixedKind}>
          {(['product', 'tool'] as const).map(k => (
            <button
              key={k}
              className={kind === k ? 'selected' : ''}
              onClick={() => {
                setKind(k);
                setEdit(null);
                setPending(null);
                setError('');
              }}
            >
              {k === 'product' ? 'Termékek' : 'Öntőszerszámok'}
            </button>
          ))}
        </div>
        <button className="button primary" disabled={busy || working} onClick={() => setEdit(fresh(kind))}>
          + {kind === 'product' ? 'Új termék' : 'Új öntőszerszám'}
        </button>
        {kind === 'product' && (
          <button
            className="button"
            disabled={busy || working}
            title="A cikkszámmal azonosítható termékek aktuális árát (lista- és akciós ár, nettó és bruttó) betölti a tartalydepo.hu-ról"
            onClick={() => void loadWebPrices()}
          >
            <Tag size={15} /> Árak a webáruházból
          </button>
        )}
        {kind === 'product' && (
          <button
            className="button"
            disabled={busy || working}
            title="Kép nélküli termékekhez képet keres a HD-Rotatech weboldalain: cikkszám szerint a tartalydepo.hu-n, név szerint a tartalydepo.hu, nagytartaly.hu, tartalyazonnal.hu és rapidpince.hu oldalakon. A bizonytalan találat piros sorban kézi jóváhagyásra vár."
            onClick={() => void loadWebImages()}
          >
            <Globe size={15} /> Képek frissítése a netről
          </button>
        )}
      </div>
      {webResult && (
        <div className="notice web-image-result" role="status">
          <strong>Kész:</strong> {webResult}
        </div>
      )}
      {kind === 'product' && (
        <section className="panel erp-import">
          <div className="panel-head">
            <div>
              <h2>Cikkszám-import · cikktörzs</h2>
              <p>
                A vállalatirányítási rendszer cikktörzs-exportja (Megnevezés, Cikkszám/Kód, Tömeg, Termékcsoport, ME,
                Eladási ár). A termékeket név szerint párosítja és kiegészíti, a még nem szereplő gyártott (2-es
                cikkszámú) cikkeket új termékként felveszi; mentés előtt előnézetet mutat. Az Adatimport „Cikktörzs”
                mappájába tett fájlt a szerver magától betölti, és az új cikkekhez képet, árat, súlyt keres.
              </p>
            </div>
            <label className="button primary file-button">
              Cikktörzs Excel kiválasztása
              <input
                disabled={busy || working}
                type="file"
                accept=".xls,.xlsx"
                onChange={e => {
                  if (e.target.files?.[0]) void readErp(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {erpPlan && (
            <div className="erp-preview">
              <div className="erp-preview-stats">
                <span>
                  <b>{erpPlan.rows}</b> cikk a fájlban
                </span>
                <span className="ok">
                  <b>{erpPlan.matched.length}</b> termék párosítva
                </span>
                <span className="bad">
                  <b>{erpPlan.unmatched.length}</b> termékhez nincs azonos nevű cikk
                </span>
                <span className="ok">
                  <b>{erpPlan.added.length}</b> új gyártott cikk
                </span>
                {erpPlan.sameSku.length > 0 && (
                  <span>
                    <b>{erpPlan.sameSku.length}</b> névváltozat ugyanazzal a cikkszámmal (kihagyva)
                  </span>
                )}
              </div>
              <details>
                <summary>Párosított termékek</summary>
                <ul>
                  {erpPlan.matched.map(m => (
                    <li key={m.name}>
                      {m.name} → <b>{m.sku}</b> {m.erpName !== m.name && <small>({m.erpName})</small>}
                    </li>
                  ))}
                </ul>
              </details>
              {erpPlan.added.length > 0 && (
                <details open>
                  <summary>Új gyártott cikkek</summary>
                  <ul>
                    {erpPlan.added.map(m => (
                      <li key={m.sku}>
                        <b>{m.sku}</b> · {m.name}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {erpPlan.unmatched.length > 0 && (
                <details>
                  <summary>Nem párosított termékek</summary>
                  <ul>
                    {erpPlan.unmatched.map(n => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="photo-actions">
                <button
                  className="button primary"
                  disabled={busy || working || !erpPlan.items.length}
                  onClick={() => void saveErp()}
                >
                  {erpPlan.matched.length} termék kiegészítése, {erpPlan.added.length} új felvétele
                </button>
                <button className="button" onClick={() => setErpPlan(null)}>
                  Mégse
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {kind === 'product' && (
        <section className="panel erp-import">
          <div className="panel-head">
            <div>
              <h2>Karelőzmény · régi öntéstervek</h2>
              <p>
                A régi Excel-öntéstervek (pl. Öntésterv 2026, ÖNTÉS 2022) szürke karoszlopai (F1–F5, O1–O3, RA–RC)
                alapján termékenként menti, melyik karon és hányszor volt. Több fájl egyszerre is kiválasztható.
              </p>
            </div>
            <label className="button primary file-button">
              Öntésterv Excel(ek) kiválasztása
              <input
                disabled={busy || working}
                type="file"
                multiple
                accept=".xls,.xlsx,.xlsm"
                onChange={e => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  if (files.length) void readArms(files);
                }}
              />
            </label>
          </div>
          {working && !armPlan && <p className="muted">Beolvasás…</p>}
          {armPlan && (
            <div className="erp-preview">
              <div className="erp-preview-stats">
                <span>
                  <b>{armPlan.names}</b> terméknév, <b>{armPlan.cells.toLocaleString('hu-HU')}</b> karbeosztás a
                  fájlokban
                </span>
                <span className="ok">
                  <b>{armPlan.matched.length}</b> termék párosítva
                </span>
                <span className="bad">
                  <b>{armPlan.unmatched.length}</b> terméknek nincs előzménye
                </span>
              </div>
              <details>
                <summary>Párosított termékek és karjaik</summary>
                <ul>
                  {armPlan.matched.map(m => (
                    <li key={m.name}>
                      {m.name} →{' '}
                      {m.arms.slice(0, 6).map(([a, n]) => (
                        <span key={a} className="arm-hist-chip">
                          {a} <small>{n}×</small>
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
              {armPlan.unmatched.length > 0 && (
                <details>
                  <summary>Előzmény nélküli termékek</summary>
                  <ul>
                    {armPlan.unmatched.map(n => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="photo-actions">
                <button
                  className="button primary"
                  disabled={busy || working || !armPlan.items.length}
                  onClick={() => void saveArms()}
                >
                  {armPlan.matched.length} termék karelőzményének mentése
                </button>
                <button className="button" onClick={() => setArmPlan(null)}>
                  Mégse
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Excel-import</h2>
            <p>
              .xls / .xlsx · Kötelező oszlopok: Cikkszám, Név. Választható: Szerszámok, Megjegyzés, Súly kg, Fekete kg,
              Natúr kg, Sorozatszám.
            </p>
          </div>
        </div>
        <p className="footnote">
          A szerszámokat előbb importáld. A termék Szerszámok oszlopában a szerszámok cikkszámait pontosvesszővel
          válaszd el. Az azonos cikkszámú tétel frissül; a csatolmányai megmaradnak. A vezető nullás cikkszámokat
          szövegként tárold az Excelben.
        </p>
        <div className="photo-actions">
          <label className="button file-button">
            Excel kiválasztása
            <input
              disabled={busy || working}
              type="file"
              accept=".xls,.xlsx"
              onChange={e => {
                if (e.target.files?.[0]) preview(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button className="button" disabled={working} onClick={() => template().catch(e => setError(e.message))}>
            Excel-minta letöltése
          </button>
        </div>
        {working && <p role="status">Feldolgozás…</p>}
        {pending && (
          <div className="catalog-preview">
            <h3>Import előnézete · {kind === 'product' ? 'Termékek' : 'Öntőszerszámok'}</h3>
            <p>
              {pending.added} új · {pending.updates} frissülő tétel · {pending.errors.length} hiba
            </p>
            {pending.errors.length > 0 && (
              <div className="error">
                A teljes import blokkolva.
                <br />
                {pending.errors.slice(0, 15).join(' / ')}
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Cikkszám</th>
                    <th>Név</th>
                    <th>Szerszám</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.items.slice(0, 30).map(p => (
                    <tr key={p.id}>
                      <td>{p.sku}</td>
                      <td>{p.name}</td>
                      <td>{p.toolIds.map(id => tools.find(t => t.id === id)?.sku).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pending.items.length > 30 && <p>Az első 30 sor látható.</p>}
            <div className="photo-actions">
              <button
                className="button primary"
                disabled={busy || working || !!pending.errors.length || !pending.items.length}
                onClick={async () => {
                  if (
                    await save(
                      { ...data, catalog: merge(pending.items) },
                      `Excel-import: ${pending.items.length} ${kind === 'product' ? 'termék' : 'szerszám'}`,
                    )
                  ) {
                    setImportSuccess(
                      `${pending.items.length} ${kind === 'product' ? 'termék' : 'öntőszerszám'} mentve · ${pending.added} új, ${pending.updates} frissített tétel.`,
                    );
                    setPending(null);
                  }
                }}
              >
                Import mentése
              </button>
              <button className="button" onClick={() => setPending(null)}>
                Elvetés
              </button>
            </div>
          </div>
        )}
      </section>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {edit && (
        <section className="panel catalog-editor">
          <h2>{edit.kind === 'product' ? 'Termék' : 'Öntőszerszám'} szerkesztése</h2>
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (await store(edit)) setEdit(null);
            }}
          >
            <div className="form-grid">
              <label className="field">
                <span>Cikkszám / azonosító</span>
                <input
                  required
                  maxLength={100}
                  value={edit.sku}
                  onChange={e => setEdit({ ...edit, sku: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Név</span>
                <input
                  required
                  maxLength={500}
                  value={edit.name}
                  onChange={e => setEdit({ ...edit, name: e.target.value })}
                />
              </label>
            </div>
            {edit.kind === 'product' && (
              <fieldset className="catalog-tool-links">
                <legend>Kapcsolódó öntőszerszámok</legend>
                {tools.length ? (
                  tools.map(t => (
                    <label key={t.id} className="check-field">
                      <input
                        type="checkbox"
                        checked={edit.toolIds.includes(t.id)}
                        onChange={e =>
                          setEdit({
                            ...edit,
                            toolIds: e.target.checked
                              ? [...edit.toolIds, t.id]
                              : edit.toolIds.filter(id => id !== t.id),
                          })
                        }
                      />
                      {t.sku} · {t.name}
                    </label>
                  ))
                ) : (
                  <p>Előbb vegyél fel öntőszerszámot.</p>
                )}
              </fieldset>
            )}
            {edit.kind === 'product' ? (
              <div className="form-grid">
                {(
                  [
                    ['weightKg', 'Terméksúly (kg)'],
                    ['blackKg', 'Fekete töltet (kg)'],
                    ['naturalKg', 'Natúr töltet (kg)'],
                  ] as const
                ).map(([field, label]) => (
                  <label className="field" key={field}>
                    <span>{label}</span>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      step="0.001"
                      placeholder="Nincs megadva"
                      value={edit[field] ?? ''}
                      onChange={e =>
                        setEdit({ ...edit, [field]: e.target.value === '' ? null : Number(e.target.value) })
                      }
                    />
                  </label>
                ))}
                {lidKind(edit.name) !== 'none' && (
                  <label className="field">
                    <span>Fedél öntése</span>
                    <select
                      value={edit.lid ?? ''}
                      onChange={e => setEdit({ ...edit, lid: (e.target.value || undefined) as CatalogItem['lid'] })}
                    >
                      <option value="">
                        Automatikus ({lidKind(edit.name) === 'own' ? 'saját szerszámhely' : 'a testtel együtt'})
                      </option>
                      <option value="with-body">A testtel együtt (a test csempéjén)</option>
                      <option value="own">Saját szerszámhelyen</option>
                    </select>
                  </label>
                )}
              </div>
            ) : (
              <label className="field">
                <span>Szerszám súlya (kg)</span>
                <input
                  type="number"
                  min="0"
                  max="100000"
                  step="0.1"
                  placeholder="Nincs megadva"
                  value={edit.weightKg ?? ''}
                  onChange={e => setEdit({ ...edit, weightKg: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </label>
            )}
            {edit.kind === 'product' ? (
              <TechFields item={edit} data={data} onChange={patch => setEdit({ ...edit, ...patch })} />
            ) : (
              <label className="field">
                <span>Szerszám sorozatszáma</span>
                <input
                  maxLength={150}
                  value={edit.serialNumber ?? ''}
                  onChange={e => setEdit({ ...edit, serialNumber: e.target.value })}
                />
              </label>
            )}
            <label className="field">
              <span>Megjegyzés</span>
              <textarea maxLength={5000} value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} />
            </label>
            <div className="photo-actions">
              <button className="button primary" disabled={busy || working}>
                Mentés
              </button>
              <button type="button" className="button" onClick={() => setEdit(null)}>
                Bezárás
              </button>
            </div>
          </form>
          <h3 className="catalog-files-heading">Képek és műszaki rajzok</h3>
          <p className="footnote">
            JPEG / PNG / WebP eredeti kép: max. 10 MB, automatikus tömörítéssel · PDF műszaki rajz: max. 10 MB. Előbb
            mentsd el a tételt.
          </p>
          <label className="button file-button">
            Kép vagy rajz csatolása
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={
                busy || working || !(data.catalog ?? []).some(p => p.id === edit.id) || edit.attachments.length >= 30
              }
              onChange={e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void uploadImage(edit, f);
              }}
            />
          </label>
          <div className="catalog-files">
            {edit.attachments.map(a => (
              <div key={a.key}>
                <a href={'/api/catalog/file?key=' + encodeURIComponent(a.key)} target="_blank" rel="noreferrer">
                  {a.type.startsWith('image/') && (
                    <img src={'/api/catalog/file?key=' + encodeURIComponent(a.key)} alt={a.name} />
                  )}
                  <strong>{a.name}</strong>
                  <small>
                    {Math.ceil(a.size / 1024)} KB · {a.type === 'application/pdf' ? 'PDF rajz' : 'Kép'}
                  </small>
                </a>
                <button
                  className="text-button danger"
                  disabled={busy || working}
                  onClick={async () => {
                    if (!confirm('Eltávolítod a csatolást?')) return;
                    const next = { ...edit, attachments: edit.attachments.filter(x => x.key !== a.key) };
                    if (await store(next)) setEdit(next);
                  }}
                >
                  Csatolás eltávolítása
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="form-grid">
          <label className="field">
            <span>Keresés névre</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Név…" />
          </label>
          <label className="field">
            <span>Keresés cikkszámra</span>
            <input value={sku} onChange={e => setSku(e.target.value)} placeholder="Cikkszám…" />
          </label>
        </div>
        <p>
          {found.length} tétel
          {suggestCount > 0 && (
            <label className="check-field web-suggest-filter">
              <input type="checkbox" checked={onlySuggest} onChange={e => setOnlySuggest(e.target.checked)} /> Csak a
              jóváhagyásra váró webes képek ({suggestCount})
            </label>
          )}
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kép</th>
                <th>Cikkszám</th>
                <th>Név</th>
                <th>{kind === 'tool' ? 'Tárhely' : 'Kapcsolódó szerszámok'}</th>
                {kind === 'product' && <th>Webáruházi ár</th>}
                <th>Csatolmány</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {found.slice(0, 200).map(p => (
                <tr
                  key={p.id}
                  className={p.webSuggestion ? 'web-suggest-row' + (p.webSuggestion.key ? ' has-img' : '') : undefined}
                >
                  <td>
                    {p.webSuggestion?.key && (
                      <a
                        className="catalog-thumbnail web-suggest-thumb"
                        href={p.webSuggestion.page}
                        target="_blank"
                        rel="noreferrer"
                        title={'Javasolt kép: ' + p.webSuggestion.title}
                      >
                        <img
                          src={'/api/catalog/file?key=' + encodeURIComponent(p.webSuggestion.key)}
                          alt="Javasolt kép"
                        />
                      </a>
                    )}
                    <button
                      type="button"
                      className="catalog-thumbnail"
                      aria-label={p.name + ' képfeltöltése'}
                      disabled={busy || working}
                      onClick={() => {
                        if (!data.catalog?.some(x => x.id === p.id)) {
                          setEdit({ ...p });
                          setError('A képfeltöltéshez előbb add meg a cikkszámot, és mentsd el a tételt.');
                          return;
                        }
                        photoTarget.current = p;
                        photoInput.current?.click();
                      }}
                    >
                      {p.attachments.find(a => a.type.startsWith('image/')) ? (
                        <img
                          src={
                            '/api/catalog/file?key=' +
                            encodeURIComponent(p.attachments.find(a => a.type.startsWith('image/'))!.key)
                          }
                          alt={p.name}
                        />
                      ) : (
                        <Camera size={30} />
                      )}
                    </button>
                  </td>
                  <td>{p.sku || 'Nincs megadva'}</td>
                  <td>
                    <strong>{p.name}</strong>
                    {p.erp?.group && <small className="catalog-group">{p.erp.group}</small>}
                    {p.webSuggestion && (
                      <span className="web-suggest">
                        {p.webSuggestion.source === 'pda' ? (
                          <small>
                            Képcsere kérése a PDA-ról ({p.webSuggestion.title}). Elfogadva ez lesz a termék képe.
                          </small>
                        ) : (
                          <small>
                            Bizonytalan webes találat ({Math.round(p.webSuggestion.score * 100)}% egyezés):{' '}
                            <a href={p.webSuggestion.page} target="_blank" rel="noreferrer">
                              {p.webSuggestion.title} ·{' '}
                              {p.webSuggestion.page.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                            </a>
                            {' · '}
                            {[
                              p.webSuggestion.key ? 'kép' : '',
                              p.webSuggestion.weightKg ? 'súly: ' + p.webSuggestion.weightKg + ' kg' : '',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </small>
                        )}
                        <span>
                          <button
                            type="button"
                            className="button primary"
                            disabled={busy || working}
                            onClick={() => void decideSuggestion(p, true)}
                          >
                            Elfogad
                          </button>
                          <button
                            type="button"
                            className="button danger"
                            disabled={busy || working}
                            onClick={() => void decideSuggestion(p, false)}
                          >
                            Elutasít
                          </button>
                        </span>
                      </span>
                    )}
                    {kind === 'product' && p.arms && Object.keys(p.arms).length > 0 && (
                      <span
                        className="arm-hist"
                        title={
                          'Karelőzmény (régi öntéstervek): ' +
                          rankedArms(p.arms)
                            .map(([a, n]) => a + ' ' + n + '×')
                            .join(', ')
                        }
                      >
                        <small className="arm-hist-shape">
                          {armShapes(Object.fromEntries(usableArms(p.arms))).join(' + ')}
                        </small>
                        {usableArms(p.arms)
                          .slice(0, 4)
                          .map(([a]) => (
                            <span key={a} className="arm-hist-chip">
                              {a}
                            </span>
                          ))}
                      </span>
                    )}
                  </td>
                  <td>
                    {kind === 'tool' ? (
                      <>
                        {placementLabel(storage, placementOf(storage, p.id))}
                        <small className="catalog-group">
                          Késztermék:{' '}
                          {all
                            .filter(x => x.kind === 'product' && x.toolIds.includes(p.id))
                            .map(x => x.sku || x.name)
                            .join(', ') || '—'}
                          {p.weightKg ? ' · ' + p.weightKg + ' kg' : ''}
                        </small>
                      </>
                    ) : (
                      p.toolIds.map(id => tools.find(t => t.id === id)?.sku).join(', ') || '—'
                    )}
                  </td>
                  {kind === 'product' && (
                    <td className="web-price">
                      {p.webPrice ? (
                        <a
                          href={p.webPrice.url}
                          target="_blank"
                          rel="noreferrer"
                          title={'tartalydepo.hu · ' + p.webPrice.sku}
                        >
                          {p.webPrice.saleGross !== undefined ? (
                            <>
                              <strong>{ft(p.webPrice.saleGross)}</strong>
                              <s>{ft(p.webPrice.gross)}</s>
                              <span className="web-price-sale">akció</span>
                              <small>nettó {ft(p.webPrice.saleNet!)} + áfa</small>
                            </>
                          ) : (
                            <>
                              <strong>{ft(p.webPrice.gross)}</strong>
                              <small>nettó {ft(p.webPrice.net)} + áfa</small>
                            </>
                          )}
                        </a>
                      ) : p.erp?.gross ? (
                        <span title="Cikktörzs szerinti eladási ár">
                          <strong>{ft(p.erp.gross)}</strong>
                          <small>nettó {ft(p.erp.net ?? 0)} + áfa · cikktörzs</small>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                  <td>{p.attachments.length}</td>
                  <td>
                    <button
                      className="button"
                      disabled={busy || working}
                      onClick={() => {
                        setEdit({ ...p });
                        setError('');
                      }}
                    >
                      Szerkesztés
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={busy || working}
                      onClick={() => {
                        if (!data.catalog?.some(x => x.id === p.id)) {
                          setEdit({ ...p });
                          setError('Előbb mentsd el a tételt cikkszámmal.');
                          return;
                        }
                        photoTarget.current = p;
                        photoInput.current?.click();
                      }}
                    >
                      <ImagePlus size={17} />
                      Kép feltöltése
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {found.length > 200 && <p>Az első 200 tétel látható. Szűkítsd a keresést.</p>}
      </section>
    </>
  );
}
