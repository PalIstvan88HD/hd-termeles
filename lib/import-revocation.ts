import type { State } from './model';
export type ImportKind = 'production' | 'material';
export async function revokeImportedFile(
  state: State,
  kind: ImportKind,
  id: string,
  persist: (state: State, message: string) => Promise<void>,
) {
  const batches = kind === 'production' ? state.imports : (state.materialImports ?? []),
    batch = batches.find(batch => batch.id === id);
  if (!batch) throw Error('Ez az import már nem található. Frissítsd a listát.');
  const next =
    kind === 'production'
      ? { ...state, imports: state.imports.filter(batch => batch.id !== id) }
      : { ...state, materialImports: state.materialImports?.filter(batch => batch.id !== id) };
  const message = `${kind === 'production' ? 'Termelési' : 'Alapanyag'}-import visszavonva: ${batch.name}`;
  await persist(next, message);
  return message;
}
