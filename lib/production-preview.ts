import type { parseExport } from './model';
export type ProductionPreview = ReturnType<typeof parseExport>;
// Keep large files in the browser; retry recognition failures through the same
// parser on the server so the current export can be read across browser versions.
export async function readProductionFile(file: File): Promise<ProductionPreview> {
  if (!/\.xlsx?$/i.test(file.name)) throw Error('Excel-fájlt válassz (.xls vagy .xlsx).');
  if (file.size > 50_000_000) throw Error('Legfeljebb 50 MB-os Excel-fájl tölthető fel.');
  try {
    const { parseProductionWorkbook } = await import('./excel');
    return parseProductionWorkbook(await file.arrayBuffer(), file.name);
  } catch (localError) {
    const form = new FormData();
    form.append('file', file);
    const response = await fetch('/api/imports/production-preview', { method: 'POST', body: form });
    const body = (await response.json()) as { result?: ProductionPreview; error?: string };
    if (!response.ok || !body.result)
      throw Error(body.error || (localError as Error).message || 'Az Excel nem olvasható be.');
    return body.result;
  }
}
