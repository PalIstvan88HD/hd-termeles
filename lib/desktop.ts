// Az asztali program (Electron) által a főablaknak adott szűk API típusai. Böngészőben nincs ilyen: undefined.
import type { ImportKind } from './import-actions';

export type AutoImportJob = {
  id: string;
  kind: ImportKind;
  name: string;
  /** a fájl módosítási ideje (ms) */
  mtime?: number;
  data: Uint8Array<ArrayBuffer>;
};
export type AutoImportEvent = { at: string; kind: ImportKind; name: string; ok: boolean; message: string };
export type AutoImportStatus = {
  available: boolean;
  folders?: Record<ImportKind, { path: string; exists: boolean; files?: number } | null>;
  history?: AutoImportEvent[];
  queued?: number;
};
type HdDesktop = {
  autoImport: {
    status(): Promise<AutoImportStatus>;
    choose(kind: ImportKind): Promise<AutoImportStatus | null>;
    clear(kind: ImportKind): Promise<AutoImportStatus | null>;
    importAll?(
      kind: ImportKind,
      opts?: { since?: number; onlyNew?: boolean },
    ): Promise<(AutoImportStatus & { started?: number }) | null>;
    scan(): Promise<AutoImportStatus | null>;
    open(kind: ImportKind): Promise<void>;
    onFile(cb: (job: AutoImportJob) => void): () => void;
    report(id: string, result: { ok: boolean; message: string }): void;
  };
};
export const desktop = (): HdDesktop | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { hdDesktop?: HdDesktop }).hdDesktop;
